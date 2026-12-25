// Windows-only Spout2 -> DX11 texture pool for a sandboxed Electron renderer.
// Pixels stay on the GPU. Only an alpha grid and one change flag per tile return to the CPU.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <node_api.h>
#include <d3d11.h>
#include <mmsystem.h>
#include <d3dcompiler.h>
#include <dxgi1_2.h>
#include <wrl/client.h>
#include <memory>
#include <string>
#include <cstring>
#include <cmath>
#include <algorithm>
#include "SpoutDX.h"
#include "adapter.h"
#include "pgm-output.h"

using Microsoft::WRL::ComPtr;
namespace {
constexpr unsigned S=96, count=12, ring=4;
const char* hlsl=R"shader(
Texture2D<float4> inputFrame:register(t0);
Texture2D<float4> priorFrame:register(t1);
groupshared uint different;
RWTexture2D<float4> result:register(u0);
RWTexture2D<float4> grid:register(u1);
cbuffer Params:register(b0){ float4 matte; uint w; uint h; uint sampleNow; uint dummy; };
[numthreads(16,16,1)]
void main(uint3 id:SV_DispatchThreadID,uint3 block:SV_GroupID,uint lane:SV_GroupIndex){
 uint2 p=id.xy;
 float4 c=inputFrame.Load(int3(p,0));
 if(sampleNow){
   // Compare every pixel, including alpha. Sampling only a sparse grid could
   // miss an eyelid, a hair tip or movement in small semi-transparent details.
   if(lane==0)different=0;
   GroupMemoryBarrierWithGroupSync();
   uint bits=any(c!=priorFrame.Load(int3(p,0)))?1:0;
   // Detect movement towards a narrow edge in the same pass as the
   // pixel comparison. Never strip watermarks, props or translucent pixels.
   if(h>=7680&&w*2<h&&c.a>0.0&&(p.x<w/64||p.x>=w-w/64))bits|=2;
   if(bits)InterlockedOr(different,bits);
   GroupMemoryBarrierWithGroupSync();
   if(lane==0)grid[block.xy+uint2(0,96)]=float4(different&1,(different>>1)&1,0,0);
   if(p.x<96&&p.y<96){
     uint2 q=((p*2+1)*uint2(w,h))/192;
     grid[p]=inputFrame.Load(int3(q,0));
   }
   return;
 }
 if(p.x>=w||p.y>=h)return;
 if(matte.a>0 && c.a<1.0){
    if(c.a>0.0)c.rgb=saturate((c.rgb-matte.rgb*(1.0-c.a))/c.a);
    else {
      c.rgb=0;
      // Bleed the nearest edge under transparent pixels. Alpha is never keyed out.
      [unroll] for(int i=0;i<4;i++){
        int2 offset=i==0?int2(0,-1):i==1?int2(0,1):i==2?int2(-1,0):int2(1,0);
        float4 n=inputFrame.Load(int3(int2(p)+offset,0));
        if(n.a>.01)c.rgb=saturate((n.rgb-matte.rgb*(1.0-n.a))/n.a);
      }
    }
 }
 result[p]=c;
}
)shader";
struct Slot{
 ComPtr<ID3D11Texture2D> tex;
 ComPtr<ID3D11UnorderedAccessView> view;
 HANDLE nt=nullptr;
 bool used=false;
 unsigned sequence=0;
 void clear(){view.Reset();tex.Reset();if(nt){CloseHandle(nt);nt=nullptr;}}
 ~Slot(){clear();}
};
struct Params{float r=0,g=0,b=0,apply=0;unsigned w=0,h=0,sample=0,dummy=0;};
struct Receiver{
 // Scope the Windows timer request to the capture process lifetime.
 const bool precise=timeBeginPeriod(1)==TIMERR_NOERROR;
 spoutDX rx;
 Slot pool[count];
 unsigned seq=0, turn=0;
 ID3D11Device* device=nullptr;
 ID3D11DeviceContext* ctx=nullptr;
 struct Input {
   ComPtr<ID3D11Texture2D> tex,read;
   ComPtr<ID3D11ShaderResourceView> srv;
 } input[ring];
 ComPtr<ID3D11Texture2D> grid;
 unsigned cursor=0,motion=0,coarse=0,captures=0,repeats=0,waits=0;
 bool configured=false,first=true,edge=false;
 std::deque<unsigned> pending;
 std::chrono::steady_clock::time_point lastSent{};
 ComPtr<ID3D11UnorderedAccessView> gridView;
 ComPtr<ID3D11Buffer> params;
 ComPtr<ID3D11ComputeShader> shader;
 Params p;
 unsigned char pixels[S*S*4]{};
 std::string error;
 const std::string source="VTubeStudioSpout";
 stageadapter::Info pinned;
 // Reopen on the adapter Chromium uses. Textures made elsewhere cannot be shown.
 bool open(){
   pinned=stageadapter::current();
   auto adapter=stageadapter::pointer();
   // Without a match keep the previous behaviour of following the sender.
   rx.SetAdapterAuto(!adapter);
   // Spout releases the pointer it is given.
   if(adapter)rx.SetAdapterPointer(adapter.Detach());
   rx.SetReceiverName(source.c_str());
   return rx.OpenDirectX11()&&rx.GetDX11Device();
 }
 bool moved()const{
   const auto now=stageadapter::current();
   return now.known&&(!pinned.known||!stageadapter::same(now.luid,pinned.luid));
 }
 bool idle()const{for(auto& s:pool)if(s.used)return false;return true;}
 bool check(HRESULT hr,const char* op){
   if(SUCCEEDED(hr))return true;
   char msg[128];snprintf(msg,sizeof(msg),"%s failed 0x%08X",op,unsigned(hr));error=msg;return false;
 }
 bool setup(){
   ComPtr<ID3DBlob> compiled,why;
   if(!check(D3DCompile(hlsl,strlen(hlsl),"stage",nullptr,nullptr,"main","cs_5_0",D3DCOMPILE_OPTIMIZATION_LEVEL3,0,&compiled,&why),"matte shader")){
     if(why)error=static_cast<const char*>(why->GetBufferPointer());return false;
   }
   if(!check(device->CreateComputeShader(compiled->GetBufferPointer(),compiled->GetBufferSize(),nullptr,&shader),"compute"))return false;
   D3D11_BUFFER_DESC b{};b.ByteWidth=sizeof(Params);b.BindFlags=D3D11_BIND_CONSTANT_BUFFER;
   return check(device->CreateBuffer(&b,nullptr,&params),"params");
 }
 bool configure(){
   configured=false;first=true;pending.clear();cursor=0;
   p={};p.w=rx.GetSenderWidth();p.h=rx.GetSenderHeight();
   auto fmt=rx.GetSenderFormat();
   if(!p.w||!p.h||p.w>8192||p.h>9216||p.w*p.h>33554432u||
      (fmt!=DXGI_FORMAT_B8G8R8A8_UNORM&&fmt!=DXGI_FORMAT_R8G8B8A8_UNORM)){error="Unsupported VTS format";return false;}
   // Retain only slots still owned by the renderer when changing size.
   for(auto& s:pool)if(!s.used)s.clear();
   for(auto& k:input)k={};
   gridView.Reset();grid.Reset();
   D3D11_TEXTURE2D_DESC d{};
   d.Width=p.w;d.Height=p.h;d.MipLevels=d.ArraySize=1;d.SampleDesc.Count=1;
   d.Format=fmt;d.BindFlags=D3D11_BIND_SHADER_RESOURCE;
   for(auto& k:input){
     if(!check(device->CreateTexture2D(&d,nullptr,&k.tex),"VTS input")||
        !check(device->CreateShaderResourceView(k.tex.Get(),nullptr,&k.srv),"input view"))return false;
   }
   d.Width=std::max(S,(p.w+15)/16);d.Height=S+(p.h+15)/16;
   d.Format=DXGI_FORMAT_R8G8B8A8_UNORM;d.BindFlags=D3D11_BIND_UNORDERED_ACCESS;
   if(!check(device->CreateTexture2D(&d,nullptr,&grid),"sample grid")||
      !check(device->CreateUnorderedAccessView(grid.Get(),nullptr,&gridView),"grid view"))return false;
   d.Usage=D3D11_USAGE_STAGING;d.BindFlags=0;d.CPUAccessFlags=D3D11_CPU_ACCESS_READ;
   for(auto& k:input)if(!check(device->CreateTexture2D(&d,nullptr,&k.read),"sample staging"))return false;
   return configured=true;
 }
 bool make(Slot& slot){
   slot.clear();
   D3D11_TEXTURE2D_DESC d{};
   d.Width=p.w;d.Height=p.h;d.MipLevels=d.ArraySize=1;d.SampleDesc.Count=1;
   d.Format=DXGI_FORMAT_R8G8B8A8_UNORM;
   d.BindFlags=D3D11_BIND_UNORDERED_ACCESS|D3D11_BIND_SHADER_RESOURCE|D3D11_BIND_RENDER_TARGET;
   d.MiscFlags=D3D11_RESOURCE_MISC_SHARED_NTHANDLE|D3D11_RESOURCE_MISC_SHARED;
   if(!check(device->CreateTexture2D(&d,nullptr,&slot.tex),"shared texture")||
      !check(device->CreateUnorderedAccessView(slot.tex.Get(),nullptr,&slot.view),"shared view"))return false;
   ComPtr<IDXGIResource1> resource;
   return check(slot.tex.As(&resource),"DXGIResource1")&&
     check(resource->CreateSharedHandle(nullptr,DXGI_SHARED_RESOURCE_READ|DXGI_SHARED_RESOURCE_WRITE,nullptr,&slot.nt),"CreateSharedHandle");
 }
 void dispatch(unsigned index,Slot* slot=nullptr){
   p.sample=slot?0:1;
   ctx->UpdateSubresource(params.Get(),0,nullptr,&p,0,0);
   ctx->CSSetShader(shader.Get(),nullptr,0);
   ctx->CSSetConstantBuffers(0,1,params.GetAddressOf());
   ID3D11ShaderResourceView* srvs[]={input[index].srv.Get(),slot?nullptr:input[(index+ring-1)%ring].srv.Get()};
   ctx->CSSetShaderResources(0,2,srvs);
   ID3D11UnorderedAccessView* uavs[]={slot?slot->view.Get():nullptr,slot?nullptr:gridView.Get()};
   ctx->CSSetUnorderedAccessViews(0,2,uavs,nullptr);
   ctx->Dispatch(std::max(6u,(p.w+15)/16),std::max(6u,(p.h+15)/16),1);
   srvs[0]=srvs[1]=nullptr;
   ctx->CSSetShaderResources(0,2,srvs);
   uavs[0]=uavs[1]=nullptr;
   ctx->CSSetUnorderedAccessViews(0,2,uavs,nullptr);
 }
 void analyze(){
   uint32_t bg=0;int zeros=0,same=0,partial=0,fit=0;
   for(unsigned i=0;i<sizeof pixels;i+=4){
     if(pixels[i+3])continue;
     uint32_t col;memcpy(&col,pixels+i,4);zeros++;
     if(!same)bg=col;
     same+=col==bg?1:-1;
   }
   float m[]={float(bg&255),float((bg>>8)&255),float((bg>>16)&255)};
   for(unsigned i=0;i<sizeof pixels;i+=4){
     const unsigned a=pixels[i+3];if(a<4||a>220)continue;
     partial++;bool ok=true;
     for(int ch=0;ch<3;ch++){
       const float v=pixels[i+ch]-m[ch]*(255.f-a)/255.f;
       if(v< -4||v>a+4)ok=false;
     }
     if(ok)fit++;
   }
   if(zeros>=12&&same>zeros*.78f&&partial>=4&&fit>=partial*.85f){
     p.r=m[0]/255.f;p.g=m[1]/255.f;p.b=m[2]/255.f;p.apply=1;
   }else if(zeros<12||same<zeros*.78f||partial>=4)p.apply=0;
 }
 Slot* next(bool& sampled){
   error.clear();sampled=false;
   Slot* s=nullptr;
   for(unsigned j=0;j<count;j++){
     // At very large sizes a round-robin pass would allocate up to 1.5 GiB
     // on startup alone. Reuse a released handle before creating new ones.
     const bool large=configured && p.h>=7168;
     auto& k=pool[large?j:++turn%count];
     if(!k.used){s=&k;break;}
   }
   if(!s)return nullptr;
   ID3D11Texture2D* target=configured?input[cursor].tex.Get():nullptr;
   if(!rx.ReceiveTexture(&target)){
     // A transient failure need not trigger IsUpdated on the next call.
     // Retain our last compatible destination, but discard stale measurements.
     first=true;pending.clear();return nullptr;
   }
   bool updated=rx.IsUpdated();
   if(source!=rx.GetSenderName()){
     rx.ReleaseReceiver();rx.SetReceiverName(source.c_str());
     configured=false;pending.clear();return nullptr;
   }
   if(device!=rx.GetDX11Device()){
     if(device){error="GPU changed";return nullptr;}
     device=rx.GetDX11Device();ctx=rx.GetDX11Context();
     if(!device||!ctx||!setup())return nullptr;
   }
   if(!shader||!params)return nullptr;
   if(updated||!configured){if(!configure())rx.ReleaseReceiver();return nullptr;}
   if(!rx.IsFrameNew())return nullptr;
   ++captures;
   // Receive directly into the next private DX11 surface. Delay full matte
   // correction and Electron import until the GPU determines this pose is new.
   dispatch(cursor);
   ctx->CopyResource(input[cursor].read.Get(),grid.Get());
   ctx->Flush();
   pending.push_back(cursor);cursor=(cursor+1)%ring;
   if(pending.size()<2)return nullptr;
   const auto index=pending.front();
   D3D11_MAPPED_SUBRESOURCE map{};
   auto staging=input[index].read.Get();
   auto hr=ctx->Map(staging,0,D3D11_MAP_READ,D3D11_MAP_FLAG_DO_NOT_WAIT,&map);
   if(hr==DXGI_ERROR_WAS_STILL_DRAWING){
     if(pending.size()<ring)return nullptr;
     // Never replace a queued input before its change flags have been read.
     waits++;hr=ctx->Map(staging,0,D3D11_MAP_READ,0,&map);
   }
   pending.pop_front();
   if(!check(hr,"sample map"))return nullptr;
   bool changed=first,sparseChange=first;
   for(unsigned y=0;y<S;y++){
     auto* row=static_cast<uint8_t*>(map.pData)+map.RowPitch*y;
     sparseChange=sparseChange||memcmp(pixels+y*S*4,row,S*4)!=0;
     memcpy(pixels+y*S*4,row,S*4);
   }
   changed|=sparseChange;
   edge=false;
   for(unsigned y=0;(!changed||(!edge&&p.h>=7680&&p.w*2<p.h))&&y<(p.h+15)/16;y++){
     auto* row=static_cast<uint8_t*>(map.pData)+map.RowPitch*(y+S);
     const unsigned columns=(p.w+15)/16;
     if(!changed)for(unsigned x=0;x<columns;x++)if(row[x*4]){changed=true;break;}
     if(p.h>=7680&&p.w*2<p.h){
       for(unsigned x=0;x<(p.w/64+15)/16;x++)
         if(row[x*4+1]||row[(columns-1-x)*4+1]){edge=true;break;}
     }
   }
   ctx->Unmap(staging,0);
   if(sparseChange)coarse++;
   const auto now=std::chrono::steady_clock::now();
   if(changed)motion++;
   else {
     ++repeats;
     if(now-lastSent<std::chrono::milliseconds(100))return nullptr;
   }
   lastSent=now;sampled=first||seq%6==0;first=false;
   if(sampled)analyze();
   if(s->nt){
     D3D11_TEXTURE2D_DESC d{};s->tex->GetDesc(&d);
     if(p.w!=d.Width||p.h!=d.Height)s->clear();
   }
   if(!s->nt&&!make(*s))return nullptr;
   dispatch(index,s);
   ctx->Flush();
   s->used=true;s->sequence=++seq;
   return s;
 }
 ~Receiver(){rx.ReleaseReceiver();if(precise)timeEndPeriod(1);}
};
std::unique_ptr<Receiver> live;
void cleanup(void*){stagepgm::out.reset();live.reset();}
napi_value fail(napi_env env,const char* msg){napi_throw_error(env,nullptr,msg);return nullptr;}
napi_value getFrame(napi_env env,napi_callback_info){
 unsigned sequence=0;
 if(live&&live->moved()){
   if(!live->idle())return nullptr;
   // Sequence numbers name slots across the restart. Never reuse one.
   sequence=live->seq;live.reset();
 }
 if(!live){
   live=std::make_unique<Receiver>();live->seq=sequence;
   if(!live->open()){live.reset();return fail(env,"DX11 unavailable");}
 }
 bool sampled=false;
 Slot* s=live->next(sampled);
 if(!s)return live->error.empty()?nullptr:fail(env,live->error.c_str());
 napi_value obj; napi_create_object(env,&obj);
 auto setNum=[&](const char* key,uint32_t v){napi_value x;napi_create_uint32(env,v,&x);napi_set_named_property(env,obj,key,x);};
 auto setBuf=[&](const char* key,const void* ptr,size_t size){napi_value x;napi_create_buffer_copy(env,size,ptr,nullptr,&x);napi_set_named_property(env,obj,key,x);};
 setNum("edge",live->edge?1:0);
 setNum("seq",s->sequence);setNum("sampleSeq",s->sequence);setNum("coarse",live->coarse);setNum("motion",live->motion);setNum("captures",live->captures);setNum("duplicates",live->repeats);setNum("waits",live->waits);setNum("width",live->p.w);setNum("height",live->p.h);
 setNum("matte",live->p.apply?0x1000000u+(unsigned(live->p.r*255+.5)<<16)+(unsigned(live->p.g*255+.5)<<8)+unsigned(live->p.b*255+.5):0);
 setBuf("ntHandle",&s->nt,sizeof(HANDLE));
 if(sampled)setBuf("grid",live->pixels,sizeof live->pixels);
 return obj;
}
napi_value describe(napi_env env,const stageadapter::Info& info){
 napi_value obj,x;napi_create_object(env,&obj);
 char luid[32];snprintf(luid,sizeof luid,"%lx:%lx",(unsigned long)info.luid.HighPart,(unsigned long)info.luid.LowPart);
 napi_create_string_utf8(env,luid,NAPI_AUTO_LENGTH,&x);napi_set_named_property(env,obj,"luid",x);
 napi_create_uint32(env,info.vendor,&x);napi_set_named_property(env,obj,"vendorId",x);
 napi_create_uint32(env,info.device,&x);napi_set_named_property(env,obj,"deviceId",x);
 napi_create_string_utf16(env,reinterpret_cast<const char16_t*>(info.name.c_str()),info.name.size(),&x);napi_set_named_property(env,obj,"name",x);
 return obj;
}
// One texture from Chromium settles which adapter this process must share.
napi_value matchAdapter(napi_env env,napi_callback_info info){
 size_t n=1,len=0;napi_value arg;void* raw=nullptr;HANDLE handle=nullptr;
 napi_get_cb_info(env,info,&n,&arg,nullptr,nullptr);
 if(n!=1||napi_get_buffer_info(env,arg,&raw,&len)!=napi_ok||len!=sizeof(handle))return nullptr;
 memcpy(&handle,raw,sizeof(handle));
 const auto found=stageadapter::find([&](ID3D11Device* device){
   ComPtr<ID3D11Device1> dev;ComPtr<ID3D11Texture2D> tex;
   return SUCCEEDED(device->QueryInterface(IID_PPV_ARGS(&dev)))&&SUCCEEDED(dev->OpenSharedResource1(handle,IID_PPV_ARGS(&tex)));
 });
 if(!found.known)return nullptr;
 stageadapter::choose(found);
 return describe(env,found);
}
// Slow, so callers ask only while no picture arrives. Never touches a live receiver.
// Pass back the last share to skip the search for a sender already looked at.
// { found:false } | { unchanged:true } | { found:true, adapter } | { found:true, adapter:null } when nothing can open it.
napi_value findSender(napi_env env,napi_callback_info info){
 size_t argc=1;napi_value arg;uint32_t last=0;
 napi_get_cb_info(env,info,&argc,&arg,nullptr,nullptr);
 if(argc)napi_get_value_uint32(env,arg,&last);
 spoutDX probe;
 unsigned w=0,h=0;HANDLE share=nullptr;DWORD format=0;
 const bool found=probe.GetSenderInfo("VTubeStudioSpout",w,h,share,format)&&share;
 napi_value obj,x;napi_create_object(env,&obj);
 napi_get_boolean(env,found,&x);napi_set_named_property(env,obj,"found",x);
 if(!found)return obj;
 const uint32_t id=HandleToULong(share);
 if(last&&last==id){napi_get_boolean(env,true,&x);napi_set_named_property(env,obj,"unchanged",x);return obj;}
 napi_create_uint32(env,id,&x);napi_set_named_property(env,obj,"share",x);
 const auto at=stageadapter::find([&](ID3D11Device* device){
   ComPtr<ID3D11Texture2D> tex;
   return SUCCEEDED(device->OpenSharedResource(share,IID_PPV_ARGS(&tex)));
 });
 if(at.known){
   const auto now=stageadapter::current();napi_value mine;x=describe(env,at);
   napi_get_boolean(env,now.known&&stageadapter::same(now.luid,at.luid),&mine);napi_set_named_property(env,x,"current",mine);
 }else napi_get_null(env,&x);
 napi_set_named_property(env,obj,"adapter",x);
 return obj;
}
napi_value release(napi_env env,napi_callback_info info){
 size_t n=1;napi_value arg;uint32_t seq;
 napi_get_cb_info(env,info,&n,&arg,nullptr,nullptr);
 if(live&&n&&napi_get_value_uint32(env,arg,&seq)==napi_ok)
   for(auto& s:live->pool)if(s.sequence==seq)s.used=false;
 return nullptr;
}
}
NAPI_MODULE_INIT(){
 napi_property_descriptor api[]={{"frame",nullptr,getFrame},{"release",nullptr,release},
   {"sendPGM",nullptr,stagepgm::push},{"getStatus",nullptr,stagepgm::status},{"closePGM",nullptr,stagepgm::stop}};
 napi_property_descriptor adapterApi[]={{"matchAdapter",nullptr,matchAdapter},{"findSender",nullptr,findSender}};
 napi_property_descriptor clockApi={"observeOBSClock",nullptr,stagepgm::observeClock};
 napi_define_properties(env,exports,sizeof(api)/sizeof(*api),api);
 napi_define_properties(env,exports,2,adapterApi);
 napi_define_properties(env,exports,1,&clockApi);
 napi_add_env_cleanup_hook(env,cleanup,nullptr);return exports;
}

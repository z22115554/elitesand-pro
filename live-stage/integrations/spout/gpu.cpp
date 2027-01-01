// Windows-only Spout2 -> DX11 texture pool for a sandboxed Electron renderer.
// Pixels stay on the GPU. Only an alpha grid and four bytes per tile return to the CPU.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <node_api.h>
#include <d3d11.h>
#include <mmsystem.h>
#include <d3dcompiler.h>
#include <dxgi1_2.h>
#include <wrl/client.h>
#include <memory>
#include <set>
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
constexpr char defaultSender[]="VTubeStudioSpout";
enum class Alpha { Detect, Straight, Premultiplied };
std::string source=defaultSender;
Alpha alpha=Alpha::Detect;
const char* hlsl=R"shader(
Texture2D<float4> inputFrame:register(t0);
Texture2D<float4> priorFrame:register(t1);
groupshared uint different;
groupshared uint moment;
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
   if(lane==0){different=0;if(sampleNow==2)moment=0;}
   GroupMemoryBarrierWithGroupSync();
   uint bits=any(c!=priorFrame.Load(int3(p,0)))?1:0;
   // Detect movement towards a narrow edge in the same pass as the
   // pixel comparison. Never strip watermarks, props or translucent pixels.
   if(h>=7680&&w*2<h&&c.a>0.0&&(p.x<w/64||p.x>=w-w/64))bits|=2;
   if(bits)InterlockedOr(different,bits);
   // External performers can walk across the whole frame. A 16x16 tile
   // holds at most 768 units of coverage (10 bits) and 11520 of local
   // first moment (14 bits). Reuse the existing readback, including on
   // frames without a calibration grid. VTS never runs this reduction.
   if(sampleNow==2 && c.a>0){
     uint weight=(uint)round(saturate(c.a)*3);
     InterlockedAdd(moment,weight*(1+((p.x&15)<<10)));
   }
   GroupMemoryBarrierWithGroupSync();
   if(lane==0){
     float4 tile=float4(different&1,(different>>1)&1,0,0);
     if(sampleNow==2)tile=float4(different,moment&255,(moment>>8)&255,moment>>16)/255.0;
     grid[block.xy+uint2(0,96)]=tile;
   }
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
 bool used=false,retired=false;
 unsigned sequence=0;
 void clear(){view.Reset();tex.Reset();if(nt){CloseHandle(nt);nt=nullptr;}retired=false;}
 void retire(){if(used)retired=true;else clear();}
 void release(){used=false;if(retired)clear();}
 ~Slot(){clear();}
};
struct Params{float r=0,g=0,b=0,apply=0;unsigned w=0,h=0,sample=0,dummy=0;};
// ReceiveTexture reports connection status. On a lock timeout it may leave
// IsFrameNew set from the previous call without writing the destination at
// all. Advancing a rotating destination then replays a several-frame-old pose.
// Keep SDK discovery, adapter selection and frame counting, but make the
// actual copy (under the sender's lock) the only way to advance the ring.
struct SpoutInput : spoutDX {
 HANDLE access=nullptr;
 ComPtr<IDXGIKeyedMutex> keyed;
 void resetAccess(){
   keyed.Reset();
   if(access){CloseHandle(access);access=nullptr;}
 }
 ~SpoutInput(){resetAccess();}
 // We use ReceiveSenderData only, never the SDK's texture or image buffers.
 // Drop just this connection without ReleaseReceiver's 67 ms main-thread
 // sleep. Forget the handle even on a failed cross-adapter open.
 void disconnect(){
   resetAccess();
   if(m_pSharedTexture){m_pSharedTexture->Release();m_pSharedTexture=nullptr;}
   m_dxShareHandle=nullptr;
   if(m_bSpoutInitialized){
     frame.CloseAccessMutex();
     frame.CleanupFrameCount();
   }
   m_Width=m_Height=0;
   m_bUpdated=m_bSpoutInitialized=false;
   SetReceiverName(source.c_str());
 }
 DXGI_FORMAT inputFormat(){
   // Read byte values in the same transfer space as the compositor.
   switch(GetSenderFormat()){
     case DXGI_FORMAT_R8G8B8A8_TYPELESS:
     case DXGI_FORMAT_R8G8B8A8_UNORM_SRGB:return DXGI_FORMAT_R8G8B8A8_UNORM;
     case DXGI_FORMAT_B8G8R8A8_TYPELESS:
     case DXGI_FORMAT_B8G8R8A8_UNORM_SRGB:return DXGI_FORMAT_B8G8R8A8_UNORM;
     default:return GetSenderFormat();
   }
 }
 bool refresh(){
   if(!ReceiveSenderData()){
     disconnect();return false;
   }
   if(!m_pSharedTexture){resetAccess();return false;}
   if(m_bUpdated){
     resetAccess();
     // CopyResource has no return value. Do not submit an incompatible
     // destination when a sender is in the middle of changing its format.
     D3D11_TEXTURE2D_DESC d{};m_pSharedTexture->GetDesc(&d);
     if(d.Width!=GetSenderWidth()||d.Height!=GetSenderHeight()||d.Format!=GetSenderFormat()||
        d.ArraySize!=1||d.MipLevels!=1||d.SampleDesc.Count!=1){
       disconnect();return false;
     }
     if(frame.IsKeyedMutex(m_pSharedTexture))
       m_pSharedTexture->QueryInterface(IID_PPV_ARGS(&keyed));
     else{
       // The pinned Spout SDK's named lock otherwise waits 67 ms on the
       // Electron main thread. Prefer another poll over blocking the show.
       const auto name=std::string(GetSenderName())+"_SpoutAccessMutex";
       access=OpenMutexA(SYNCHRONIZE|MUTEX_MODIFY_STATE,FALSE,name.c_str());
     }
   }
   return true;
 }
 bool copyNew(ID3D11Texture2D* target){
   if(keyed){
     const HRESULT hr=keyed->AcquireSync(0,0);
     if(hr==WAIT_ABANDONED)disconnect();
     if(hr!=S_OK)return false;
   }else if(access){
     const DWORD result=WaitForSingleObject(access,0);
     if(result==WAIT_ABANDONED)ReleaseMutex(access);
     if(result!=WAIT_OBJECT_0)return false;
   }else if(!frame.CheckTextureAccess(m_pSharedTexture))return false;
   const bool fresh=frame.GetNewFrame();
   if(fresh){
     m_pImmediateContext->CopyResource(target,m_pSharedTexture);
     m_pImmediateContext->Flush();
   }
   if(keyed)keyed->ReleaseSync(0);
   else if(access)ReleaseMutex(access);
   else frame.AllowTextureAccess(m_pSharedTexture);
   return fresh;
 }
};
struct Receiver{
 // Scope the Windows timer request to the capture process lifetime.
 const bool precise=timeBeginPeriod(1)==TIMERR_NOERROR;
 SpoutInput rx;
 Slot pool[count];
 unsigned seq=0;
 ID3D11Device* device=nullptr;
 ID3D11DeviceContext* ctx=nullptr;
 struct Input {
   ComPtr<ID3D11Texture2D> tex,read;
   ComPtr<ID3D11ShaderResourceView> srv;
   unsigned lastUse=0;
   bool queued=false;
 } input[ring];
 ComPtr<ID3D11Texture2D> grid;
 unsigned previous=ring,motion=0,coarse=0,captures=0,repeats=0,waits=0;
 bool configured=false,first=true,edge=false,hasSilhouette=false;
 std::deque<unsigned> pending;
 std::chrono::steady_clock::time_point lastSent{};
 ComPtr<ID3D11UnorderedAccessView> gridView;
 ComPtr<ID3D11Buffer> params;
 ComPtr<ID3D11ComputeShader> shader;
 ComPtr<ID3D11Query> written;
 Slot* publishing=nullptr;
 bool publishingSample=false;
 Params p;
 unsigned char pixels[S*S*4]{};
 double portraitU=-1;
 std::string error;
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
   D3D11_QUERY_DESC q{D3D11_QUERY_EVENT,0};
   if(!check(device->CreateQuery(&q,&written),"input completion"))return false;
   D3D11_BUFFER_DESC b{};b.ByteWidth=sizeof(Params);b.BindFlags=D3D11_BIND_CONSTANT_BUFFER;
   return check(device->CreateBuffer(&b,nullptr,&params),"params");
 }
 // A new document must start with a fresh silhouette, never the old song's
 // last queued pose. Brief handoffs can keep their matching allocations.
 void resetInput(bool trim){
   if(publishing){publishing->release();publishing=nullptr;}
   first=true;pending.clear();previous=ring;
   for(auto& k:input)k.queued=false;
   if(!trim)return;
   configured=false;
   edge=hasSilhouette=false;
   p={};
   for(auto& s:pool)s.retire();
   for(auto& k:input)k={};
   gridView.Reset();grid.Reset();
 }
 bool configure(){
   resetInput(true);
   p.w=rx.GetSenderWidth();p.h=rx.GetSenderHeight();
   p.apply=alpha==Alpha::Premultiplied?1.f:0.f;
   auto fmt=rx.inputFormat();
   if(!p.w||!p.h||p.w>8192||p.h>9216||p.w*p.h>33554432u||
      (fmt!=DXGI_FORMAT_B8G8R8A8_UNORM&&fmt!=DXGI_FORMAT_R8G8B8A8_UNORM)){error="Unsupported Spout format";return false;}
   D3D11_TEXTURE2D_DESC d{};
   d.MipLevels=d.ArraySize=1;d.SampleDesc.Count=1;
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
   p.sample=slot?0:(source==defaultSender?1:2);
   ctx->UpdateSubresource(params.Get(),0,nullptr,&p,0,0);
   ctx->CSSetShader(shader.Get(),nullptr,0);
   ctx->CSSetConstantBuffers(0,1,params.GetAddressOf());
   ID3D11ShaderResourceView* srvs[]={input[index].srv.Get(),slot?nullptr:input[previous<ring?previous:index].srv.Get()};
   ctx->CSSetShaderResources(0,2,srvs);
   ID3D11UnorderedAccessView* uavs[]={slot?slot->view.Get():nullptr,slot?nullptr:gridView.Get()};
   ctx->CSSetUnorderedAccessViews(0,2,uavs,nullptr);
   ctx->Dispatch(std::max(6u,(p.w+15)/16),std::max(6u,(p.h+15)/16),1);
   srvs[0]=srvs[1]=nullptr;
   ctx->CSSetShaderResources(0,2,srvs);
   uavs[0]=uavs[1]=nullptr;
   ctx->CSSetUnorderedAccessViews(0,2,uavs,nullptr);
 }
 // Keep the most recent input for the exact pixel comparison. Normally two
 // surfaces suffice. The other two absorb readback jitter only when needed.
 bool capture(){
   unsigned next=ring;
   for(unsigned i=0;i<ring;i++){
     auto& k=input[i];
     if(i==previous||k.queued)continue;
     if(next==ring)next=i;
     else if(k.tex&&captures-k.lastUse>240){k.srv.Reset();k.tex.Reset();}
   }
   if(next==ring)return false;
   auto& k=input[next];
   if(!k.srv){
     D3D11_TEXTURE2D_DESC d{};
     d.Width=p.w;d.Height=p.h;d.MipLevels=d.ArraySize=1;d.SampleDesc.Count=1;
     d.Format=rx.inputFormat();d.BindFlags=D3D11_BIND_SHADER_RESOURCE;
     if(!check(device->CreateTexture2D(&d,nullptr,&k.tex),"Spout input")||
        !check(device->CreateShaderResourceView(k.tex.Get(),nullptr,&k.srv),"input view"))return false;
   }
   if(!rx.copyNew(k.tex.Get()))return false;
   k.lastUse=++captures;
   dispatch(next);
   ctx->CopyResource(k.read.Get(),grid.Get());
   ctx->Flush();
   k.queued=true;pending.push_back(next);previous=next;
   return true;
 }
 // Find the upper silhouette's horizontal centre at source precision.
 // Integrate the top fifth of the silhouette by coverage. A fractional
 // last row avoids a sudden jump when hair or shoes cross a tile boundary.
 void measurePortrait(const D3D11_MAPPED_SUBRESOURCE& map,bool& changed){
   const unsigned rows=(p.h+15)/16,columns=(p.w+15)/16;
   uint64_t mass[576]{},sum[576]{}; // maximum input height 9216
   uint64_t total=0;
   for(unsigned y=0;y<rows;y++){
     auto* row=static_cast<const uint8_t*>(map.pData)+map.RowPitch*(y+S);
     for(unsigned x=0;x<columns;x++){
       auto* tile=row+4*x;
       changed|=(tile[0]&1)!=0;
       edge|=(tile[0]&2)!=0;
       const unsigned packed=tile[1]|(tile[2]<<8)|(tile[3]<<16);
       const unsigned weight=packed&1023;
       mass[y]+=weight;
       sum[y]+=weight*(x*16)+(packed>>10);
     }
     total+=mass[y];
   }
   portraitU=-1;
   if(!total)return;
   const double target=double(total)*.20;
   double remaining=target,xSum=0;
   for(unsigned y=0;y<rows&&remaining>0;y++){
     if(!mass[y])continue;
     const double take=std::min(remaining,double(mass[y]));
     xSum+=sum[y]*(take/mass[y]);
     remaining-=take;
   }
   portraitU=(xSum/target+.5)/p.w;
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
   // The pool is a ceiling, not a reservation. Reuse only surfaces for
   // which Chromium has released every reference. Trim burst-only spares.
   Slot* s=nullptr;
   for(auto& k:pool){
     if(k.used)continue;
     if(k.nt&&seq-k.sequence>240)k.clear();
     if(!s||(!s->nt&&k.nt))s=&k;
   }
   if(!s)return nullptr;
   if(!rx.refresh()){
     if(configured)resetInput(true);
     return nullptr;
   }
   bool updated=rx.IsUpdated();
   if(source!=rx.GetSenderName()){
     rx.disconnect();
     resetInput(true);return nullptr;
   }
   if(device!=rx.GetDX11Device()){
     if(device){
       resetInput(true);
       shader.Reset();params.Reset();written.Reset();
     }
     device=rx.GetDX11Device();ctx=rx.GetDX11Context();
     if(!device||!ctx||!setup())return nullptr;
   }
   if(!shader||!params||!written)return nullptr;
   if(updated||!configured){configure();return nullptr;}
   const bool captured=capture();
   // Even if the sender has paused, deliver its final pending pose. Don't
   // wait for the GPU on Electron's event thread or overwrite queued inputs.
   if(!error.empty()||pending.empty()||(captured&&pending.size()==1))return nullptr;
   const auto index=pending.front();
   D3D11_MAPPED_SUBRESOURCE map{};
   auto staging=input[index].read.Get();
   auto hr=ctx->Map(staging,0,D3D11_MAP_READ,D3D11_MAP_FLAG_DO_NOT_WAIT,&map);
   if(hr==DXGI_ERROR_WAS_STILL_DRAWING){waits++;return nullptr;}
   pending.pop_front();input[index].queued=false;
   if(!check(hr,"sample map"))return nullptr;
   bool changed=first,sparseChange=first;
   for(unsigned y=0;y<S;y++){
     auto* row=static_cast<uint8_t*>(map.pData)+map.RowPitch*y;
     sparseChange=sparseChange||memcmp(pixels+y*S*4,row,S*4)!=0;
     memcpy(pixels+y*S*4,row,S*4);
   }
   changed|=sparseChange;
   edge=false;
   if(source!=defaultSender)measurePortrait(map,changed);
   else for(unsigned y=0;(!changed||(!edge&&p.h>=7680&&p.w*2<p.h))&&y<(p.h+15)/16;y++){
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
   if(!s->nt&&!make(*s))return nullptr;
   // Do not pair a newly empty texture with a previous actor's alignment,
   // or wait six frames to recognize its return. This is the same sample
   // threshold as performer.js EDGE_ALPHA, never a key on the actual image.
   bool visible=false;
   for(unsigned i=3;i<sizeof pixels;i+=4)if(pixels[i]>=96){visible=true;break;}
   // The 96x96 grid has already been read for this texture. Hand it to
   // the desk on every delivery: a cropped VTS restart must not spend
   // five frames on air using the previous full-body measurement.
   lastSent=now;sampled=true;
   if((first||seq%6==0||visible!=hasSilhouette)&&alpha==Alpha::Detect)analyze();
   first=false;hasSilhouette=visible;
   dispatch(index,s);
   ctx->End(written.Get());
   ctx->Flush();
   s->used=true;s->sequence=++seq;
   return s;
 }
 // Flush only submits the commands. Electron reads on a different D3D
 // device and may otherwise see the previous occupant of this very slot.
 // Keep the pose, measurement and slot together until the write completes.
 Slot* publish(bool& sampled){
   if(!publishing)publishing=next(publishingSample);
   if(!publishing)return nullptr;
   auto hr=ctx->GetData(written.Get(),nullptr,0,D3D11_ASYNC_GETDATA_DONOTFLUSH);
   if(hr==S_FALSE)return nullptr;
   Slot* s=publishing;publishing=nullptr;
   if(!check(hr,"input completion")){s->release();first=true;return nullptr;}
   sampled=publishingSample;
   return s;
 }
 ~Receiver(){rx.ReleaseReceiver();if(precise)timeEndPeriod(1);}
};
std::unique_ptr<Receiver> live;
void cleanup(void*){stagepgm::out.reset();live.reset();}
napi_value fail(napi_env env,const char* msg){napi_throw_error(env,nullptr,msg);return nullptr;}
napi_value getFrame(napi_env env,napi_callback_info){
 // Survive a failed attempt to reopen the adapter as well as a clean switch.
 static unsigned sequence=0;
 if(live&&live->moved()){
   live->resetInput(false);
   if(!live->idle())return nullptr;
   // Sequence numbers name slots across the restart. Never reuse one.
   sequence=live->seq;live.reset();
 }
 if(!live){
   live=std::make_unique<Receiver>();live->seq=sequence;
   if(!live->open()){live.reset();return fail(env,"DX11 unavailable");}
 }
 bool sampled=false;
 Slot* s=live->publish(sampled);
 if(live->publishing){
   // false means a submitted write is still in progress. An ordinary
   // undefined result means no pose is available for this input poll.
   napi_value pending;napi_get_boolean(env,false,&pending);return pending;
 }
 if(!s)return live->error.empty()?nullptr:fail(env,live->error.c_str());
 napi_value obj; napi_create_object(env,&obj);
 auto setNum=[&](const char* key,uint32_t v){napi_value x;napi_create_uint32(env,v,&x);napi_set_named_property(env,obj,key,x);};
 auto setBuf=[&](const char* key,const void* ptr,size_t size){napi_value x;napi_create_buffer_copy(env,size,ptr,nullptr,&x);napi_set_named_property(env,obj,key,x);};
 setNum("edge",live->edge?1:0);
 setNum("seq",s->sequence);setNum("sampleSeq",s->sequence);setNum("coarse",live->coarse);setNum("motion",live->motion);setNum("captures",live->captures);setNum("duplicates",live->repeats);setNum("waits",live->waits);setNum("width",live->p.w);setNum("height",live->p.h);
 setNum("matte",live->p.apply?0x1000000u+(unsigned(live->p.r*255+.5)<<16)+(unsigned(live->p.g*255+.5)<<8)+unsigned(live->p.b*255+.5):0);
 setBuf("ntHandle",&s->nt,sizeof(HANDLE));
 if(source!=defaultSender&&live->portraitU>=0){
   napi_value u;napi_create_double(env,live->portraitU,&u);napi_set_named_property(env,obj,"portraitU",u);
 }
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
// Keep room for Spout's "_Count_Semaphore" suffix and terminating NUL in
// its 256-byte named objects. Never truncate a name or follow active sender.
constexpr size_t nameLimit=256-sizeof("_Count_Semaphore");
bool validSender(const std::string& name){
 constexpr char own[]="Elitesand Live Stage PGM";
 if(name.empty()||name.size()>nameLimit||!_strnicmp(name.c_str(),own,sizeof own-1))return false;
 wchar_t wide[nameLimit];
 int n=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,name.data(),int(name.size()),wide,int(nameLimit));
 bool visible=false;
 for(int i=0;i<n;i++){
   const wchar_t c=wide[i];
   if(c<32||(c>=127&&c<=159)||c==L'\\')return false;
   WORD flags=0;
   if(GetStringTypeW(CT_CTYPE1,&c,1,&flags)&&!(flags&C1_SPACE))visible=true;
 }
 return visible;
}
bool readString(napi_env env,napi_value v,std::string& out){
 // N-API's UTF-8 conversion silently replaces lone surrogates. Reject
 // them instead of accidentally selecting a different sender.
 char16_t wide[nameLimit+2];size_t n=0;
 if(napi_get_value_string_utf16(env,v,wide,nameLimit+2,&n)!=napi_ok||n>nameLimit)return false;
 char text[nameLimit];
 int bytes=WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,reinterpret_cast<const wchar_t*>(wide),
   int(n),text,int(nameLimit),nullptr,nullptr);
 if(!bytes)return false;
 out.assign(text,bytes);return true;
}
napi_value listSenders(napi_env env,napi_callback_info){
 // One SDK snapshot. Avoid creating a DX receiver and rescanning the
 // entire sender set for each entry on Electron's main thread.
 spoutSenderNames probe;std::set<std::string> names;
 probe.GetSenderNames(&names);
 napi_value result;napi_create_array(env,&result);
 unsigned i=0;
 for(const auto& name:names){
   SharedTextureInfo info{};
   if(!validSender(name)||!probe.getSharedInfo(name.c_str(),&info)||!info.shareHandle)continue;
   napi_value v;napi_create_string_utf8(env,name.data(),name.size(),&v);
   napi_set_element(env,result,i++,v);
 }
 return result;
}
napi_value selectSender(napi_env env,napi_callback_info info){
 size_t n=2;napi_value args[2];napi_get_cb_info(env,info,&n,args,nullptr,nullptr);
 std::string name,mode="auto";
 if(n<1||!readString(env,args[0],name)||!validSender(name))return fail(env,"Invalid Spout sender name");
 napi_valuetype type=napi_undefined;
 if(n>=2)napi_typeof(env,args[1],&type);
 if(type!=napi_undefined&&!readString(env,args[1],mode))return fail(env,"Invalid Spout alpha mode");
 Alpha next;
 if(mode=="auto"){
   if(name==defaultSender)next=Alpha::Detect;
   else next=_strnicmp(name.c_str(),"Warudo",6)==0?Alpha::Premultiplied:Alpha::Straight;
 }else if(mode=="straight")next=Alpha::Straight;
 else if(mode=="premultiplied")next=Alpha::Premultiplied;
 else return fail(env,"Invalid Spout alpha mode");
 const bool changed=source!=name||alpha!=next;
 source=name;alpha=next;
 if(live){
   // Never replay unissued writes or queued samples, even on a same-name
   // reconnect. Retire borrowed textures only after release(seq).
   live->resetInput(changed);
   if(changed)live->rx.disconnect();
 }
 napi_value ok;napi_get_boolean(env,true,&ok);return ok;
}
// Slow, so callers ask only while no picture arrives. Never touches a live receiver.
// Pass back the last share to skip the search for a sender already looked at.
// { found:false } | { unchanged:true } | { found:true, adapter } | { found:true, adapter:null } when nothing can open it.
napi_value findSender(napi_env env,napi_callback_info info){
 size_t argc=2;napi_value args[2];uint32_t last=0;
 napi_get_cb_info(env,info,&argc,args,nullptr,nullptr);
 std::string name=defaultSender;
 napi_valuetype type=napi_undefined;
 if(argc)napi_typeof(env,args[0],&type);
 // findSender(last[, name]) preserves old callers. Also accept a name
 // on its own or findSender(name, last) for a direct named probe.
 const bool named=type==napi_string;
 const size_t shareIndex=named?1:0,nameIndex=named?0:1;
 if(argc>shareIndex)napi_get_value_uint32(env,args[shareIndex],&last);
 if(argc>nameIndex){
   napi_typeof(env,args[nameIndex],&type);
   if(type!=napi_undefined&&(!readString(env,args[nameIndex],name)||!validSender(name)))
     return fail(env,"Invalid Spout sender name");
 }
 spoutSenderNames probe;
 unsigned w=0,h=0;HANDLE share=nullptr;DWORD format=0;
 const bool found=probe.GetSenderInfo(name.c_str(),w,h,share,format)&&share;
 napi_value obj,x;napi_create_object(env,&obj);
 napi_get_boolean(env,found,&x);napi_set_named_property(env,obj,"found",x);
 if(!found)return obj;
 napi_create_uint32(env,w,&x);napi_set_named_property(env,obj,"width",x);
 napi_create_uint32(env,h,&x);napi_set_named_property(env,obj,"height",x);
 napi_create_uint32(env,format,&x);napi_set_named_property(env,obj,"format",x);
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
   for(auto& s:live->pool)if(s.used&&s.sequence==seq)s.release();
 return nullptr;
}
napi_value resetInput(napi_env env,napi_callback_info info){
 size_t n=1;napi_value arg;bool trim=false;
 napi_get_cb_info(env,info,&n,&arg,nullptr,nullptr);
 if(live&&n&&napi_get_value_bool(env,arg,&trim)==napi_ok)live->resetInput(trim);
 return nullptr;
}
}
NAPI_MODULE_INIT(){
#ifdef STAGE_GPU_ID
 napi_value sourceId;
 napi_create_string_utf8(env,STAGE_GPU_ID,NAPI_AUTO_LENGTH,&sourceId);
 napi_set_named_property(env,exports,"sourceId",sourceId);
#endif
 napi_property_descriptor api[]={{"frame",nullptr,getFrame},{"release",nullptr,release},{"resetInput",nullptr,resetInput},
   {"sendPGM",nullptr,stagepgm::push},{"getStatus",nullptr,stagepgm::status},{"closePGM",nullptr,stagepgm::stop}};
 napi_property_descriptor adapterApi[]={{"matchAdapter",nullptr,matchAdapter},{"findSender",nullptr,findSender},
   {"listSenders",nullptr,listSenders},{"selectSender",nullptr,selectSender}};
 napi_property_descriptor clockApi={"observeOBSClock",nullptr,stagepgm::observeClock};
 napi_define_properties(env,exports,sizeof(api)/sizeof(*api),api);
 napi_define_properties(env,exports,sizeof(adapterApi)/sizeof(*adapterApi),adapterApi);
 napi_define_properties(env,exports,1,&clockApi);
 napi_add_env_cleanup_hook(env,cleanup,nullptr);return exports;
}

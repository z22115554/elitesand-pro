// Dedicated SpoutDX receiver. One instance per local bridge process, independent of lyric senders.
#include <node_api.h>
#include <d3d11.h>
#include <wrl/client.h>
#include <memory>
#include <string>
#include <cstring>
#include "SpoutDX.h"

namespace {
using Microsoft::WRL::ComPtr;
std::unique_ptr<spoutDX> rx;
std::string name;
ComPtr<ID3D11Texture2D> staging;
ID3D11Device* owner=nullptr;
D3D11_TEXTURE2D_DESC last={};
void releaseImage() { staging.Reset(); owner=nullptr; }
void closeRx(void*) {
  releaseImage();
  if (rx) { rx->ReleaseReceiver(); rx.reset(); }
}
napi_value fail(napi_env env, const char* msg) {
  napi_throw_error(env, nullptr, msg);
  return nullptr;
}
napi_value start(napi_env env, napi_callback_info info) {
  char s[256] = {};
  napi_value arg;
  size_t argc=1,len=0;
  napi_get_cb_info(env,info,&argc,&arg,nullptr,nullptr);
  if (!argc || napi_get_value_string_utf8(env,arg,s,sizeof s,&len)!=napi_ok || !len || len>=255)
    return fail(env,"sender required");
  if (std::string(s,len)!="VTubeStudioSpout") return fail(env,"Invalid Spout sender name");
  closeRx(nullptr);
  name=s;
  rx=std::make_unique<spoutDX>();
  rx->SetReceiverName(name.c_str());
  rx->SetAdapterAuto(true);
  if (!rx->OpenDirectX11()) { closeRx(nullptr); return fail(env,"DX11 unavailable"); }
  return nullptr;
}
napi_value receive(napi_env env,bool quality) {
  if (!rx) return fail(env,"not started");
  if (!rx->ReceiveTexture()) { releaseImage(); return nullptr; }
  if (name!=rx->GetSenderName()) {
    releaseImage(); rx->ReleaseReceiver(); rx->SetReceiverName(name.c_str()); return nullptr;
  }
  if (!rx->IsFrameNew()) return nullptr;
  auto* src=rx->GetSenderTexture();
  auto* dev=rx->GetDX11Device();
  auto* ctx=rx->GetDX11Context();
  if (!src || !dev || !ctx) return nullptr;
  D3D11_TEXTURE2D_DESC d={};
  src->GetDesc(&d);
  const unsigned w=d.Width,h=d.Height;
  if (!w || !h || w>8192 || h>(quality?9216u:8192u) || w*h>(quality?33554432u:16777216u) || d.SampleDesc.Count!=1)
    return fail(env,"invalid dimensions");
  const bool bgra=d.Format==DXGI_FORMAT_B8G8R8A8_UNORM || d.Format==DXGI_FORMAT_B8G8R8A8_UNORM_SRGB;
  if (!bgra && d.Format!=DXGI_FORMAT_R8G8B8A8_UNORM && d.Format!=DXGI_FORMAT_R8G8B8A8_UNORM_SRGB)
    return fail(env,"unsupported texture format");
  if (!staging || dev!=owner || last.Width!=w || last.Height!=h || last.Format!=d.Format) {
    releaseImage();
    d.Usage=D3D11_USAGE_STAGING;
    d.BindFlags=d.MiscFlags=0;
    d.CPUAccessFlags=D3D11_CPU_ACCESS_READ;
    if (FAILED(dev->CreateTexture2D(&d,nullptr,staging.GetAddressOf()))) return fail(env,"staging texture");
    last=d; owner=dev;
  }
  ctx->CopyResource(staging.Get(),src);
  // Only the alignment check needs samples. Never send a larger raw frame
  // through the browser bridge. The GPU transport uses the full texture.
  const unsigned step=quality&&w>=1200&&h>=1200?(w<h?w:h)/600:1;
  const unsigned sw=(w+step-1)/step, sh=(h+step-1)/step;
  napi_value frame;
  void* raw=nullptr;
  if (napi_create_buffer(env,8+size_t(sw)*sh*4,&raw,&frame)!=napi_ok) return fail(env,"frame allocation");
  D3D11_MAPPED_SUBRESOURCE map={};
  if (FAILED(ctx->Map(staging.Get(),0,D3D11_MAP_READ,0,&map))) {
    releaseImage(); return fail(env,"texture readback");
  }
  auto* dst=static_cast<unsigned char*>(raw);
  std::memcpy(dst,&sw,4); std::memcpy(dst+4,&sh,4);
  // VTS windows can have odd widths. Neither the wire header nor row pitch implies SIMD alignment.
  // Exact clear margin at preset changes, including translucent accessories.
  unsigned margin=w/2;
  if(quality){
    for(unsigned y=0;y<h && margin;y++){
      auto* row=static_cast<const unsigned char*>(map.pData)+size_t(y)*map.RowPitch;
      for(unsigned x=0;x<margin;x++)if(row[4*x+3]||row[4*(w-x-1)+3]){margin=x;break;}
    }
  }
  for(unsigned y=0;y<sh;y++){
    auto* row=static_cast<const unsigned char*>(map.pData)+size_t(y)*step*map.RowPitch;
    auto* out=dst+8+size_t(y)*sw*4;
    if (step>1) {
      for(unsigned x=0;x<sw;x++){
        auto* pixel=row+size_t(x)*step*4;
        out[4*x]=pixel[bgra?2:0];out[4*x+1]=pixel[1];
        out[4*x+2]=pixel[bgra?0:2];out[4*x+3]=pixel[3];
      }
      continue;
    }
    if(!bgra) std::memcpy(out,row,w*4);
    else for(unsigned x=0;x<w*4;x+=4){
      out[x]=row[x+2]; out[x+1]=row[x+1]; out[x+2]=row[x]; out[x+3]=row[x+3];
    }
  }
  ctx->Unmap(staging.Get(),0);
  if(quality) {
    napi_value result,width,height,edge;
    napi_create_object(env,&result);
    napi_create_uint32(env,w,&width);napi_create_uint32(env,h,&height);
    napi_create_uint32(env,margin,&edge);
    napi_set_named_property(env,result,"clearMargin",edge);
    napi_set_named_property(env,result,"width",width);
    napi_set_named_property(env,result,"height",height);
    napi_set_named_property(env,result,"sample",frame);
    return result;
  }
  return frame;
}
napi_value read(napi_env env,napi_callback_info){return receive(env,false);}
napi_value preview(napi_env env,napi_callback_info){return receive(env,true);}
napi_value stop(napi_env,napi_callback_info) { closeRx(nullptr); return nullptr; }
}
NAPI_MODULE_INIT() {
#ifdef STAGE_GPU_ID
  napi_value sourceId;
  napi_create_string_utf8(env,STAGE_GPU_ID,NAPI_AUTO_LENGTH,&sourceId);
  napi_set_named_property(env,exports,"sourceId",sourceId);
#endif
  napi_property_descriptor api[]={{"start",nullptr,start},{"read",nullptr,read},{"stop",nullptr,stop},{"preview",nullptr,preview}};
  napi_define_properties(env,exports,4,api);
  napi_add_env_cleanup_hook(env,closeRx,nullptr);
  return exports;
}

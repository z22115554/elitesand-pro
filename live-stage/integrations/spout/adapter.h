// Shared D3D textures only open on the graphics adapter that made them. The desk,
// the VTS receiver and the PGM sender must therefore agree on one adapter, which is
// identified by trying the texture itself rather than by trusting a preference.
#pragma once
#include <d3d11_1.h>
#include <dxgi1_2.h>
#include <wrl/client.h>
#include <mutex>
#include <string>

namespace stageadapter {
using Microsoft::WRL::ComPtr;
struct Info {
 LUID luid{};
 unsigned vendor=0,device=0;
 std::wstring name;
 bool known=false;
};
inline std::mutex guard;
inline Info chosen;
inline bool same(const LUID& a,const LUID& b){return a.LowPart==b.LowPart&&a.HighPart==b.HighPart;}
inline Info current(){std::lock_guard<std::mutex> hold(guard);return chosen;}
inline void choose(const Info& next){std::lock_guard<std::mutex> hold(guard);chosen=next;}
inline Info describe(IDXGIAdapter1* adapter){
 DXGI_ADAPTER_DESC1 d{};Info info;
 if(FAILED(adapter->GetDesc1(&d)))return info;
 info.luid=d.AdapterLuid;info.vendor=d.VendorId;info.device=d.DeviceId;info.name=d.Description;info.known=true;
 return info;
}
// Calls test(device) on each adapter until one accepts. The preferred one goes first.
template<class Test> Info find(Test test){
 ComPtr<IDXGIFactory1> factory;
 if(FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&factory))))return {};
 const Info first=current();
 for(int pass=first.known?0:1;pass<2;pass++){
   ComPtr<IDXGIAdapter1> adapter;
   for(UINT i=0;factory->EnumAdapters1(i,adapter.ReleaseAndGetAddressOf())!=DXGI_ERROR_NOT_FOUND;i++){
     const Info info=describe(adapter.Get());
     if(!info.known||(first.known&&same(info.luid,first.luid))!=(pass==0))continue;
     ComPtr<ID3D11Device> device;
     if(FAILED(D3D11CreateDevice(adapter.Get(),D3D_DRIVER_TYPE_UNKNOWN,nullptr,D3D11_CREATE_DEVICE_BGRA_SUPPORT,
         nullptr,0,D3D11_SDK_VERSION,&device,nullptr,nullptr)))continue;
     if(test(device.Get()))return info;
   }
 }
 return {};
}
// Null keeps the system default, exactly as before any adapter was matched.
inline ComPtr<IDXGIAdapter1> pointer(){
 const Info info=current();
 ComPtr<IDXGIAdapter1> adapter;
 ComPtr<IDXGIFactory1> factory;
 if(!info.known||FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&factory))))return nullptr;
 for(UINT i=0;factory->EnumAdapters1(i,adapter.ReleaseAndGetAddressOf())!=DXGI_ERROR_NOT_FOUND;i++){
   if(same(describe(adapter.Get()).luid,info.luid))return adapter;
 }
 return nullptr;
}
}

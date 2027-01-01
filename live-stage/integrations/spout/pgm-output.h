// Dedicated D3D context. OBS timing can steer publication, never audio,
// frame production, texture copies, or a wait on the UI thread.
#pragma once
#include <d3d11_1.h>
#include <atomic>
#include <thread>
#include <mutex>
#include <deque>
#include <chrono>
#include <string>
#include "adapter.h"

namespace stagepgm {
using Microsoft::WRL::ComPtr;
using Clock=std::chrono::steady_clock;
using Ns=std::chrono::nanoseconds;
constexpr Ns independent(16666667);
constexpr Ns ntsc(16683333);
// The local SerialFrame reply arrives shortly after the OBS video tick.
// Keep the last five observations in the native monotonic clock domain.
// Missing whole frames do not change phase. Never count replies as frames.
struct Reference {
 Clock::time_point phase{},expires{};
 Ns period=independent;
};
class PhaseFilter {
 std::mutex guard;
 Reference ref;
 Clock::time_point points[5]{};
 unsigned count=0,index=0;
 Ns period{};
 static Ns wrap(Clock::duration d,Ns cycle){
   auto r=std::chrono::duration_cast<Ns>(d)%cycle;
   if(r>cycle/2)r-=cycle;
   if(r< -cycle/2)r+=cycle;
   return r;
 }
public:
 void observe(unsigned rate){
   const auto now=Clock::now();
   std::lock_guard<std::mutex> hold(guard);
   const auto cycle=rate==60000?independent:rate==59940?ntsc:Ns::zero();
   if(cycle!=period||cycle==Ns::zero()||
      (count&&now-points[(index+4)%5]>std::chrono::milliseconds(900))){
     ref={};period=cycle;count=index=0;
   }
   if(!cycle.count())return;
   points[index]=now;index=(index+1)%5;
   if(count<5)++count;
   if(count<5)return;
   // Try each sample as a circular origin so even an outlier half a
   // period away cannot split a good cluster across the wrap boundary.
   for(const auto origin:points){
     Ns offsets[5];
     for(int i=0;i<5;i++)offsets[i]=wrap(points[i]-origin,cycle);
     std::sort(offsets,offsets+5);
     const auto center=origin+offsets[2];
     int good=0;
     for(auto t:points)if(std::chrono::abs(wrap(t-center,cycle))<=std::chrono::microseconds(1400))++good;
     if(good>=4){
       ref={center,now+std::chrono::milliseconds(900),cycle};
       return;
     }
   }
   ref={};
 }
 Reference read(){
   std::lock_guard<std::mutex> hold(guard);
   return ref;
 }
 static Ns correction(Clock::time_point phase,Clock::time_point deadline,Ns cycle){
   auto delta=wrap(phase+std::chrono::microseconds(3200)-deadline,cycle);
   const Ns limit(320000);
   return std::clamp(delta/10,-limit,limit);
 }
};
struct Item {HANDLE handle;unsigned id;};
struct Surface {
 ComPtr<ID3D11Texture2D> copy,source;
 ComPtr<ID3D11Query> fence;
 unsigned id=0;
 bool valid=false;
};
class Output {
 std::mutex lock;
 std::deque<Item> queue;
 HANDLE tick=CreateEventW(nullptr,FALSE,FALSE,L"Local\\Elitesand.LiveStage.PGM.Tick.v1");
 HANDLE wake=CreateEventW(nullptr,FALSE,FALSE,nullptr);
 HANDLE timer=CreateWaitableTimerExW(nullptr,nullptr,CREATE_WAITABLE_TIMER_HIGH_RESOLUTION,TIMER_ALL_ACCESS);
 std::atomic_bool quit{false};
 std::thread thread;
 bool capture(ID3D11Device1* dev,ID3D11DeviceContext* ctx,Surface& s,Item item){
   s.id=item.id;s.valid=false;s.source.Reset();
   if(FAILED(dev->OpenSharedResource1(item.handle,IID_PPV_ARGS(&s.source)))){openFails++;return false;}
   D3D11_TEXTURE2D_DESC d{};s.source->GetDesc(&d);
   if(d.Width!=1920||d.Height!=1080||d.SampleDesc.Count!=1||d.Format!=DXGI_FORMAT_B8G8R8A8_UNORM){formatFails++;return false;}
   const bool keyed=(d.MiscFlags&D3D11_RESOURCE_MISC_SHARED_KEYEDMUTEX)!=0;
   if(!s.copy){
     D3D11_QUERY_DESC q={D3D11_QUERY_EVENT,0};
     if(FAILED(dev->CreateQuery(&q,&s.fence)))return false;
     d.MiscFlags=0;d.BindFlags=D3D11_BIND_SHADER_RESOURCE;d.Usage=D3D11_USAGE_DEFAULT;d.CPUAccessFlags=0;
     if(FAILED(dev->CreateTexture2D(&d,nullptr,&s.copy)))return false;
   }
   ComPtr<IDXGIKeyedMutex> key;
   if(keyed){
     if(FAILED(s.source.As(&key))||key->AcquireSync(0,2)!=S_OK){lockFails++;return false;}
   }
   ctx->CopyResource(s.copy.Get(),s.source.Get());
   ctx->End(s.fence.Get());ctx->Flush();
   if(key)key->ReleaseSync(0);
   s.valid=true;
   return true;
 }
 void run(){
   spoutDX tx;
   tx.SetSenderName("Elitesand Live Stage PGM");
   tx.SetSenderFormat(DXGI_FORMAT_B8G8R8A8_UNORM);
   ComPtr<ID3D11Device1> dev;
   // Spout releases the pointer it is given.
   if(auto adapter=stageadapter::pointer())tx.SetAdapterPointer(adapter.Detach());
   if(!tx.OpenDirectX11()||FAILED(tx.GetDX11Device()->QueryInterface(IID_PPV_ARGS(&dev)))){errors++;stopped=true;return;}
   auto* ctx=tx.GetDX11Context();
   HANDLE access=nullptr;
   bool congested=false;
   Surface pool[7];
   std::deque<Surface*> free,ready,inFlight;
   for(auto& s:pool)free.push_back(&s);
   auto deadline=Clock::now()+independent;
   HANDLE handles[]={wake,timer,tick};
   auto lastPulse=Clock::time_point::min();
   int consecutive=0;
   auto stopAt=Clock::time_point::max();
   while(true){
     if(quit&&stopAt==Clock::time_point::max())stopAt=Clock::now()+std::chrono::seconds(2);
     while(!free.empty()){
       Item item;
       {std::lock_guard<std::mutex> guard(lock);
        if(queue.empty())break;
        item=queue.front();queue.pop_front();}
       auto* s=free.front();free.pop_front();
       // Recycle on the same ordered D3D context. A steady sender need
       // not allocate seven 1080p textures, or keep spares after a burst.
       if(item.id%240==0)for(auto* spare:free){
         if(spare->copy&&item.id-spare->id>240){spare->copy.Reset();spare->fence.Reset();}
       }
       // Only an unbroken run of failures is final. A busy lock now and then is not.
       if(capture(dev.Get(),ctx,*s,item))streak=0;
       else {errors++;if(++streak>3)stopped=true;}
       inFlight.push_back(s);
     }
     while(!inFlight.empty()){
       auto* s=inFlight.front();
       if(s->valid){
         HRESULT hr=ctx->GetData(s->fence.Get(),nullptr,0,D3D11_ASYNC_GETDATA_DONOTFLUSH);
         if(hr==S_FALSE)break;
         if(FAILED(hr)){s->valid=false;errors++;}
       }
       inFlight.pop_front();
       s->source.Reset();completed=s->id;
       if(s->valid)ready.push_back(s);else free.push_front(s);
     }
     auto trim=[&](size_t keep){
       while(ready.size()>keep){
         free.push_front(ready.front());ready.pop_front();dropped++;
       }
     };
     trim(3);
     const auto now=Clock::now();
     // Exactly one reference at a time. The previous Lua event remains
     // compatible for users who already have it installed.
     const auto ref=filter.read();
     const bool direct=now<ref.expires;
     const bool legacy=!direct&&consecutive>=5&&now-lastPulse<independent*2;
     const auto period=direct?ref.period:independent;
     const bool synced=direct||legacy;
     clockRate=direct?(period==ntsc?59940u:60000u):legacy?1u:0u;
     const auto latest=deadline+(synced?std::chrono::milliseconds(6):std::chrono::milliseconds(0));
     const bool waiting=now>=deadline && now<latest && ready.empty() && !quit;
     if(now>=deadline&&!waiting){
       if(!ready.empty()&&!quit){
         // The SDK can wait 67 ms inside SendTexture and still report
         // success without copying. Briefly reserve the same named mutex
         // on this worker. Windows permits the SDK's nested acquisition.
         // While busy, keep retiring Chromium textures and checking quit.
         const DWORD acquired=access?WaitForSingleObject(access,1):WAIT_FAILED;
         if(acquired==WAIT_TIMEOUT){congested=true;continue;}
         // Once a reader has blocked longer than our entire queue, resume
         // with the current picture. Preserve normal short transitions.
         if(congested&&now>=deadline+period*3)trim(1);
         congested=false;
         if(synced && now-deadline>std::chrono::milliseconds(1))latePublished++;
         auto* s=ready.front();ready.pop_front();
         if(tx.SendTexture(s->copy.Get()))sent++;else errors++;
         if(acquired==WAIT_OBJECT_0||acquired==WAIT_ABANDONED)ReleaseMutex(access);
         if(!access){
           const auto name=std::string(tx.GetName())+"_SpoutAccessMutex";
           access=OpenMutexA(SYNCHRONIZE|MUTEX_MODIFY_STATE,FALSE,name.c_str());
         }
         free.push_front(s);
       }else if(synced)missedSlots++;
       deadline+=period;
       if(now>=deadline)deadline=now+period;
       if(direct){
         deadline+=PhaseFilter::correction(ref.phase,deadline,period);
         corrections++;
       }
     }
     if(quit&&(inFlight.empty()||now>=stopAt))break;
     const auto target=waiting?latest:deadline;
     const auto next=inFlight.empty()?target:std::min(target,now+std::chrono::milliseconds(1));
     LARGE_INTEGER delay;delay.QuadPart=-std::max<long long>(1,std::chrono::duration_cast<std::chrono::nanoseconds>(next-Clock::now()).count()/100);
     SetWaitableTimer(timer,&delay,0,nullptr,nullptr,FALSE);
     // OBS calls script_tick before rendering the scene. Publish the next
     // texture shortly after a read to allow the GPU time to finish the copy.
     if(WaitForMultipleObjects(tick?3:2,handles,FALSE,20)==WAIT_OBJECT_0+2){
       const auto now=Clock::now();
       ++pulses;
       const auto elapsed=lastPulse==Clock::time_point::min()?period:now-lastPulse;
       lastPulse=now;
       if(elapsed<period*3/4||elapsed>period*5/4){consecutive=0;continue;}
       if(++consecutive<5||direct)continue;
       deadline+=PhaseFilter::correction(now,deadline,period);
       corrections++;
     }
   }
   if(access)CloseHandle(access);
   tx.ReleaseSender();
 }
public:
 PhaseFilter filter;
 std::atomic<unsigned> clockRate{0};
 std::atomic<unsigned> latePublished{0},missedSlots{0},pulses{0},corrections{0},completed{0},dropped{0},sent{0},errors{0};
 std::atomic_bool stopped{false};
 unsigned streak=0;
 std::atomic<unsigned> openFails{0},formatFails{0},lockFails{0};
 unsigned last=0;
 Output(){if(wake&&timer)thread=std::thread(&Output::run,this);else {errors++;stopped=true;}}
 ~Output(){stop();if(tick)CloseHandle(tick);if(wake)CloseHandle(wake);if(timer)CloseHandle(timer);}
 void stop(){quit=true;SetEvent(wake);if(thread.joinable())thread.join();}
 unsigned push(HANDLE h){
   if(quit||stopped||last-completed>=5)return 0;
   {std::lock_guard<std::mutex> guard(lock);queue.push_back({h,++last});}
   SetEvent(wake);return last;
 }
};

std::unique_ptr<Output> out;
napi_value observeClock(napi_env env,napi_callback_info info){
 size_t n=1;napi_value arg;uint32_t rate=0;
 napi_get_cb_info(env,info,&n,&arg,nullptr,nullptr);
 if(out&&n==1&&napi_get_value_uint32(env,arg,&rate)==napi_ok)out->filter.observe(rate);
 return nullptr;
}
napi_value push(napi_env env,napi_callback_info info){
 size_t n=1,len=0;napi_value arg,r;void* raw=nullptr;HANDLE handle=nullptr;
 napi_get_cb_info(env,info,&n,&arg,nullptr,nullptr);
 if(n!=1||napi_get_buffer_info(env,arg,&raw,&len)!=napi_ok||len!=sizeof(handle))return nullptr;
 memcpy(&handle,raw,sizeof(handle));
 if(!out)out=std::make_unique<Output>();
 napi_create_uint32(env,out->push(handle),&r);return r;
}
napi_value status(napi_env env,napi_callback_info){
 napi_value obj;napi_create_object(env,&obj);
 auto put=[&](const char* k,unsigned val){napi_value x;napi_create_uint32(env,val,&x);napi_set_named_property(env,obj,k,x);};
 put("sourceCopyCompletedSequence",out?out->completed.load():0);
 put("framesSent",out?out->sent.load():0);put("framesDropped",out?out->dropped.load():0);
 put("latePublished",out?out->latePublished.load():0);put("missedSlots",out?out->missedSlots.load():0);
 put("pulses",out?out->pulses.load():0);put("adjustments",out?out->corrections.load():0);
 put("clockRate",out?out->clockRate.load():0);
 put("openFails",out?out->openFails.load():0);put("formatFails",out?out->formatFails.load():0);
 put("stopped",out&&out->stopped?1:0);
 put("lockFails",out?out->lockFails.load():0);
 put("errors",out?out->errors.load():0);return obj;
}
napi_value stop(napi_env,napi_callback_info){if(out)out->stop();return nullptr;}
}

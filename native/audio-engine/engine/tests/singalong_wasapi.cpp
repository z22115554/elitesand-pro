// SPDX-License-Identifier: MPL-2.0
// Manual Windows lab. Same capture-driven WASAPI timing as trial D.
// No default-device changes. Listening always requires an interactive confirmation.
#define NOMINMAX
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audiopolicy.h>
#include <avrt.h>
#include <conio.h>
#include <endpointvolume.h>
#include <functiondiscoverykeys_devpkey.h>
#include <ksmedia.h>
#include <wrl/client.h>
#include <charconv>
#include <cstring>
#include <memory>
#include "singalong_lab.h"

namespace {
using namespace es::lab;
using Microsoft::WRL::ComPtr;
#define OK_OR_STOP(expr) do { HRESULT code=(expr); if(FAILED(code)){ std::printf("WASAPI line=%d hr=%08lx\n",__LINE__,code); return false; } } while(false)

void message(const wchar_t* text) {
  DWORD count=0;
  WriteConsoleW(GetStdHandle(STD_OUTPUT_HANDLE),text,static_cast<DWORD>(wcslen(text)),&count,nullptr);
}
struct Event {
  HANDLE handle=CreateEventW(nullptr,FALSE,FALSE,nullptr);
  ~Event() { if(handle) CloseHandle(handle); }
};
struct Priority {
  DWORD index=0;
  HANDLE handle=AvSetMmThreadCharacteristicsW(L"Pro Audio",&index);
  ~Priority() { if(handle) AvRevertMmThreadCharacteristics(handle); }
};
double nowMs() {
  static const double rate=[] { LARGE_INTEGER f; QueryPerformanceFrequency(&f); return f.QuadPart/1000.; }();
  LARGE_INTEGER t; QueryPerformanceCounter(&t); return t.QuadPart/rate;
}

bool resolve(EDataFlow flow,const char* name, ComPtr<IMMDevice>& device) {
  wchar_t match[256]{};
  if (!*name || !MultiByteToWideChar(CP_ACP,0,name,-1,match,256)) return false;
  ComPtr<IMMDeviceEnumerator> e;
  OK_OR_STOP(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,IID_PPV_ARGS(&e)));
  ComPtr<IMMDeviceCollection> devices;
  OK_OR_STOP(e->EnumAudioEndpoints(flow,DEVICE_STATE_ACTIVE,&devices));
  UINT count=0;
  OK_OR_STOP(devices->GetCount(&count));
  for (UINT i=0;i<count;++i) {
    ComPtr<IMMDevice> current;
    ComPtr<IPropertyStore> props;
    OK_OR_STOP(devices->Item(i,&current));
    OK_OR_STOP(current->OpenPropertyStore(STGM_READ,&props));
    PROPVARIANT v{};
    OK_OR_STOP(props->GetValue(PKEY_Device_FriendlyName,&v));
    const bool found=v.vt==VT_LPWSTR && wcsstr(v.pwszVal,match);
    PropVariantClear(&v);
    if (!found) continue;
    if (device) return false;
    device=current;
  }
  return device!=nullptr;
}

bool idleMic(IMMDevice* mic) {
  ComPtr<IAudioSessionManager2> manager;
  ComPtr<IAudioSessionEnumerator> list;
  OK_OR_STOP(mic->Activate(__uuidof(IAudioSessionManager2),CLSCTX_ALL,nullptr,&manager));
  OK_OR_STOP(manager->GetSessionEnumerator(&list));
  int count=0;
  OK_OR_STOP(list->GetCount(&count));
  for(int i=0;i<count;++i) {
    ComPtr<IAudioSessionControl> session;
    AudioSessionState state{};
    OK_OR_STOP(list->GetSession(i,&session));
    OK_OR_STOP(session->GetState(&state));
    if (state==AudioSessionStateActive) return false;
  }
  return true;
}

struct Mark {
  double got, stamp, submit, clock;
  UINT64 position, played, prior;
  UINT32 frames, flags, padding, before, errors;
  HRESULT hr;
};

bool stream(SingAlongLab& lab, const char* micName, const char* outName, int duration,
            bool quietTone, std::vector<Mark>& rows, UINT64& freq) {
  constexpr UINT32 lead=80;
  constexpr int sampleBytes=sizeof(short)*2;
  const bool test=lab.synthetic;
  ComPtr<IMMDevice> mic,sink;
  if (!resolve(eCapture,micName,mic) || !resolve(eRender,outName,sink) || !idleMic(mic.Get())) return false;
  ComPtr<IAudioEndpointVolume> volume;
  OK_OR_STOP(sink->Activate(__uuidof(IAudioEndpointVolume),CLSCTX_ALL,nullptr,&volume));
  DWORD controls=0;
  OK_OR_STOP(volume->QueryHardwareSupport(&controls));
  if ((controls&3)!=3) return false;
  WAVEFORMATEXTENSIBLE pcm{};
  pcm.Format={WAVE_FORMAT_EXTENSIBLE,2,Hz,Hz*sampleBytes,sampleBytes,16,22};
  pcm.Samples.wValidBitsPerSample=16;
  pcm.SubFormat=KSDATAFORMAT_SUBTYPE_PCM;
  pcm.dwChannelMask=KSAUDIO_SPEAKER_STEREO;
  ComPtr<IAudioClient> a,b;
  OK_OR_STOP(mic->Activate(__uuidof(IAudioClient),CLSCTX_ALL,nullptr,&a));
  OK_OR_STOP(sink->Activate(__uuidof(IAudioClient),CLSCTX_ALL,nullptr,&b));
  if (!idleMic(mic.Get())) return false;
  OK_OR_STOP(a->Initialize(AUDCLNT_SHAREMODE_EXCLUSIVE,AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
                           30000,30000,&pcm.Format,nullptr));
  Event event;
  if (!event.handle) return false;
  OK_OR_STOP(a->SetEventHandle(event.handle));
  UINT32 cap=0,capacity=0;
  OK_OR_STOP(a->GetBufferSize(&cap));
  if (cap!=N) return false;
  ComPtr<IAudioCaptureClient> input;
  OK_OR_STOP(a->GetService(IID_PPV_ARGS(&input)));
  OK_OR_STOP(b->Initialize(AUDCLNT_SHAREMODE_EXCLUSIVE,0,100000,33333,&pcm.Format,nullptr));
  OK_OR_STOP(b->GetBufferSize(&capacity));
  if (capacity<N+lead) return false;
  ComPtr<IAudioRenderClient> output;
  ComPtr<IAudioClock> clock;
  OK_OR_STOP(b->GetService(IID_PPV_ARGS(&output)));
  OK_OR_STOP(b->GetService(IID_PPV_ARGS(&clock)));
  OK_OR_STOP(clock->GetFrequency(&freq));
  if (!freq) return false;
  if (test) std::printf("cap=%u block=%d render=%u freq=%llu prefill=%u\n",cap,N,capacity,freq,lead);
  UINT64 total=0;
  bool started=false,failed=false;
  std::array<UINT32,31> warmPadding{};
  std::size_t warm=0;
  int correction=0;
  double firstPacket=0;
  const double start=nowMs();
  auto fault=[&](const char* reason, DWORD value) {
    if (test) std::printf("abort=%s detail=%lu elapsed=%.3f first=%.3f started=%d\n",
        reason,value,nowMs()-start,firstPacket?firstPacket-start:0.,int(started));
    failed=true;
  };
  SingAlong::Stereo voice{}, headphones{};
  Priority priority;
  OK_OR_STOP(a->Start());
  while (nowMs()-start<duration && rows.size()<rows.capacity() && lab.mix.frames()+N<=lab.backing.frames()) {
    if (!test && rows.size()%12==0 && _kbhit()) {
      const int key=_getch();
      if (key==13 || key==27) break;
    }
    const DWORD wait=WaitForSingleObject(event.handle,firstPacket?110:750);
    if (wait!=WAIT_OBJECT_0) { fault("capture-wait",wait); break; }
    BYTE* src=nullptr;
    UINT32 frames=0;
    DWORD flags=0;
    UINT64 pos=0,stamp=0;
    const HRESULT hr=input->GetBuffer(&src,&frames,&flags,&pos,&stamp);
    if (hr==AUDCLNT_S_BUFFER_EMPTY) continue;
    OK_OR_STOP(hr);
    const double got=nowMs();
    if (!firstPacket) firstPacket=got;
    if (frames!=N) { input->ReleaseBuffer(frames); fault("capture-size",frames); break; }
    if (!test) {
      if (flags&AUDCLNT_BUFFERFLAGS_SILENT) voice.fill(0);
      else if (src) {
        auto* x=reinterpret_cast<const short*>(src);
        for (int k=0;k<2*N;++k) voice[k]=x[k]/32768.f;
      } else { input->ReleaseBuffer(frames); failed=true; break; }
    }
    OK_OR_STOP(input->ReleaseBuffer(frames));
    if (!started && got-firstPacket<165) continue;
    BYTE* dst=nullptr;
    // Prime and measure the device during the silent start-up window.
    // Correct once, before consuming any backing or publishing any audio.
    if (!started || warm<warmPadding.size()) {
      UINT32 queued=0;
      int write=N;
      if (!started) {
        write+=lead;
      } else {
        OK_OR_STOP(b->GetCurrentPadding(&queued));
        if (!queued || queued>384) { fault("warm-padding",queued); break; }
        warmPadding[warm++]=queued;
        if (warm==warmPadding.size()) {
          std::sort(warmPadding.begin(),warmPadding.end());
          constexpr int target=116;
          correction=std::clamp(target-static_cast<int>(warmPadding[warm/2]),-N/2,N/2);
          write+=correction;
        }
      }
      const auto count=static_cast<UINT32>(write);
      if (queued+count>capacity) { fault("warm-overflow",queued+count); break; }
      OK_OR_STOP(output->GetBuffer(count,&dst));
      OK_OR_STOP(output->ReleaseBuffer(count,AUDCLNT_BUFFERFLAGS_SILENT));
      total+=count;
      if (!started) { OK_OR_STOP(b->Start()); started=true; }
      continue;
    }
    // This exclusive capture driver stamps near packet completion.
    // Anchor the program block one packet earlier, never back-date the timing log.
    if (!lab.render(test ? nullptr : voice.data(),headphones.data(),
                    static_cast<UINT64>((got-1000.*N/Hz)*1e6))) { failed=true;break; }
    UINT32 before=0,after=0,errors=0;
    OK_OR_STOP(b->GetCurrentPadding(&before));
    if (before+frames>capacity || (!test && (!before || before>384 ||
        (flags&AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY)))) { failed=true;break; }
    OK_OR_STOP(output->GetBuffer(frames,&dst));
    auto* pcmOut=reinterpret_cast<short*>(dst);
    const auto offset=lab.mix.frames()-N;
    for (int k=0;k<2*N;++k) {
      const double age=static_cast<double>(offset+k/2);
      const double left=std::min((duration-(got-start))*48.-k/2,lab.backing.frames()-age);
      const float ramp=static_cast<float>(std::clamp(std::min(age,left)/1920.,0.,1.));
      const float factor=quietTone ? .0035f : 1.f;
      pcmOut[k]=static_cast<short>(std::lrint(32768.f*headphones[k]*ramp*factor));
      if (test && age>Hz/4) {
        const auto index=offset*2+k;
        const float expected=.15f*lab.speech.samples[index - k%2]+.10f*lab.backing.samples[index];
        if (std::abs(expected-headphones[k])>2e-6f ||
            std::abs(pcmOut[k]-32768.f*expected*ramp*factor)>.55f) ++errors;
      }
    }
    const bool silence=test && !quietTone;
    if (silence) std::memset(dst,0,frames*sampleBytes);
    OK_OR_STOP(output->ReleaseBuffer(frames,silence?AUDCLNT_BUFFERFLAGS_SILENT:0));
    const double submit=nowMs();
    OK_OR_STOP(b->GetCurrentPadding(&after));
    UINT64 played=0,qpc=0;
    const HRESULT result=clock->GetPosition(&played,&qpc);
    rows.push_back({got,stamp*.0001,submit,qpc*.0001,pos,played,total,frames,flags,after,before,errors,result});
    total+=frames;
  }
  OK_OR_STOP(a->Stop());
  if (started) OK_OR_STOP(b->Stop());
  if (test) std::printf("warm=%zu median=%u correction=%d\n",warm,warmPadding[warm/2],correction);
  return !failed && !rows.empty();
}


void showTiming(const std::vector<Mark>& rows,UINT64 freq) {
  if (rows.empty() || !freq) return;
  std::vector<double> times;
  for(const auto& r:rows) {
    if (r.got-rows.front().got<=350 || r.hr!=S_OK || r.clock==0) continue;
    times.push_back(r.prior*1000./Hz-r.played*1000./freq+r.clock-r.got);
  }
  if (times.empty()) return;
  std::sort(times.begin(),times.end());
  wchar_t line[192]{};
  swprintf_s(line,L"收到錄音至預估首幀播放位置    中位 %.2f ms    P99 %.2f ms\r\n",
             times[times.size()/2],times[(times.size()-1)*99/100]);
  message(line);
}
} // namespace

int singAlongWasapi(int argc,char** argv) {
  const std::string mode=argc>1 ? argv[1] : "";
  const bool quiet=mode=="--quiet-check";
  const bool test=argc==7 && (mode=="--check" || quiet);
  const bool listen=argc==5 && mode=="--listen";
  if (!test && !listen) {
    std::puts("--check|--quiet-check mic output song.wav speech.wav ms\n--listen mic output song.wav");
    return 2;
  }
  int duration=30000;
  if (test) {
    const char* end=argv[6]+std::strlen(argv[6]);
    auto parsed=std::from_chars(argv[6],end,duration);
    // The real OBS failover reader waits 10 s for a healthy writer.
    if (!*argv[5] || parsed.ec!=std::errc{} || parsed.ptr!=end || duration<1000 || duration>16000) return 2;
  } else {
    DWORD flags=0;
    if (!GetConsoleMode(GetStdHandle(STD_INPUT_HANDLE),&flags) ||
        !GetConsoleMode(GetStdHandle(STD_OUTPUT_HANDLE),&flags)) return 2;
    message(L"聲嶼 E 版試聽    麥克風原音 15% ＋ 伴奏 10%\r\n"
            L"獨佔麥克風與耳機，遊戲和其他程式會暫時沒聲音。\r\n"
            L"請先停止 OBS 收音，戴好耳機並調低音量。\r\n"
            L"最長 30 秒，不錄音、不傳到 OBS。\r\n\r\n"
            L"按 Enter 開始，試聽中按 Enter 或 Esc 停止。其他鍵取消。\r\n");
    if (_getch()!=13) return 0;
  }
  if (FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED))) return 3;
  struct Cleanup { ~Cleanup(){ CoUninitialize(); } } cleanup;
  auto lab=std::make_unique<es::lab::SingAlongLab>();
  std::string error;
  if (!lab->prepare(argv[4],test ? argv[5] : "",test ? "es-sing-lab-e" : "",false,error)) {
    std::fprintf(stderr,"%s\n",error.c_str()); return 3;
  }
  std::vector<Mark> rows;
  rows.reserve(13000);
  UINT64 freq=0;
  lab->start();
  bool ok=stream(*lab,argv[2],argv[3],duration,quiet,rows,freq);
  lab->finish();
  if (test) {
    if (!lab->report()) ok=false;
    for (const auto& r:rows) {
      std::printf("T %.6f %.6f %.6f %.6f %llu %llu %llu %u %u %u %u %u %ld\n",
        r.got,r.stamp,r.submit,r.clock,r.position,r.played,r.prior,r.frames,
        r.flags,r.padding,r.before,r.errors,r.hr);
      if (r.errors || r.hr!=S_OK || !r.clock || !r.before ||
          (r.flags&AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY)) ok=false;
    }
  } else {
    message(ok ? L"試聽已結束，已釋放麥克風與耳機。\r\n" :
                 L"試聽已停止。請確認裝置、獨佔權限及收音播放是否穩定。\r\n");
    showTiming(rows,freq);
    message(L"按任意鍵關閉。\r\n");
    _getch();
  }
  return ok ? 0 : 4;
}

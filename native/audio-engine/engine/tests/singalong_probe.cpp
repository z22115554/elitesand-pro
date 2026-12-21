// SPDX-License-Identifier: MPL-2.0
#include "singalong_lab.h"
#include <filesystem>
#include <fstream>
#include <memory>
#include <sstream>

#ifdef _WIN32
int singAlongWasapi(int argc, char** argv);
#endif

int main(int argc, char** argv) {
  // Re-run the measured arrival times against an isolated OBS receiver.
  // Only synthetic files, no device access. Parse the trace before playback.
  if (argc == 5 && std::string(argv[1])=="--replay") {
    using namespace es::lab;
    std::ifstream trace(argv[4]);
    std::string line,error;
    std::vector<double> times;
    while (std::getline(trace,line)) {
      if (line.rfind("T ",0)!=0) continue;
      double ms;
      if (!(std::istringstream(line.substr(2))>>ms) || !std::isfinite(ms) ||
          times.size()>=60*Hz/N || (!times.empty() && (ms<times.back() || ms-times.front()>60000))) return 2;
      times.push_back(ms);
    }
    auto lab=std::make_unique<SingAlongLab>();
    if (times.empty() || !*argv[3] || !lab->prepare(argv[2],argv[3],"es-sing-lab-e",false,error) ||
        times.size()*N>lab->backing.frames()) {
      std::fprintf(stderr,"Invalid replay data %s\n",error.c_str());
      return 3;
    }
    SingAlong::Stereo out{};
    [[maybe_unused]] es::lab::AudioScheduling scheduling;
    lab->start();
    const auto start=std::chrono::steady_clock::now();
    for (double t:times) {
      std::this_thread::sleep_until(start+std::chrono::microseconds(std::llround((t-times.front())*1000.)));
      if (!lab->render(nullptr,out.data(),es::bridge::monotonicNs()-1000000000ULL*N/Hz)) return 4;
    }
    lab->finish();
    return lab->report()?0:5;
  }
  if (argc == 5 && std::string(argv[1])=="--offline") {
    const std::string prefix(argv[4]);
    for (const auto suffix:{"-ear.wav","-program.wav"}) {
      if (std::filesystem::exists(prefix+suffix)) { std::puts("Output exists"); return 2; }
    }
    using namespace es::lab;
    std::string error;
    auto lab = std::make_unique<SingAlongLab>();
    if (!lab->prepare(argv[2],argv[3],"es-sing-offline",true,error)) {
      std::fprintf(stderr,"%s\n",error.c_str()); return 3;
    }
    SingAlong::Stereo out{};
    for (std::size_t i=0;i+N<=lab->backing.frames();i+=N) {
      if (!lab->render(nullptr,out.data(),i*1000000000ULL/Hz) || !lab->deliver()) return 4;
    }
    lab->finish();
    if (!lab->report() || !lab->save(prefix,error)) {
      std::fprintf(stderr,"%s\n",error.c_str()); return 5;
    }
    return 0;
  }
#ifdef _WIN32
  return singAlongWasapi(argc,argv);
#else
  std::fprintf(stderr,"Device trials require Windows. Offline: --offline backing.wav speech.wav outputPrefix\n");
  return 2;
#endif
}

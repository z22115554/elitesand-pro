// Local Windows preview utility. No VTS API calls, model edits or display mode changes.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <cstdio>
#include <cwchar>
#include <string>
#include <filesystem>
#include <cstdint>
#include <algorithm>

namespace {
constexpr unsigned magic=0x31575345;
struct Target {
 HWND h{};
 DWORD pid{};
 FILETIME created{};
};
struct Snapshot {
 unsigned version{magic};
 Target target{};
 WINDOWPLACEMENT placement{sizeof(WINDOWPLACEMENT)};
 RECT outer{};
 int width{},height{};
};
struct Scan {
 Target target{};
 unsigned matches{};
};
bool identity(HWND h,Target& t){
 wchar_t cls[128]{},path[32768]{};
 if(!GetClassNameW(h,cls,128) || _wcsicmp(cls,L"UnityWndClass"))return false;
 DWORD id{};
 GetWindowThreadProcessId(h,&id);
 HANDLE proc=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,id);
 if(!proc)return false;
 DWORD n=32768;
 FILETIME created{},exited{},kernel{},user{};
 const bool ok=QueryFullProcessImageNameW(proc,0,path,&n)&&GetProcessTimes(proc,&created,&exited,&kernel,&user);
 CloseHandle(proc);
 const auto* base=wcsrchr(path,L'\\');
 if(!ok || !base || _wcsicmp(base+1,L"VTube Studio.exe"))return false;
 t={h,id,created};return true;
}
BOOL CALLBACK candidate(HWND h,LPARAM param){
 if(!IsWindowVisible(h) || GetWindow(h,GW_OWNER))return TRUE;
 auto* scan=reinterpret_cast<Scan*>(param);
 Target next{};
 if(identity(h,next)){scan->target=next;scan->matches++;}
 return TRUE;
}
bool valid(const Target &t){
 if(t.pid==GetCurrentProcessId()){
   DWORD owner{};GetWindowThreadProcessId(t.h,&owner);
   return t.pid==owner;
 }
 Target current{};
 return identity(t.h,current)&&t.pid==current.pid&&CompareFileTime(&current.created,&t.created)==0;
}
bool read(const Target &t,Snapshot& s){
 RECT r{};
 s=Snapshot{};s.target=t;
 if(!valid(t)||!GetWindowRect(t.h,&s.outer)||!GetClientRect(t.h,&r)||!GetWindowPlacement(t.h,&s.placement))return false;
 s.width=r.right-r.left;s.height=r.bottom-r.top;
 return true;
}
void describe(const char* what,const Snapshot& s){
 printf("%s  client=%dx%d  outer=(%ld,%ld)-(%ld,%ld)  show=%u\n",what,s.width,s.height,
  s.outer.left,s.outer.top,s.outer.right,s.outer.bottom,s.placement.showCmd);
 printf("Restore-max=%s\n",(s.placement.flags&WPF_RESTORETOMAXIMIZED)?"yes":"no");fflush(stdout);
}
bool same(const Snapshot& a,const Snapshot& b){
 return a.width==b.width && a.height==b.height && EqualRect(&a.outer,&b.outer) &&
   a.placement.showCmd==b.placement.showCmd && EqualRect(&a.placement.rcNormalPosition,&b.placement.rcNormalPosition);
}
bool recover(const Snapshot& s){
 if(!valid(s.target))return false;
 Snapshot current{};
 if(read(s.target,current)&&same(s,current))return true;
 // A normal Unity window can be resized in-place, without an activation
 // or an OS work-area correction of a window larger than the monitor.
 if(s.placement.showCmd==SW_SHOWNORMAL && current.placement.showCmd==SW_SHOWNORMAL && valid(s.target)){
   const RECT& box=s.outer;
   if(SetWindowPos(s.target.h,nullptr,box.left,box.top,box.right-box.left,box.bottom-box.top,
      SWP_NOACTIVATE|SWP_NOZORDER|SWP_NOOWNERZORDER|SWP_NOSENDCHANGING)){
     Sleep(480);
     if(IsWindowVisible(s.target.h)&&read(s.target,current)&&same(s,current))return true;
   }
 }
 for(int i=0;i<3;i++){
   if(!valid(s.target))return false;
   auto wp=s.placement;
   // Unity can transiently retain a maximized style on a normal, resized
   // client area. Re-enter the original maximized state from its saved
   // normal bounds when the first placement did not match.
   if(i>0 && (wp.showCmd==SW_SHOWMAXIMIZED ||
     (wp.showCmd==SW_SHOWMINIMIZED && (wp.flags&WPF_RESTORETOMAXIMIZED)))){
     auto normal=wp;
     normal.showCmd=SW_SHOWNOACTIVATE;
     normal.flags=0;
     if(!SetWindowPlacement(s.target.h,&normal))break;
     Sleep(300);
     if(!valid(s.target))return false;
   }
   if(wp.showCmd==SW_SHOWMINIMIZED){
     // Restore Unity's drawing surface before Windows hides the client area.
     auto visible=wp;
     visible.showCmd=(wp.flags&WPF_RESTORETOMAXIMIZED)?SW_SHOWMAXIMIZED:SW_SHOWNOACTIVATE;
     visible.flags=0;
     SetWindowPlacement(s.target.h,&visible);
     Sleep(400);
   }
   if(!SetWindowPlacement(s.target.h,&wp))break;
   Sleep(250);
   if(read(s.target,current)&&same(s,current))return true;
   if(s.placement.showCmd==SW_SHOWNORMAL && valid(s.target)){
     const RECT& box=s.outer;
     SetWindowPos(s.target.h,nullptr,box.left,box.top,box.right-box.left,box.bottom-box.top,
       SWP_NOACTIVATE|SWP_NOZORDER|SWP_NOOWNERZORDER);
     Sleep(150);
     if(read(s.target,current)&&same(s,current))return true;
   }
 }
 describe("Restore check",current);
 return false;
}
bool resize(const Target& target,int width,int height){
 const auto h=target.h;
 Snapshot cur{};
 if(!read(target,cur))return false;
 const bool hidden=IsIconic(h)!=FALSE;
 MONITORINFO mi={sizeof(mi)};
 if(!GetMonitorInfoW(MonitorFromWindow(h,MONITOR_DEFAULTTONEAREST),&mi))return false;
 if(IsZoomed(h)||hidden){
   auto normal=cur.placement;
   normal.showCmd=SW_SHOWNOACTIVATE;
   normal.flags=0;
   if(!SetWindowPlacement(h,&normal))return false;
   if(hidden&&!(GetWindowLongPtrW(h,GWL_EXSTYLE)&WS_EX_TOPMOST))SetWindowPos(h,HWND_BOTTOM,0,0,0,0,SWP_NOACTIVATE|SWP_NOMOVE|SWP_NOSIZE);
   Sleep(200);
 }
 for(int tries=0;tries<2;tries++){
   if(!read(target,cur)||IsZoomed(h))return false;
   const int dx=cur.outer.right-cur.outer.left-cur.width;
   const int dy=cur.outer.bottom-cur.outer.top-cur.height;
   if(dx<0||dx>256||dy<0||dy>256)return false;
   const int x=mi.rcWork.left+std::max(0L,(mi.rcWork.right-mi.rcWork.left-width-dx)/2);
   if(!SetWindowPos(h,nullptr,x,mi.rcWork.top,width+dx,height+dy,SWP_NOZORDER|SWP_NOACTIVATE|SWP_NOOWNERZORDER|SWP_NOSENDCHANGING))break;
   Sleep(300);
   if(read(target,cur)&&cur.width==width&&cur.height==height){describe("Applied",cur);return true;}
 }
 describe("Size refused",cur);return false;
}
std::filesystem::path saved(){
 wchar_t location[32768]{};
 const auto count=GetEnvironmentVariableW(L"ELITESAND_STAGE_PLACEMENT_DIR",location,32768);
 if(count>0&&count<32768)return std::filesystem::path(location)/L"vts-window-placement.bin";
 GetModuleFileNameW(nullptr,location,32768);
 return std::filesystem::path(location).parent_path()/L"vts-window-placement.bin";
}
bool load(Snapshot& s){
 FILE* f=nullptr;
 if(_wfopen_s(&f,saved().c_str(),L"rb"))return false;
 const bool ok=fread(&s,sizeof s,1,f)==1&&s.version==magic&&s.placement.length==sizeof(WINDOWPLACEMENT);
 fclose(f);return ok&&s.target.pid!=GetCurrentProcessId()&&valid(s.target);
}
bool remember(const Snapshot& s){
 const auto p=saved();const auto temp=p.wstring()+L".new";
 FILE* f=nullptr;
 if(_wfopen_s(&f,temp.c_str(),L"wb"))return false;
 const bool ok=fwrite(&s,sizeof s,1,f)==1;
 if(fclose(f)||!ok)return false;
 return MoveFileExW(temp.c_str(),p.c_str(),MOVEFILE_REPLACE_EXISTING|MOVEFILE_WRITE_THROUGH)!=0;
}
int failure(const char* msg){fprintf(stderr,"%s\n",msg);return 1;}
int run(int argc,wchar_t** argv){
 SetConsoleOutputCP(CP_UTF8);
 SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
 const std::wstring cmd=argc==2?argv[1]:L"--info";
 const bool test=cmd==L"--self-test",probe=cmd==L"--probe";
 constexpr int presets[]={1440,2160,2560,2816,3072,3328,3584,3840,4096,4608,5120,5632,5760,6144,7168,7680,8192,9216};
 // Whole-pixel portrait sizes. Fit mode adjusts clear side margins only.
 int portraitWidth=0,chosen=0;
 for(int edge:{7680,8192,9216})for(int width=edge/4;width<=edge/2 && width*edge<=33554432;width+=64)
   if(cmd==L"--portrait-"+std::to_wstring(width)+L"x"+std::to_wstring(edge)){portraitWidth=width;chosen=edge;}
 for(int edge:presets)if(edge<=8192&&cmd==std::wstring(L"--")+std::to_wstring(edge))chosen=edge;
 // A subject placed at one side of a landscape canvas needs the original
 // aspect ratio. Derive the width from the first saved window, never from
 // arbitrary command line dimensions or a previous rounded preset.
 bool preserveAspect=false;
 for(int edge:{1440,2160,2560})if(cmd==L"--aspect-"+std::to_wstring(edge)){
   chosen=edge;preserveAspect=true;
 }
 if(cmd==L"--has-backup"){
   Snapshot s{};
   return load(s)?0:3;
 }
 if(cmd==L"--keep-minimized"){
   Snapshot s{};
   if(!load(s))return failure("No matching VTS placement.");
   if(s.placement.showCmd==SW_SHOWMINIMIZED){
     ShowWindowAsync(s.target.h,SW_SHOWMINNOACTIVE);
     Sleep(450);
     if(!IsIconic(s.target.h))return failure("Could not re-minimize VTS.");
   }
   return 0;
 }
 if(cmd==L"--restore"){
   Snapshot s{};
   if(!load(s))return failure("沒有這次 VTS 視窗的還原記錄。");
   describe("Requested",s);
   if(!recover(s))return failure("無法確認已還原。請保持 VTS 開啟，再按「還原視窗」。");
   DeleteFileW(saved().c_str());describe("Restored",s);return 0;
 }
 Scan scan{};
 if(test){
   auto h=CreateWindowExW(0,L"STATIC",L"Stage hidden size test",WS_OVERLAPPEDWINDOW,50,50,806,624,nullptr,nullptr,GetModuleHandleW(nullptr),nullptr);
   if(!h)return failure("Test window unavailable.");
   scan.target={h,GetCurrentProcessId(),{}};scan.matches=1;
 }else EnumWindows(candidate,reinterpret_cast<LPARAM>(&scan));
 if(scan.matches!=1)return failure("請只開一個 VTube Studio 視窗，使用一般視窗模式。");
 Snapshot original{};
 const auto t=scan.target;
 if(cmd==L"--identity"){
   printf("%lu-%08lx%08lx-%p\n",t.pid,t.created.dwHighDateTime,t.created.dwLowDateTime,t.h);
   return 0;
 }
 if(!read(t,original))return failure("無法讀取視窗，沒有變更。");
 printf("Desktop=%dx%d PID=%lu\n",GetSystemMetrics(SM_CXSCREEN),GetSystemMetrics(SM_CYSCREEN),t.pid);
 describe("Before",original);
 if(!test&&!probe&&!chosen)return 0;
 if(!(GetWindowLongPtrW(t.h,GWL_STYLE)&WS_THICKFRAME))
   return failure("請先讓 VTS 回到可調大小的視窗模式。");
 Snapshot previous{};
 bool have=!test&&load(previous);
 if(have&&previous.target.h!=t.h)return failure("另一個視窗已有還原記錄。");
 if(preserveAspect){
   const auto& ref=have?previous:original;
   if(ref.height<1 || ref.width<=ref.height || ref.width>8192) return failure("Invalid landscape source.");
   portraitWidth=2*((ref.width*chosen+ref.height)/(2*ref.height));
   if(portraitWidth<chosen || portraitWidth>8192 || portraitWidth*chosen>16777216)
     return failure("Unsupported landscape size.");
 }
 if(!test&&!have&&!remember(original))return failure("無法記錄原始位置，沒有變更。");
 bool success=true;
 for(int edge:presets){
   if(edge==9216 && !portraitWidth)continue;
   if(probe && edge>2160)continue;
   const int width=portraitWidth?portraitWidth:(edge>2160?edge/2:edge);
   if(chosen&&edge!=chosen)continue;
   if(!resize(t,width,edge)){success=false;break;}
   Sleep(test?10:probe?1650:450);
   Snapshot actual{};
   if(!read(t,actual)||actual.width!=width||actual.height!=edge){success=false;break;}
   describe("Verified",actual);
 }
 if(!success||probe||test){
   if(!recover(original))return failure("無法確認已還原，請按「還原視窗」。");
   if(!test&&!have)DeleteFileW(saved().c_str());
   describe("Restored",original);
   if(test)DestroyWindow(t.h);
   if(!success)return failure("VTS 未接受此尺寸，已恢復原視窗。");
 }else puts("已套用。關閉舞台時會還原視窗。");
 return 0;
}
}
int wmain(int argc,wchar_t** argv){
 auto lock=CreateMutexW(nullptr,FALSE,L"Local\\ElitesandStageWindowPreviewV1");
 if(!lock||GetLastError()==ERROR_ALREADY_EXISTS)return failure("Another window test is running.");
 const int rc=run(argc,argv);
 CloseHandle(lock);return rc;
}

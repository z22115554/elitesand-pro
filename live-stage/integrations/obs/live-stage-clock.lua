-- Local, optional timing reference for the Live Stage Spout sender.
-- No video, audio, scene settings or network traffic. Windows OBS (LuaJIT).
local ok, ffi = pcall(require, "ffi")
local event, win
function script_description()
  return "聲嶼 Live Stage · 60 FPS 同步。只傳送本機繪圖時機，不變更來源或場景。"
end
function script_load(settings)
  if not ok or ffi.os ~= "Windows" then
    print("Live Stage clock requires Windows OBS with LuaJIT")
    return
  end
  ffi.cdef[[
    void* __stdcall CreateEventA(void*, int, int, const char*);
    int __stdcall SetEvent(void*);
    int __stdcall CloseHandle(void*);
  ]]
  win = ffi.load("kernel32")
  event = win.CreateEventA(nil, 0, 0, "Local\\Elitesand.LiveStage.PGM.Tick.v1")
  if event == nil then print("Live Stage clock unavailable") return end
  print("Live Stage clock ready")
end
function script_tick(seconds)
  if event ~= nil and seconds > 0.016 and seconds < 0.0174 then
    win.SetEvent(event)
  end
end
function script_unload()
  if event ~= nil then win.CloseHandle(event) event = nil end
end

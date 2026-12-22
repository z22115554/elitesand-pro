@echo off
setlocal
cd /d "%~dp0"
if not defined VSINSTALLDIR (
  for /f "usebackq tokens=*" %%i in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VSROOT=%%i"
)
if not defined VSINSTALLDIR call "%VSROOT%\Common7\Tools\VsDevCmd.bat" -arch=x64 -host_arch=x64
if errorlevel 1 exit /b 1
cd /d "%~dp0"
if not exist build mkdir build
cl.exe /nologo /W4 /EHsc /O2 /utf-8 /MT /std:c++17 /DUNICODE /D_UNICODE window-preview.cpp /Fe:window-preview.exe /Fo:build\window-preview.obj /link user32.lib

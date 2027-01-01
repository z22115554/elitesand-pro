@echo off
setlocal
cd /d "%~dp0"
if "%~1"=="" (echo Usage: build-native.cmd dependency-root [electron-headers-root] & exit /b 1)
set "SDK=%~f1\spout-sdk\SPOUTSDK"
set "HEADERS=%~f2"
if "%~2"=="" for /f "delims=" %%V in ('node -p "require('electron/package.json').version"') do set "HEADERS=%~f1\electron-headers\%%V"
set "SPOUT_LIB=%~f1\spout-output-build\spout-sdk\lib"
if not exist "%SPOUT_LIB%\SpoutDX_static.lib" (echo Run tools\build-spout-native.ps1 first. & exit /b 1)
if not exist "%HEADERS%\include\node\node_api.h" (echo Missing Electron headers. & exit /b 1)
set "HOOK=..\..\..\node_modules\node-gyp\src\win_delay_load_hook.cc"
if not defined VSINSTALLDIR (
  for /f "usebackq tokens=*" %%i in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VSROOT=%%i"
)
if not defined VSINSTALLDIR call "%VSROOT%\Common7\Tools\VsDevCmd.bat" -arch=x64 -host_arch=x64
if errorlevel 1 exit /b 1
cd /d "%~dp0"
if not exist build mkdir build
set "STAGE_GPU_ID="
for /f "delims=" %%I in ('node gpu-source-id.cjs') do set "STAGE_GPU_ID=%%I"
if not defined STAGE_GPU_ID (echo Unable to identify Live Stage GPU sources. & exit /b 1)
call :compile receiver receiver
if errorlevel 1 exit /b 1
call :compile gpu stage_gpu
if errorlevel 1 exit /b 1
call build-window.cmd
exit /b %ERRORLEVEL%
:compile
cl.exe /nologo /MD /O2 /utf-8 /EHsc /std:c++17 /DNDEBUG /DBUILDING_NODE_EXTENSION /DNODE_GYP_MODULE_NAME=%2 /DHOST_BINARY=\"node.exe\" /DSTAGE_GPU_ID=\"%STAGE_GPU_ID%\" /I"%HEADERS%\include\node" /I"%SDK%\SpoutDirectX\SpoutDX" /I"%SDK%\SpoutGL" %1.cpp "%HOOK%" /Fo:build\ /link /DLL /OUT:build\%2.node /DELAYLOAD:node.exe delayimp.lib "%HEADERS%\x64\node.lib" /LIBPATH:"%SPOUT_LIB%" SpoutDX_static.lib Spout_static.lib d3d11.lib dxgi.lib d3dcompiler.lib opengl32.lib user32.lib gdi32.lib comdlg32.lib comctl32.lib advapi32.lib shell32.lib ole32.lib oleaut32.lib uuid.lib d3d9.lib version.lib winmm.lib
exit /b %ERRORLEVEL%

@echo off
rem SPDX-License-Identifier: MPL-2.0
rem Runs uninstall-plugin.ps1 with the execution policy relaxed for this run only (no system change).
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall-plugin.ps1" %*
set RC=%ERRORLEVEL%
echo.
rem -Yes (unattended): do not wait for a key press
echo %* | findstr /i /c:"-Yes" >nul || pause
exit /b %RC%

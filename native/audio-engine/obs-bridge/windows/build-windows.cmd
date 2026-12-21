@echo off
rem SPDX-License-Identifier: MPL-2.0
rem Runs build-windows.ps1 with the execution policy relaxed for this run only (no system change).
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-windows.ps1" %*
echo.
pause

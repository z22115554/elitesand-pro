@echo off
rem SPDX-License-Identifier: MPL-2.0
rem Runs install-plugin.ps1 with the execution policy relaxed for this run only (no system change).
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-plugin.ps1" %*
echo.
pause

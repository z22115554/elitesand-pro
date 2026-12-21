@echo off
rem SPDX-License-Identifier: MPL-2.0
rem Real-machine test console: starts the vocal engine (output to OBS) and lets you arm/mute/kill it.
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install the LTS version from https://nodejs.org/ and run this again.
  pause
  exit /b 1
)
node "%~dp0bridge-test-console.js" --engine "%~dp0engine\elitesand-vocal-engine.exe" %*
pause

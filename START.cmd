@echo off
chcp 65001 >nul
title LK - start LKOUT and LKIN
rem Double click: first run installs and builds, then starts both servers and opens the browser.
rem All messages in Russian are printed by local\lk.ps1. This file is ASCII only on purpose.
if not exist "%~dp0local\lk.ps1" (
  echo The ZIP is not extracted. Right click the ZIP, Extract All, then run START.cmd from the extracted folder.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0local\lk.ps1" open all
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)
timeout /t 15

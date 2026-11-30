@echo off
chcp 65001 >nul
title LK - stop
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0local\lk.ps1" stop
if errorlevel 1 pause
timeout /t 5

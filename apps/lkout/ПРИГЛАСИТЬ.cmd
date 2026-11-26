@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Личная ссылка для проектировщика. Сервер кабинета (ЗАПУСК.cmd) должен быть запущен.
echo.
set /p EMAIL=Почта проектировщика: 
set /p NAME=Имя и фамилия: 
set /p ORG=Организация (бюро): 
set /p CITY=Город: 
call npm run invite --silent -- --email "%EMAIL%" --name "%NAME%" --org "%ORG%" --city "%CITY%"
echo Отправьте ссылку проектировщику. Код подтверждения почты придёт в data\почта.txt
pause

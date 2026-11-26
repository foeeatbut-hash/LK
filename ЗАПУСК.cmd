@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Не найден Node.js. Установите Node.js 22 LTS: https://nodejs.org и запустите этот файл снова.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Первый запуск: устанавливаю зависимости, 1-2 минуты...
  call npm ci
  if errorlevel 1 ( echo Установка не удалась. & pause & exit /b 1 )
)
echo Собираю интерфейс...
call npm run build
if errorlevel 1 ( echo Сборка не удалась. & pause & exit /b 1 )
echo.
echo Кабинет: http://localhost:3000  — данные хранятся в папке data.
echo Пароль первого входа — в файле data\первый-вход.txt. Остановить — закрыть это окно.
start "" http://localhost:3000
call npm start
pause

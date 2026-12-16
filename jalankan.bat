@echo off
title CetakKilat
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang. Unduh dari https://nodejs.org lalu jalankan file ini lagi.
  pause
  exit /b
)
echo Membuka CetakKilat di http://localhost:3000 ...
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
node server.js
pause

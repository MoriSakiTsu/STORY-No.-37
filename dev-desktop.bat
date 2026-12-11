@echo off
rem STORY No.37 - build and start the desktop app (development)
cd /d "%~dp0"
echo Building and starting STORY No.37 desktop...
call npm run electron:dev
pause

@echo off
rem Schnellstart: startet Uebersetzung und Untertitel.
rem Mit -Stop werden die Server wieder beendet.
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
echo.
pause
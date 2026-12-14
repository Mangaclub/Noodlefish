@echo off
rem Signiert die Erweiterung bei addons.mozilla.org (AMO).
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0sign-extension.ps1" %*
echo.
pause

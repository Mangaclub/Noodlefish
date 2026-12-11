@echo off
rem Ein-Klick-Installer: Umgebungen, Abhaengigkeiten und Modelle.
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-models.ps1" %*
echo.
pause
@echo off
rem Analyse + Auswahlmenue: prueft Hardware/PyTorch/Modelle und speichert die Wahl.
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
echo.
pause
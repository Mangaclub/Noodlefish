@echo off
rem Startet Noodlefish Studio (baut die App beim ersten Mal).
setlocal
cd /d "%~dp0"
set "EXE=studio\target\release\noodlefish-studio.exe"
if not exist "%EXE%" (
  echo Baue Noodlefish Studio - das dauert beim ersten Mal ein paar Minuten ...
  cargo build --release --manifest-path studio\Cargo.toml
  if errorlevel 1 (
    echo.
    echo Build fehlgeschlagen. Ist Rust installiert? https://rustup.rs
    pause
    exit /b 1
  )
)
start "" "%EXE%"

# Ein-Klick-Installer: Python-Umgebungen, Abhaengigkeiten und Modelle.
#
#   Doppelklick: install-models.cmd
#   oder:        powershell -ExecutionPolicy Bypass -File install-models.ps1
#
# Optionen:
#   -ModelsDir <Pfad>   Ziel fuer die Modelle (Standard: %USERPROFILE%\models)
#   -Cpu                PyTorch ohne CUDA installieren (kein NVIDIA-GPU gefunden/gewuenscht)
#   -Rocm               AMD ROCm erzwingen (PyTorch-ROCm-Wheels, nur Linux/WSL2)
#   -RocmVersion        ROCm-Index, Standard rocm7.0 (nur mit -Rocm)
#   -AmdIndex <URL>     AMD-Nightly-Index mit Windows-Wheels, z. B.
#                       https://rocm.nightlies.amd.com/v2/gfx110X-dgpu/
#   -TorchIndex <URL>   beliebiger eigener PyTorch-Index (gewinnt gegen alles andere)
#   -SkipDeps           Nur Modelle laden, keine Pakete installieren
#   -SkipNllb           Uebersetzungsmodell (NLLB-200-3.3B) nicht laden
#   -SkipQwen           Qwen3-ASR nicht laden
#   -SkipWhisper        faster-whisper nicht laden
#   -WithWhisper        faster-whisper zusaetzlich laden (Standard: nur NLLB + Qwen3-ASR)
#   -QwenModel          Alternatives Qwen-Repo (z. B. Qwen/Qwen3-ASR-0.6B)
#   -WhisperModel       faster-whisper-Modell (Standard: large-v3-turbo)
param(
  [string]$ModelsDir = "",
  [switch]$Cpu,
  [switch]$Rocm,
  [string]$RocmVersion = "rocm7.0",
  [string]$AmdIndex = "",
  [string]$TorchIndex = "",
  [switch]$SkipDeps,
  [switch]$SkipNllb,
  [switch]$SkipQwen,
  [switch]$SkipWhisper,
  [switch]$WithWhisper,
  [string]$QwenModel = "Qwen/Qwen3-ASR-1.7B",
  [string]$WhisperModel = "large-v3-turbo"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$server = Join-Path $root "server"
if (-not $ModelsDir) { $ModelsDir = Join-Path $env:USERPROFILE "models" }

function Write-Step([string]$text) {
  Write-Host ""
  Write-Host "== $text" -ForegroundColor Cyan
}

function Write-Ok([string]$text) { Write-Host "   $text" -ForegroundColor Green }
function Write-Warn([string]$text) { Write-Host "   $text" -ForegroundColor Yellow }
function Write-Err([string]$text) { Write-Host "   $text" -ForegroundColor Red }

function Get-PythonLauncher {
  foreach ($candidate in @(@("py", "-3"), @("python", ""))) {
    $exe = $candidate[0]
    $arg = $candidate[1]
    try {
      $args = @()
      if ($arg) { $args += $arg }
      $args += @("-c", "import sys; print(sys.version_info[0])")
      $version = (& $exe @args 2>$null | Select-Object -First 1)
      if ($version -eq "3") { return $candidate }
    } catch { }
  }
  return $null
}

function Invoke-Pip([string]$python, [string[]]$arguments) {
  & $python -m pip @arguments
  if ($LASTEXITCODE -ne 0) { throw "pip $($arguments -join ' ') fehlgeschlagen (Code $LASTEXITCODE)" }
}

function Ensure-Venv([string]$path, $launcher) {
  $python = Join-Path $path "Scripts\python.exe"
  if (Test-Path $python) {
    Write-Ok "vorhanden: $path"
    return $python
  }
  Write-Warn "lege an: $path"
  $args = @()
  if ($launcher[1]) { $args += $launcher[1] }
  $args += @("-m", "venv", $path)
  & $launcher[0] @args
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $python)) { throw "venv konnte nicht erstellt werden: $path" }
  return $python
}

# --- Voraussetzungen ---------------------------------------------------------

Write-Host "YouTube Live-Chat Uebersetzer - Modell-Installer" -ForegroundColor White
Write-Host "Zielordner Modelle: $ModelsDir"

$launcher = Get-PythonLauncher
if (-not $launcher) {
  Write-Err "Kein Python 3 gefunden. Bitte Python 3.11-3.12 von python.org installieren (Haken bei 'Add python.exe to PATH')."
  exit 1
}
Write-Ok "Python-Launcher: $($launcher -join ' ')"

$hasGpu = $false
try {
  $smi = & nvidia-smi --query-gpu=name --format=csv,noheader 2>$null
  if ($LASTEXITCODE -eq 0 -and $smi) { $hasGpu = $true; Write-Ok "NVIDIA-GPU: $($smi | Select-Object -First 1)" }
} catch { }

# --- GPU-Erkennung: CUDA, ROCm oder CPU --------------------------------------

$isWindowsOs = ($env:OS -eq "Windows_NT") -or ([System.Environment]::OSVersion.Platform -eq "Win32NT")

$gpuNames = @()
try {
  $gpuNames = @(Get-CimInstance Win32_VideoController -ErrorAction Stop | Select-Object -ExpandProperty Name)
} catch {
  if (-not $isWindowsOs) {
    try { $gpuNames = @(& lspci 2>$null | Select-String -Pattern "VGA|3D" | ForEach-Object { $_.Line }) } catch { }
  }
}
$hasAmd = @($gpuNames | Where-Object { $_ -match "AMD|Radeon|ATI" }).Count -gt 0
$hasIntel = @($gpuNames | Where-Object { $_ -match "Intel" }).Count -gt 0
if ($hasAmd) {
  Write-Ok ("AMD-GPU: " + (@($gpuNames | Where-Object { $_ -match "AMD|Radeon|ATI" })[0]))
}
if (-not $hasGpu -and -not $hasAmd -and -not $hasIntel) {
  Write-Warn "Keine GPU erkannt - Installation laeuft auf CPU (langsam, aber funktioniert)."
}

# PyTorch-ROCm-Wheels gibt es nur fuer Linux/WSL2; -AmdIndex erlaubt AMDs Windows-Nightlies.
$rocmOnDisk = (Test-Path "/opt/rocm") -or [bool](Get-Command rocm-smi -ErrorAction SilentlyContinue)
$rocmUsable = $rocmOnDisk -and -not $isWindowsOs

$torchLabel = ""
if ($TorchIndex) {
  $torchLabel = "eigener Index ($TorchIndex)"
} elseif ($Cpu) {
  $TorchIndex = "https://download.pytorch.org/whl/cpu"; $torchLabel = "CPU"
} elseif ($Rocm -or $rocmUsable) {
  if ($isWindowsOs) {
    Write-Warn "PyTorch-ROCm-Wheels gibt es nur fuer Linux/WSL2 - unter Windows bitte -AmdIndex nutzen oder CPU."
    $TorchIndex = "https://download.pytorch.org/whl/cpu"; $torchLabel = "CPU (ROCm unter Windows nicht verfuegbar)"
  } else {
    $TorchIndex = "https://download.pytorch.org/whl/$RocmVersion"; $torchLabel = "ROCm ($RocmVersion)"
  }
} elseif ($AmdIndex) {
  if (-not $hasAmd) { Write-Warn "-AmdIndex gesetzt, aber keine AMD-GPU erkannt - wird trotzdem verwendet." }
  $TorchIndex = $AmdIndex; $torchLabel = "ROCm-Windows (AMD-Nightly)"
} elseif ($hasGpu) {
  $TorchIndex = "https://download.pytorch.org/whl/cu126"; $torchLabel = "CUDA 12.6"
} else {
  if ($hasAmd) {
    Write-Warn "AMD-GPU erkannt, aber ohne ROCm-Index: Installation laeuft auf CPU."
    Write-Warn "  Linux/WSL2:  install-models.cmd -Rocm"
    Write-Warn "  Windows:     install-models.cmd -AmdIndex https://rocm.nightlies.amd.com/v2/gfx110X-dgpu/"
    Write-Warn "  (GPU-Familien: https://rocm.nightlies.amd.com/v2/ - Nightly-Wheels, experimentell)"
  }
  $TorchIndex = "https://download.pytorch.org/whl/cpu"; $torchLabel = "CPU"
}
Write-Ok "PyTorch: $torchLabel"

# --- Umgebungen und Pakete ---------------------------------------------------

$mtPython = Join-Path $server ".venv\Scripts\python.exe"
$qwenPython = Join-Path $server ".venv-qwen\Scripts\python.exe"

Write-Step "Umgebung 1/2: Uebersetzung + Whisper (server\.venv)"
if (-not $SkipDeps) {
  $mtPython = Ensure-Venv (Join-Path $server ".venv") $launcher
  Invoke-Pip $mtPython @("install", "--upgrade", "pip", "--quiet")
  Write-Warn "PyTorch ($torchIndex) ..."
  Invoke-Pip $mtPython @("install", "torch", "--index-url", $torchIndex)
  Write-Warn "webrtcvad-wheels ..."
  Invoke-Pip $mtPython @("install", "-r", (Join-Path $server "requirements.txt"), "--quiet")
  Invoke-Pip $mtPython @("install", "-r", (Join-Path $server "requirements-mt.txt"), "--quiet")
  # Optional: schnellerer Download grosser Gewichte - Fehler sind hier nicht kritisch.
  try { & $mtPython -m pip install --quiet hf_xet 2>$null } catch { }
  Write-Ok "Pakete installiert"
} elseif (-not (Test-Path $mtPython)) {
  Write-Warn "uebersprungen (Umgebung fehlt)"
}

Write-Step "Umgebung 2/2: Qwen3-ASR (server\.venv-qwen)"
if (-not $SkipDeps) {
  $qwenPython = Ensure-Venv (Join-Path $server ".venv-qwen") $launcher
  Invoke-Pip $qwenPython @("install", "--upgrade", "pip", "--quiet")
  Write-Warn "PyTorch ($torchIndex) ..."
  Invoke-Pip $qwenPython @("install", "torch", "--index-url", $torchIndex)
  Write-Warn "qwen-asr (pinnt transformers, deshalb eigene Umgebung) ..."
  Invoke-Pip $qwenPython @("install", "-U", "qwen-asr", "--quiet")
  try { & $qwenPython -m pip install --quiet hf_xet 2>$null } catch { }
  Write-Ok "Pakete installiert"
} elseif (-not (Test-Path $qwenPython)) {
  Write-Warn "uebersprungen (Umgebung fehlt)"
}

# --- Modelle -----------------------------------------------------------------

New-Item -ItemType Directory -Force -Path $ModelsDir | Out-Null
$failed = $false
$models = Join-Path $server "download_models.py"

if (-not $SkipNllb) {
  Write-Step "Modell: NLLB-200-3.3B (Text zu Text, ca. 13 GB)"
  if (-not (Test-Path $mtPython)) {
    Write-Err "uebersprungen - server\.venv fehlt"
  } else {
    & $mtPython $models --nllb --models-dir $ModelsDir
    if ($LASTEXITCODE -ne 0) { Write-Err "Download fehlgeschlagen (Code $LASTEXITCODE)"; $failed = $true }
  }
}

if (-not $SkipQwen) {
  Write-Step "Modell: $QwenModel (Spracherkennung, ca. 3.5 GB)"
  if (-not (Test-Path $qwenPython)) {
    Write-Err "uebersprungen - server\.venv-qwen fehlt"
  } else {
    & $qwenPython $models --qwen --qwen-repo $QwenModel --models-dir $ModelsDir
    if ($LASTEXITCODE -ne 0) { Write-Err "Download fehlgeschlagen (Code $LASTEXITCODE)"; $failed = $true }
  }
}

if ($WithWhisper -and -not $SkipWhisper) {
  Write-Step "Modell: faster-whisper $WhisperModel"
  if (-not (Test-Path $mtPython)) {
    Write-Err "uebersprungen - server\.venv fehlt"
  } else {
    & $mtPython $models --whisper --whisper-model $WhisperModel --models-dir $ModelsDir
    if ($LASTEXITCODE -ne 0) { Write-Err "Download fehlgeschlagen (Code $LASTEXITCODE)"; $failed = $true }
  }
}

# --- Abschluss ---------------------------------------------------------------

Write-Step "Pruefung"
$checks = @(
  @{ Name = "NMT-Umgebung"; Path = $mtPython; Model = $false },
  @{ Name = "Qwen-Umgebung"; Path = $qwenPython; Model = $false },
  @{ Name = "NLLB-200-3.3B"; Path = (Join-Path $ModelsDir "nllb-200-3.3B\config.json"); Model = $true },
  @{ Name = $(Split-Path -Leaf $QwenModel); Path = (Join-Path $ModelsDir ((Split-Path -Leaf $QwenModel) + "\config.json")); Model = $true }
)
$missing = 0
foreach ($check in $checks) {
  if (Test-Path $check.Path) {
    Write-Ok ("{0}: ok" -f $check.Name)
  } elseif ($check.Model) {
    Write-Warn ("{0}: nicht lokal geladen - Start nutzt dann den Hugging-Face-Cache bzw. laedt beim ersten Mal" -f $check.Name)
  } else {
    Write-Err ("{0}: fehlt ({1})" -f $check.Name, $check.Path)
    $missing += 1
  }
}

Write-Host ""
if ($missing -eq 0 -and -not $failed) {
  Write-Host "Fertig. Server starten mit:  start.cmd" -ForegroundColor Green
  Write-Host "Danach in Firefox die Erweiterung laden (about:debugging) und YouTube oeffnen." -ForegroundColor Gray
  exit 0
}
Write-Host "Fertig mit Hinweisen - siehe Meldungen oben." -ForegroundColor Yellow
exit 1

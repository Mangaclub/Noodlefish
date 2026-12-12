# Startet Uebersetzung (NMT/NLLB) und Untertitel (STT) in eigenen Fenstern.
#
# Aufruf:
#   powershell -ExecutionPolicy Bypass -File server\start-all.ps1
#   powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend whisper
#   powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -NoSubs
#   powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend nemotron -NemotronUrl http://127.0.0.1:8080
#   powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -ModelsDir D:\models
#   powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -Device cpu
#   powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend nemotron -NemotronSpeakers
#
# Standard ist Qwen3-ASR (bevorzugtes Modell) aus der eigenen Umgebung .venv-qwen.
# -Device auto erkennt CUDA und ROCm gleich: beide melden sich in PyTorch als "cuda".
param(
  [ValidateSet("qwen3-asr", "whisper", "nemotron")]
  [string]$SttBackend = "qwen3-asr",
  [ValidateSet("auto", "cuda", "cpu")]
  [string]$Device = "auto",
  [string]$ModelsDir = "",
  [string]$NllbPath = "",
  [string]$ModelRepo = "facebook/nllb-200-3.3B",
  [string]$Language = "",
  [string]$WhisperModel = "large-v3-turbo",
  [string]$WhisperDevice = "",
  [string]$WhisperComputeType = "",
  [string]$QwenModel = "Qwen/Qwen3-ASR-1.7B",
  [string]$QwenDeviceMap = "",
  [string]$QwenDtype = "",
  [string]$NemotronUrl = "http://127.0.0.1:8080",
  [string]$NemotronModel = "salm",
  [switch]$NemotronSpeakers,
  [int]$SilenceMs = 500,
  [int]$PartialMs = 700,
  [switch]$NoTranslate,
  [switch]$NoSubs
)

$ErrorActionPreference = "Stop"
$server = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $ModelsDir) { $ModelsDir = Join-Path $env:USERPROFILE "models" }

# Bevorzugt lokal geladene Gewichte (install-models.ps1), sonst das HF-Repo.
function Resolve-LocalModel([string]$repoOrPath, [string]$folderName) {
  if (Test-Path $repoOrPath) { return $repoOrPath }
  $local = Join-Path $ModelsDir $folderName
  if (Test-Path $local) { return $local }
  return $repoOrPath
}

# Ordnername eines Modells: letztes Repo- bzw. Pfadsegment.
function Get-ModelDirName([string]$repo) {
  if (-not $repo) { return "nllb-200-3.3B" }
  $name = $repo.TrimEnd('/', '\')
  if ($name -match '[\\/]') { $name = ($name -split '[\\/]')[-1] }
  if (-not $name) { return "nllb-200-3.3B" }
  return $name
}

function Get-VenvPython([string]$venvName, [string]$hint) {
  $path = Join-Path $server "$venvName\Scripts\python.exe"
  if (-not (Test-Path $path)) {
    throw "venv fehlt: $path - $hint"
  }
  return $path
}

# Fragt PyTorch in der jeweiligen Umgebung, ob eine GPU nutzbar ist.
# ROCm meldet sich dort genauso wie CUDA ("cuda"), deshalb genuegt eine Abfrage.
$script:gpuCache = @{}
function Test-Gpu([string]$python) {
  if ($Device -eq "cuda") { return $true }
  if ($Device -eq "cpu") { return $false }
  if ($script:gpuCache.ContainsKey($python)) { return $script:gpuCache[$python] }
  $available = $false
  try {
    $out = & $python -c "import torch; print(1 if torch.cuda.is_available() else 0)" 2>$null
    if ("$out".Trim() -eq "1") { $available = $true }
  } catch { }
  $script:gpuCache[$python] = $available
  return $available
}

function Format-Arg([string]$value) {
  if ($value -match "\s") { return '"' + $value + '"' }
  return $value
}

# --- Uebersetzung (NMT) ------------------------------------------------------
if (-not $NoTranslate) {
  if ($NllbPath) {
    $modelArg = Resolve-LocalModel $NllbPath (Get-ModelDirName $NllbPath)
  } else {
    $modelArg = Resolve-LocalModel $ModelRepo (Get-ModelDirName $ModelRepo)
  }

  $mtPython = Get-VenvPython ".venv" "zuerst 'python -m venv .venv' und requirements-mt.txt installieren."
  $mtGpu = Test-Gpu $mtPython
  $mtDevice = if ($mtGpu) { "cuda" } else { "cpu" }
  # float16 nur auf der GPU; auf der CPU ist float32 schneller und stabiler.
  $mtDtype = if ($mtGpu) { "float16" } else { "float32" }
  Write-Output "Uebersetzung: $modelArg (Geraet: $mtDevice)"

  Start-Process -FilePath $mtPython -WorkingDirectory $server -ArgumentList @(
    "mt_server.py", "--model", (Format-Arg $modelArg), "--device", $mtDevice, "--dtype", $mtDtype,
    "--port", "8766", "--beams", "4", "--batch-size", "16"
  )
}

# --- Untertitel (STT) --------------------------------------------------------
# qwen3-asr lebt in einer eigenen Umgebung, weil qwen-asr transformers 4.57 pinnt
# und der NMT-Server transformers 5.x braucht.
$sttVenv = if ($SttBackend -eq "qwen3-asr") { ".venv-qwen" } else { ".venv" }

if (-not $NoSubs) {
  $sttPython = Get-VenvPython $sttVenv "Abhaengigkeiten fuer '$SttBackend' installieren (README, Abschnitt 2.3)."
  Write-Output "Untertitel: backend=$SttBackend ($sttVenv)"

  $sttArgs = @("stt_server.py", "--backend", $SttBackend, "--port", "8765",
    "--silence-ms", "$SilenceMs", "--partial-ms", "$PartialMs")
  if ($Language) { $sttArgs += @("--language", $Language) }

  switch ($SttBackend) {
    "whisper" {
      $whisperArg = Resolve-LocalModel $WhisperModel ("faster-whisper-" + $WhisperModel)
      $whisperGpu = Test-Gpu $sttPython
      $whisperDevice = if ($WhisperDevice) { $WhisperDevice } elseif ($whisperGpu) { "cuda" } else { "cpu" }
      $whisperCompute = if ($WhisperComputeType) { $WhisperComputeType } elseif ($whisperDevice -eq "cuda") { "float16" } else { "int8" }
      Write-Output "  device: $whisperDevice ($whisperCompute)"
      $sttArgs += @("--model", (Format-Arg $whisperArg), "--device", $whisperDevice, "--compute-type", $whisperCompute)
    }
    "qwen3-asr" {
      $qwenArg = Resolve-LocalModel $QwenModel ($QwenModel.Split('/')[-1])
      $qwenGpu = Test-Gpu $sttPython
      $qwenMap = if ($QwenDeviceMap) { $QwenDeviceMap } elseif ($qwenGpu) { "cuda:0" } else { "cpu" }
      # bfloat16 ist auf aktuellen GPUs (CUDA wie ROCm) schnell; die CPU rechnet mit float32.
      $qwenDtype = if ($QwenDtype) { $QwenDtype } elseif ($qwenGpu) { "bfloat16" } else { "float32" }
      Write-Output "  device: $qwenMap ($qwenDtype)"
      $sttArgs += @("--qwen-model", (Format-Arg $qwenArg), "--qwen-engine", "transformers",
        "--qwen-device-map", $qwenMap, "--qwen-dtype", $qwenDtype)
    }
    "nemotron" {
      $sttArgs += @("--nemotron-url", $NemotronUrl, "--nemotron-model", (Format-Arg $NemotronModel))
      if ($NemotronSpeakers) {
        $sttArgs += "--nemotron-speakers"
        Write-Output "  Sprecher-Tags: an (Farben in den Einstellungen der Erweiterung)"
      }
    }
  }

  Start-Process -FilePath $sttPython -WorkingDirectory $server -ArgumentList $sttArgs
}

# --- Auf Bereitschaft warten (max. 5 Minuten; erster Start laedt ggf. Gewichte) ---
$checks = @()
if (-not $NoTranslate) { $checks += @{ Name = "NMT"; Url = "http://127.0.0.1:8766/health" } }
if (-not $NoSubs) { $checks += @{ Name = "STT"; Url = "http://127.0.0.1:8765/health" } }

foreach ($entry in $checks) {
  $ok = $false
  for ($i = 0; $i -lt 60; $i++) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing $entry.Url -TimeoutSec 3
      if ($r.StatusCode -eq 200) { Write-Output ("{0}: {1}" -f $entry.Name, $r.Content); $ok = $true; break }
    } catch { }
    Start-Sleep -Seconds 5
  }
  if (-not $ok) { Write-Warning ("{0} antwortet nicht unter {1}" -f $entry.Name, $entry.Url) }
}

if (-not $NoTranslate -or -not $NoSubs) { Write-Output "Fertig. Fenster offen lassen, solange die Erweiterung laeuft." }
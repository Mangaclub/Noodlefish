# Schnellstart: prueft die Installation und startet Uebersetzung + Untertitel.
#
#   start.cmd                        (Doppelklick)
#   powershell -ExecutionPolicy Bypass -File start.ps1
#   powershell -ExecutionPolicy Bypass -File start.ps1 -SttBackend whisper
#   powershell -ExecutionPolicy Bypass -File start.ps1 -NoSubs
#   powershell -ExecutionPolicy Bypass -File start.ps1 -OpenBrowser
#   powershell -ExecutionPolicy Bypass -File start.ps1 -Stop
#
# Ohne Parameter gelten die Werte aus ytlt.config.json (gesetzt von setup.cmd).
param(
  [ValidateSet("qwen3-asr", "whisper", "nemotron")]
  [string]$SttBackend = "qwen3-asr",
  [ValidateSet("auto", "cuda", "cpu")]
  [string]$Device = "auto",
  [string]$Language = "",
  [string]$ModelsDir = "",
  [string]$ConfigPath = "",
  [string]$MtModel = "",
  [switch]$NemotronSpeakers,
  [int]$PartialMs = 700,
  [int]$SilenceMs = 500,
  [switch]$NoSubs,
  [switch]$NoTranslate,
  [switch]$OpenBrowser,
  [switch]$Stop
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$server = Join-Path $root "server"

# --- Gespeicherte Auswahl aus setup.ps1 ------------------------------------
if (-not $ConfigPath) { $ConfigPath = Join-Path $root "ytlt.config.json" }
$configSource = ""
if (Test-Path $ConfigPath) {
  try {
    $stored = Get-Content $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $PSBoundParameters.ContainsKey("Device") -and $stored.device -and @("auto", "cuda", "cpu") -contains $stored.device) { $Device = $stored.device }
    if (-not $PSBoundParameters.ContainsKey("SttBackend") -and $stored.sttBackend -and @("qwen3-asr", "whisper", "nemotron") -contains $stored.sttBackend) { $SttBackend = $stored.sttBackend }
    if (-not $PSBoundParameters.ContainsKey("Language") -and $stored.language) { $Language = [string]$stored.language }
    if (-not $PSBoundParameters.ContainsKey("ModelsDir") -and $stored.modelsDir) { $ModelsDir = [string]$stored.modelsDir }
    if (-not $PSBoundParameters.ContainsKey("MtModel") -and $stored.mtModel) { $MtModel = [string]$stored.mtModel }
    if (-not $PSBoundParameters.ContainsKey("PartialMs") -and $stored.partialMs) { $PartialMs = [int]$stored.partialMs }
    if (-not $PSBoundParameters.ContainsKey("SilenceMs") -and $stored.silenceMs) { $SilenceMs = [int]$stored.silenceMs }
    if (-not $PSBoundParameters.ContainsKey("NemotronSpeakers") -and $stored.nemotronSpeakers) { $NemotronSpeakers = [switch]$true }
    if (-not $PSBoundParameters.ContainsKey("NoTranslate") -and $stored.useNmt -eq $false) { $NoTranslate = [switch]$true }
    $configSource = Split-Path -Leaf $ConfigPath
  } catch {
    $configSource = (Split-Path -Leaf $ConfigPath) + " (nicht lesbar)"
  }
}
if (-not $ModelsDir) { $ModelsDir = Join-Path $env:USERPROFILE "models" }

function Write-Step([string]$text) { Write-Host ""; Write-Host "== $text" -ForegroundColor Cyan }
function Write-Ok([string]$text) { Write-Host "   $text" -ForegroundColor Green }
function Write-Warn([string]$text) { Write-Host "   $text" -ForegroundColor Yellow }
function Write-Err([string]$text) { Write-Host "   $text" -ForegroundColor Red }

# --- Beenden ---------------------------------------------------------------

if ($Stop) {
  Write-Step "Server beenden"
  $stopped = 0
  $ids = @()
  try {
    $ids = Get-CimInstance Win32_Process -Filter "Name like '%python%'" |
      Where-Object { $_.CommandLine -and ($_.CommandLine -match 'stt_server\.py|mt_server\.py') } |
      Select-Object -ExpandProperty ProcessId
  } catch { }
  foreach ($id in $ids) {
    try {
      Stop-Process -Id $id -Force
      Write-Ok "beendet: PID $id"
      $stopped += 1
    } catch {
      Write-Warn "PID $id konnte nicht beendet werden"
    }
  }
  if (-not $stopped) { Write-Ok "keine laufenden Server gefunden" }
  exit 0
}

# --- Voraussetzungen -------------------------------------------------------

Write-Host "Noodlefish - Schnellstart" -ForegroundColor White

$mtPython = Join-Path $server ".venv\Scripts\python.exe"
$qwenPython = Join-Path $server ".venv-qwen\Scripts\python.exe"
$sttPython = if ($SttBackend -eq "qwen3-asr") { $qwenPython } else { $mtPython }

# Name des Uebersetzungsmodells: letztes Repo- oder Pfadsegment.
$mtName = if ($MtModel) {
  $candidate = $MtModel.TrimEnd('/', '\')
  if ($candidate -match '[\\/]') { $candidate = ($candidate -split '[\\/]')[-1] }
  $candidate
} else { "nllb-200-3.3B" }

$problems = @()
if (-not $NoTranslate) {
  if (-not (Test-Path $mtPython)) { $problems += "Uebersetzungsumgebung fehlt (server\.venv)" }
  elseif (-not (Test-Path (Join-Path $ModelsDir $mtName)) -and -not (Test-Path $MtModel)) {
    Write-Warn "$mtName nicht lokal - wird beim ersten Start aus dem Netz geladen"
  }
}
if (-not $NoSubs) {
  if (-not (Test-Path $sttPython)) { $problems += "STT-Umgebung fuer '$SttBackend' fehlt" }
  if ($SttBackend -eq "qwen3-asr" -and -not (Test-Path (Join-Path $ModelsDir "Qwen3-ASR-1.7B"))) {
    Write-Warn "Qwen3-ASR nicht lokal - wird beim ersten Start aus dem Netz geladen"
  }
  if ($SttBackend -eq "nemotron") {
    Write-Warn "Nemotron nutzt einen eigenen Server (NemotronUrl), hier wird nur der STT-Server gestartet"
  }
}

if ($problems.Count -gt 0) {
  Write-Step "Installation unvollstaendig"
  foreach ($problem in $problems) { Write-Err $problem }
  Write-Host ""
  Write-Host "Bitte zuerst ausfuehren:  install-models.cmd" -ForegroundColor Yellow
  exit 1
}

# --- Server starten --------------------------------------------------------

Write-Step "Server starten"
Write-Host "   Uebersetzung: $(if ($NoTranslate) { 'aus (Ollama / eigener Server)' } else { 'NMT-Server auf Port 8766' })"
if (-not $NoTranslate) { Write-Host "   Text-Modell:  $mtName" }
Write-Host "   Untertitel:   $(if ($NoSubs) { 'aus' } else { "STT-Server auf Port 8765 (Backend: $SttBackend)" })"
Write-Host "   Geraet:       $Device (auto = CUDA oder ROCm, sonst CPU)"
Write-Host "   Modelle:      $ModelsDir"
if ($configSource) { Write-Host "   Auswahl aus:  $configSource" }
Write-Host ""

$args = @(
  "-NoProfile", "-ExecutionPolicy", "Bypass",
  "-File", (Join-Path $server "start-all.ps1"),
  "-SttBackend", $SttBackend,
  "-Device", $Device,
  "-ModelsDir", $ModelsDir,
  "-PartialMs", "$PartialMs",
  "-SilenceMs", "$SilenceMs"
)
if ($Language) { $args += @("-Language", $Language) }
if ($MtModel) { $args += @("-ModelRepo", $MtModel) }
if ($NemotronSpeakers) { $args += "-NemotronSpeakers" }
if ($NoSubs) { $args += "-NoSubs" }
if ($NoTranslate) { $args += "-NoTranslate" }

& powershell @args

if ($OpenBrowser) {
  try { Start-Process "https://www.youtube.com/" } catch { }
}

Write-Host ""
Write-Host "Bereit. YouTube-Tab neu laden (F5), dann laeuft die Erweiterung." -ForegroundColor Green
Write-Host "Beenden:  start.cmd -Stop   (oder die Server-Fenster schliessen)" -ForegroundColor Gray

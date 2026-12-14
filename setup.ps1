# Analyse + Auswahlmenue: prueft Hardware, PyTorch, Modelle und Ports und
# speichert die Auswahl in ytlt.config.json. start.cmd nutzt diese Datei.
#
#   Doppelklick: setup.cmd
#   powershell -ExecutionPolicy Bypass -File setup.ps1            (Menue)
#   powershell -ExecutionPolicy Bypass -File setup.ps1 -Analyze   (nur Analyse)
#   powershell -ExecutionPolicy Bypass -File setup.ps1 -Quick -NoStart
#                                                                 (Empfehlung speichern)
param(
  [string]$ConfigPath = "",
  [string]$ModelsDir = "",
  [ValidateSet("auto", "cuda", "cpu")]
  [string]$Device = "",
  [ValidateSet("qwen3-asr", "whisper", "nemotron")]
  [string]$SttBackend = "",
  [string]$Language = "",
  [string]$MtModel = "",
  [switch]$Analyze,
  [switch]$Quick,
  [switch]$NoStart
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$server = Join-Path $root "server"
if (-not $ConfigPath) { $ConfigPath = Join-Path $root "ytlt.config.json" }
if (-not $ModelsDir) { $ModelsDir = Join-Path $env:USERPROFILE "models" }

function Write-Head([string]$text) {
  Write-Host ""
  Write-Host ("== " + $text) -ForegroundColor Cyan
}
function Write-Kv([string]$key, [string]$value, [string]$color = "Gray") {
  Write-Host ("   {0,-20} {1}" -f $key, $value) -ForegroundColor $color
}
function Write-Note([string]$text, [string]$color = "DarkGray") {
  Write-Host ("   " + $text) -ForegroundColor $color
}
function Format-Gb([double]$bytes) {
  if ($bytes -le 0) { return "-" }
  return ("{0:N1} GB" -f ($bytes / 1GB))
}

# --- Analyse -----------------------------------------------------------------

function Get-PythonLauncher {
  foreach ($candidate in @(@("py", "-3"), @("python", ""))) {
    try {
      $args = @()
      if ($candidate[1]) { $args += $candidate[1] }
      $args += @("-c", "import sys; print(sys.version.split()[0])")
      $version = (& $candidate[0] @args 2>$null | Select-Object -First 1)
      if ($version -match "^\d+\.\d+") { return @{ Exe = $candidate[0]; Arg = $candidate[1]; Version = $version } }
    } catch { }
  }
  return $null
}

function Get-GpuList {
  $gpus = @()
  $nvidiaLines = @()
  try {
    $nvidiaLines = @(& nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>$null | Where-Object { $_ -match "," })
  } catch { }
  foreach ($line in $nvidiaLines) {
    $parts = $line -split ",\s*"
    $bytes = 0
    if ($parts.Count -ge 2 -and $parts[1] -match "(\d+)\s*MiB") { $bytes = [double]$matches[1] * 1MB }
    $gpus += [pscustomobject]@{ Name = $parts[0].Trim(); VramBytes = $bytes; Vendor = "nvidia" }
  }
  $hasNvidia = $gpus.Count -gt 0

  try {
    foreach ($gpu in (Get-CimInstance Win32_VideoController -ErrorAction Stop)) {
      $vendor = if ($gpu.Name -match "NVIDIA") { "nvidia" } elseif ($gpu.Name -match "AMD|Radeon|ATI") { "amd" } elseif ($gpu.Name -match "Intel") { "intel" } else { "other" }
      if ($hasNvidia -and $vendor -eq "nvidia") { continue }
      if ($gpu.Name -match "Basic Display|Remote Display|Virtual") { continue }
      # AdapterRAM ist ein 32-Bit-Feld - nur bei kleinen Karten aussagekraeftig, daher weglassen.
      $gpus += [pscustomobject]@{ Name = $gpu.Name; VramBytes = 0; Vendor = $vendor }
    }
  } catch {
    if (-not ($env:OS -eq "Windows_NT")) {
      try {
        $lines = @(& lspci 2>$null | Select-String -Pattern "VGA|3D")
        foreach ($line in $lines) {
          $text = $line.Line
          $gpus += [pscustomobject]@{
            Name      = $text
            VramBytes = 0
            Vendor    = if ($text -match "NVIDIA") { "nvidia" } elseif ($text -match "AMD|ATI|Radeon") { "amd" } elseif ($text -match "Intel") { "intel" } else { "other" }
          }
        }
      } catch { }
    }
  }
  return $gpus
}

function Get-TorchInfo([string]$python) {
  if (-not $python -or -not (Test-Path $python)) { return $null }
  $probe = "import json;`n" +
    "try:`n" +
    "    import torch`n" +
    "    info = {'version': torch.__version__, 'cuda': torch.version.cuda, 'hip': torch.version.hip, 'available': bool(torch.cuda.is_available())}`n" +
    "    if info['available']:`n" +
    "        info['device'] = torch.cuda.get_device_name(0)`n" +
    "        info['count'] = torch.cuda.device_count()`n" +
    "    print(json.dumps(info))`n" +
    "except Exception as exc:`n" +
    "    print(json.dumps({'error': str(exc)}))`n"
  try {
    $json = (& $python -c $probe 2>$null | Select-Object -Last 1)
    if (-not $json) { return $null }
    return $json | ConvertFrom-Json
  } catch {
    return $null
  }
}

function Test-HfCache([string]$pattern) {
  $hub = Join-Path $env:USERPROFILE ".cache\huggingface\hub"
  if (-not (Test-Path $hub)) { return $false }
  try {
    return [bool](Get-ChildItem $hub -Directory -Filter $pattern -ErrorAction SilentlyContinue)
  } catch {
    return $false
  }
}

function Get-MtFolderName([string]$repo) {
  if (-not $repo) { return "nllb-200-3.3B" }
  $name = $repo.TrimEnd('/', '\')
  if ($name -match '[\\/]') { $name = ($name -split '[\\/]')[-1] }
  if (-not $name) { return "nllb-200-3.3B" }
  return $name
}

function Get-ModelInfo([string]$mtModel = "") {
  $result = [ordered]@{ dir = $ModelsDir }
  $mtFolder = Get-MtFolderName $mtModel
  $result["mtName"] = $mtFolder
  $result["nllb"] = @{
    local = (Test-Path (Join-Path $ModelsDir ($mtFolder + "\config.json")))
    hf    = (Test-HfCache ("models--*" + $mtFolder + "*"))
  }
  $result["qwen"] = @{
    local = (Test-Path (Join-Path $ModelsDir "Qwen3-ASR-1.7B\config.json"))
    hf    = (Test-HfCache "models--*Qwen3-ASR-1.7B*")
  }
  $result["whisper"] = @{
    local = (Test-Path (Join-Path $ModelsDir "faster-whisper-large-v3-turbo\model.bin"))
    hf    = (Test-HfCache "models--*faster-whisper-large-v3-turbo*")
  }
  try {
    $drive = (Split-Path -Qualifier $ModelsDir)
    if ($drive) {
      $disk = Get-PSDrive -Name $drive.TrimEnd(":") -ErrorAction Stop
      $result["freeBytes"] = [double]$disk.Free
    }
  } catch { }
  return $result
}

function Format-ModelEntry($entry) {
  if ($entry.local) { return "vorhanden ($ModelsDir)" }
  if ($entry.hf) { return "im Hugging-Face-Cache" }
  return "fehlt (wird beim ersten Start geladen)"
}

function Test-PortBusy([int]$port) {
  try {
    return [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
  } catch {
    return $false
  }
}

function Get-Analysis([string]$mtModel = "") {
  $isWindowsOs = ($env:OS -eq "Windows_NT") -or ([System.Environment]::OSVersion.Platform -eq "Win32NT")
  $info = [ordered]@{
    isWindows = $isWindowsOs
    os        = [System.Environment]::OSVersion.VersionString
    psVersion = $PSVersionTable.PSVersion.ToString()
    python    = Get-PythonLauncher
    gpus      = @(Get-GpuList)
    cpu       = ""
    ramBytes  = 0
    models    = Get-ModelInfo $mtModel
    ports     = @{ nmt = (Test-PortBusy 8766); stt = (Test-PortBusy 8765) }
    torchMt   = $null
    torchQwen = $null
    rocmHost  = (Test-Path "/opt/rocm") -or [bool](Get-Command rocm-smi -ErrorAction SilentlyContinue)
  }
  try { $info.cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty Name) } catch { }
  try { $info.ramBytes = [double](Get-CimInstance Win32_ComputerSystem -ErrorAction Stop).TotalPhysicalMemory } catch { }
  if ($info.isWindows -and -not $info.cpu) { $info.cpu = $env:PROCESSOR_IDENTIFIER }
  $info.torchMt = Get-TorchInfo (Join-Path $server ".venv\Scripts\python.exe")
  $info.torchQwen = Get-TorchInfo (Join-Path $server ".venv-qwen\Scripts\python.exe")
  return $info
}

function Get-Recommendation($info) {
  $vendor = "none"
  foreach ($gpu in $info.gpus) {
    if ($gpu.Vendor -eq "nvidia") { $vendor = "nvidia"; break }
    if ($gpu.Vendor -eq "amd" -and $vendor -eq "none") { $vendor = "amd" }
  }

  $torch = if ($info.torchQwen -and -not $info.torchQwen.error) { $info.torchQwen } else { $info.torchMt }
  $gpuReady = ($torch -and $torch.available)
  $hipTorch = ($torch -and $torch.hip)

  $result = @{
    device  = "auto"
    backend = "qwen3-asr"
    reason  = ""
    notes   = @()
  }

  if ($gpuReady) {
    $result.device = "auto"
    $result.backend = "qwen3-asr"
    if ($hipTorch) {
      $result.reason = "ROCm-PyTorch aktiv (" + $torch.device + ") - Qwen3-ASR nutzt die GPU"
      $result.notes += "faster-whisper kann kein ROCm (CTranslate2) - Qwen3-ASR ist hier richtig."
    } else {
      $result.reason = "CUDA aktiv (" + $torch.device + ") - Qwen3-ASR nutzt die GPU"
    }
    return $result
  }

  if ($vendor -eq "amd") {
    $result.backend = "whisper"
    $result.reason = "AMD-GPU erkannt, aber PyTorch hat kein ROCm - CPU-Betrieb mit faster-whisper"
    if ($info.isWindows) {
      $result.notes += "Windows: ROCm-Torch nur ueber AMDs Nightly-Index (setup-Menue Punkt 5)."
    } else {
      $result.notes += "ROCm nachruesten: install-models.cmd -Rocm, danach erneut analysieren."
    }
    $result.notes += "Chat-Uebersetzung bleibt auf der GPU moeglich: llama.cpp mit Vulkan/HIP-Build."
    return $result
  }

  $result.backend = "whisper"
  $result.reason = "Keine nutzbare GPU in PyTorch - CPU-Betrieb mit faster-whisper (int8)"
  if ($vendor -eq "nvidia") {
    $result.notes += "NVIDIA-GPU vorhanden, aber PyTorch ohne CUDA - install-models.cmd erneut ausfuehren."
  }
  $result.notes += "Qwen3-ASR auf CPU ist deutlich langsamer als faster-whisper."
  return $result
}

function Show-Analysis($info, $recommendation) {
  Write-Host ""
  Write-Host "Noodlefish - Systemanalyse" -ForegroundColor White

  Write-Head "System"
  Write-Kv "Betriebssystem" $info.os
  Write-Kv "PowerShell" $info.psVersion
  if ($info.cpu) { Write-Kv "CPU" $info.cpu.Trim() }
  if ($info.ramBytes) { Write-Kv "RAM" (Format-Gb $info.ramBytes) }
  if ($info.python) {
    $launcher = if ($info.python.Arg) { "$($info.python.Exe) $($info.python.Arg)" } else { $info.python.Exe }
    Write-Kv "Python" ("$launcher - " + $info.python.Version)
  } else {
    Write-Kv "Python" "nicht gefunden" "Yellow"
  }

  Write-Head "Grafik"
  if (-not $info.gpus.Count) { Write-Kv "GPU" "keine erkannt" }
  foreach ($gpu in $info.gpus) {
    $vram = if ($gpu.VramBytes -gt 0) { " (" + (Format-Gb $gpu.VramBytes) + ")" } else { "" }
    Write-Kv $gpu.Vendor ($gpu.Name + $vram)
  }
  Write-Kv "ROCm-Treiber" (Get-Presence $info.rocmHost)
  Write-Kv "PyTorch (.venv)" (Format-Torch $info.torchMt)
  Write-Kv "PyTorch (.venv-qwen)" (Format-Torch $info.torchQwen)

  Write-Head "Modelle ($($info.models.dir))"
  Write-Kv $info.models.mtName (Format-ModelEntry $info.models.nllb)
  Write-Kv "Qwen3-ASR-1.7B" (Format-ModelEntry $info.models.qwen)
  Write-Kv "faster-whisper" (Format-ModelEntry $info.models.whisper)
  if ($info.models.freeBytes) { Write-Kv "Freier Platz" (Format-Gb $info.models.freeBytes) }

  Write-Head "Dienste"
  Write-Kv "Port 8766 (NMT)" (Get-PortState $info.ports.nmt)
  Write-Kv "Port 8765 (STT)" (Get-PortState $info.ports.stt)

  Write-Head "Empfehlung"
  Write-Kv "Geraet" $recommendation.device "Green"
  Write-Kv "Backend" $recommendation.backend "Green"
  Write-Note $recommendation.reason "Green"
  foreach ($note in $recommendation.notes) { Write-Note $note }
}

function Get-Presence([bool]$value) { if ($value) { return "vorhanden" } else { return "fehlt" } }
function Get-PortState([bool]$value) { if ($value) { return "belegt (Server laeuft?)" } else { return "frei" } }

function Format-Torch($torch) {
  if (-not $torch) { return "nicht installiert" }
  if ($torch.error) { return "Fehler: " + $torch.error }
  $kind = if ($torch.hip) { "ROCm " + $torch.hip } elseif ($torch.cuda) { "CUDA " + $torch.cuda } else { "CPU" }
  $state = if ($torch.available) { "GPU bereit (" + $torch.device + ")" } else { "keine GPU nutzbar" }
  return "$($torch.version) - $kind - $state"
}

# --- Konfiguration -----------------------------------------------------------

function Read-Config {
  if (-not (Test-Path $ConfigPath)) { return @{} }
  try {
    $raw = Get-Content $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $result = @{}
    foreach ($property in $raw.PSObject.Properties) { $result[$property.Name] = $property.Value }
    return $result
  } catch {
    Write-Note "Konfiguration nicht lesbar: $ConfigPath" "Yellow"
    return @{}
  }
}

function Save-Config($config) {
  $json = $config | ConvertTo-Json -Depth 4
  [System.IO.File]::WriteAllText($ConfigPath, $json, (New-Object System.Text.UTF8Encoding($false)))
  Write-Note ("gespeichert: " + $ConfigPath) "Green"
}

# --- Ablauf ------------------------------------------------------------------

$config = Read-Config
$mtModelChoice = if ($MtModel) { $MtModel } elseif ($config.mtModel) { [string]$config.mtModel } else { "" }
$analysis = Get-Analysis $mtModelChoice
$recommendation = Get-Recommendation $analysis

$current = @{
  device      = if ($Device) { $Device } elseif ($config.device) { $config.device } else { $recommendation.device }
  sttBackend  = if ($SttBackend) { $SttBackend } elseif ($config.sttBackend) { $config.sttBackend } else { $recommendation.backend }
  language    = if ($Language) { $Language } elseif ($config.language) { $config.language } else { "" }
  mtModel     = if ($MtModel) { $MtModel } elseif ($config.mtModel) { $config.mtModel } else { "" }
  modelsDir   = if ($ModelsDir) { $ModelsDir } elseif ($config.modelsDir) { $config.modelsDir } else { $ModelsDir }
  useNmt      = if ($config.ContainsKey("useNmt")) { [bool]$config.useNmt } else { $true }
  partialMs   = if ($config.partialMs) { [int]$config.partialMs } else { 700 }
  silenceMs   = if ($config.silenceMs) { [int]$config.silenceMs } else { 500 }
  nemotronSpeakers = if ($config.nemotronSpeakers) { [bool]$config.nemotronSpeakers } else { $false }
}

if ($Analyze) {
  Show-Analysis $analysis $recommendation
  Write-Host ""
  exit 0
}

if ($Quick) {
  Show-Analysis $analysis $recommendation
  Save-Config $current
  $Device = $current.device
  $SttBackend = $current.sttBackend
  $Language = $current.language
  $ModelsDir = $current.modelsDir
  if (-not $NoStart) {
    $startArgs = @(
      "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $root "start.ps1"),
      "-Device", $Device, "-SttBackend", $SttBackend, "-Language", $Language, "-ModelsDir", $ModelsDir,
      "-PartialMs", $current.partialMs, "-SilenceMs", $current.silenceMs
    )
    if ($current.mtModel) { $startArgs += @("-MtModel", $current.mtModel) }
    if ($current.nemotronSpeakers) { $startArgs += "-NemotronSpeakers" }
    if (-not $current.useNmt) { $startArgs += "-NoTranslate" }
    & powershell @startArgs
  }
  exit 0
}

function Show-Summary {
  $model = if ($current.mtModel) { $current.mtModel } else { "nllb-200-3.3B" }
  $textLine = if ($current.useNmt) { "NMT-Server - $model" } else { "Ollama / eigener Server (NMT-Server startet nicht)" }
  Write-Host ""
  Write-Host ("   Geraet: {0}   Backend: {1}   Sprache: {2}" -f $current.device, $current.sttBackend, ($(if ($current.language) { $current.language } else { "auto" }))) -ForegroundColor Green
  Write-Host ("   Text-Uebersetzung: {0}" -f $textLine) -ForegroundColor Green
}

function Read-Answer([string]$prompt, [string]$fallback = "") {
  try {
    $answer = Read-Host ("   " + $prompt)
  } catch {
    return $fallback
  }
  if (-not $answer) { return $fallback }
  return $answer.Trim()
}

function Update-Analysis {
  $script:analysis = Get-Analysis $current.mtModel
  $script:recommendation = Get-Recommendation $analysis
}

$running = $true
Show-Analysis $analysis $recommendation

while ($running) {
  Show-Summary
  Write-Host ""
  Write-Host "   [1] Starten (Auswahl speichern und Server hochfahren)" -ForegroundColor White
  Write-Host "   [2] Geraet aendern       (auto / cuda / cpu)"
  Write-Host "   [3] STT-Backend aendern  (qwen3-asr / whisper / nemotron)"
  Write-Host "   [4] Gesprochene Sprache  (z.B. ja, ko, zh-CN, en)"
  Write-Host "   [5] Text-Modell aendern  (NLLB-200-Groesse oder eigenes Repo)"
  Write-Host "   [6] Text-Uebersetzung    (NMT-Server / Ollama & eigener Server)"
  Write-Host "   [7] Modelle / PyTorch installieren oder reparieren"
  Write-Host "   [8] Server beenden"
  Write-Host "   [9] Analyse neu laden"
  Write-Host "   [0] Beenden"

  $choice = Read-Answer "Auswahl" "1"
  switch ($choice) {
    "1" {
      Save-Config $current
      $arguments = @(
        "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $root "start.ps1"),
        "-Device", $current.device, "-SttBackend", $current.sttBackend,
        "-ModelsDir", $current.modelsDir,
        "-PartialMs", "$($current.partialMs)", "-SilenceMs", "$($current.silenceMs)"
      )
      if ($current.language) { $arguments += @("-Language", $current.language) }
      if ($current.mtModel) { $arguments += @("-MtModel", $current.mtModel) }
      if ($current.nemotronSpeakers) { $arguments += "-NemotronSpeakers" }
      if (-not $current.useNmt) { $arguments += "-NoTranslate" }
      & powershell @arguments
      $running = $false
    }
    "2" {
      Write-Host ""
      Write-Host "   [1] auto (empfohlen)   [2] cuda   [3] cpu   [0] Zurueck"
      $pick = Read-Answer "Geraet" "1"
      if ($pick -ne "0") {
        if ($pick -eq "2") { $current.device = "cuda" }
        elseif ($pick -eq "3") { $current.device = "cpu" }
        else { $current.device = "auto" }
        Save-Config $current
      }
    }
    "3" {
      Write-Host ""
      Write-Host "   [1] qwen3-asr (beste Qualitaet, PyTorch)   [2] whisper (CTranslate2)   [3] nemotron (externe URL)   [0] Zurueck"
      $pick = Read-Answer "Backend" "1"
      if ($pick -ne "0") {
        if ($pick -eq "2") { $current.sttBackend = "whisper" }
        elseif ($pick -eq "3") { $current.sttBackend = "nemotron" }
        else { $current.sttBackend = "qwen3-asr" }
        if ($current.sttBackend -eq "whisper" -and $analysis.torchQwen -and $analysis.torchQwen.hip) {
          Write-Note "Hinweis: faster-whisper nutzt kein ROCm - laeuft dann auf der CPU." "Yellow"
        }
        if ($current.sttBackend -eq "nemotron") {
          Write-Note "Nemotron braucht einen eigenen Server (NeMo-Speech.cpp/vLLM) auf Port 8080." "Yellow"
          $speak = Read-Answer "Sprecherfarben aktivieren? (j/n)" "n"
          $current.nemotronSpeakers = ($speak -match "^(j|ja|y|yes|1)$")
          if ($current.nemotronSpeakers) {
            Write-Note "Aktiv: Nemotron liefert Sprecher-Tags, Farben 1-6 stellst du in der Erweiterung ein." "Green"
          }
        } else {
          $current.nemotronSpeakers = $false
        }
        Save-Config $current
      }
    }
    "4" {
      Write-Host ""
      Write-Host "   Beispiele: ja (Japanisch), ko, zh-CN, en, de, es, pt, ru - leer = automatisch"
      Write-Host "   [0] Zurueck (unveraendert)"
      $pick = Read-Answer "Sprachcode (Enter = automatisch, 0 = zurueck)"
      if ($pick -ne "0") {
        $current.language = if ($pick) { $pick } else { "" }
        Save-Config $current
      }
    }
    "5" {
      Write-Host ""
      Write-Host "   Text-Modell (Uebersetzung von Chat und Untertiteln):"
      Write-Host "   [1] facebook/nllb-200-3.3B           beste Qualitaet, ~7 GB VRAM"
      Write-Host "   [2] facebook/nllb-200-1.3B           Mittelweg, ~3 GB VRAM"
      Write-Host "   [3] facebook/nllb-200-distilled-600M schnell, ~2 GB VRAM / CPU-tauglich"
      Write-Host "   [4] facebook/m2m100_418M             klein, braucht --language-scheme iso"
      Write-Host "   [5] eigenes Hugging-Face-Repo oder lokaler Ordner"
      Write-Host "   [0] Zurueck"
      $pick = Read-Answer "Modell" "1"
      if ($pick -ne "0") {
        switch ($pick) {
          "2" { $current.mtModel = "facebook/nllb-200-1.3B" }
          "3" { $current.mtModel = "facebook/nllb-200-distilled-600M" }
          "4" { $current.mtModel = "facebook/m2m100_418M" }
          "5" {
            $custom = Read-Answer "Repo oder Pfad (leer = Standard) " ""
            $current.mtModel = $custom
          }
          default { $current.mtModel = "facebook/nllb-200-3.3B" }
        }
        if ($current.mtModel -eq "facebook/m2m100_418M") {
          Write-Note "M2M-100 braucht im Server --language-scheme iso - siehe README (Abschnitt Modelle)." "Yellow"
        }
        $mtName = ($current.mtModel -split '[\\/]')[-1]
        if (-not (Test-Path (Join-Path $current.modelsDir $mtName))) {
          Write-Note "$mtName liegt noch nicht lokal - install-models.cmd -MtModel $($current.mtModel) laedt es herunter." "Yellow"
        }
        Save-Config $current
        Update-Analysis
      }
    }
    "6" {
      Write-Host ""
      Write-Host "   Womit soll der Chat-Text uebersetzt werden?"
      Write-Host "   [1] NMT-Server (NLLB) - laeuft lokal, wird beim Start mitgestartet (Standard)"
      Write-Host "   [2] Ollama / llama.cpp / LM Studio - eigener Server, NMT-Server bleibt aus"
      Write-Host "   [0] Zurueck"
      $pick = Read-Answer "Uebersetzung" "1"
      if ($pick -ne "0") {
        $current.useNmt = ($pick -ne "2")
        if ($current.useNmt) {
          Write-Note "NMT-Server wird beim Start gestartet." "Green"
        } else {
          Write-Note "NMT-Server wird beim Start NICHT gestartet. In der Erweiterung: Einstellungen -> Schnittstelle -> Ollama (oder OpenAI-kompatibel)." "Green"
        }
        Save-Config $current
      }
    }
    "7" {
      Write-Host ""
      Write-Host "   PyTorch-Index:"
      Write-Host "   [1] automatisch (NVIDIA -> CUDA, sonst CPU)"
      Write-Host "   [2] CPU erzwingen"
      Write-Host "   [3] ROCm (Linux/WSL2)         -> pytorch.org/whl/rocm7.0"
      Write-Host "   [4] AMD-Nightly (Windows)     -> rocm.nightlies.amd.com"
      Write-Host "   [0] Zurueck"
      $index = Read-Answer "Index" "1"
      if ($index -eq "0") { } else {

      $installArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $root "install-models.ps1"), "-ModelsDir", $current.modelsDir, "-NoMenu")
      if ($current.mtModel) { $installArgs += @("-MtModel", $current.mtModel) }
      if ($current.sttBackend -eq "whisper") { $installArgs += @("-WithWhisper", "-SkipQwen") }
      switch ($index) {
        "2" { $installArgs += "-Cpu" }
        "3" {
          if ($analysis.isWindows) {
            Write-Note "ROCm-Wheels gibt es nur fuer Linux/WSL2 - unter Windows bitte [4] nutzen." "Yellow"
            $installArgs += "-Cpu"
          } else {
            $installArgs += "-Rocm"
          }
        }
        "4" {
          Write-Host "   GPU-Familien: https://rocm.nightlies.amd.com/v2/  (z.B. gfx110X-dgpu, gfx1151)"
          $family = Read-Answer "Familie" "gfx110X-dgpu"
          $installArgs += @("-AmdIndex", "https://rocm.nightlies.amd.com/v2/$family/")
          Write-Note "Nightly-Wheels sind experimentell; bei Problemen [2] (CPU) oder [3] unter WSL2." "Yellow"
        }
      }

      & powershell @installArgs
      Update-Analysis
      Write-Note "Analyse aktualisiert." "Green"
      }
    }
    "8" {
      & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root "start.ps1") -Stop
    }
    "9" {
      Update-Analysis
      Show-Analysis $analysis $recommendation
    }
    "0" { $running = $false }
    default { Write-Note "Unbekannte Auswahl: $choice" "Yellow" }
  }
}

# Signiert die Erweiterung bei addons.mozilla.org (AMO).
#
#   sign-extension.cmd                     unlisted: sofort signiert, selbst verteilen
#   sign-extension.cmd -Channel listed      oeffentliche AMO-Seite (Review noetig)
#
# API-Schluessel: https://addons.mozilla.org/developers/addon/api/key/
# Entweder vorher als Umgebungsvariablen setzen
#   $env:WEB_EXT_API_KEY = "..."; $env:WEB_EXT_API_SECRET = "..."
# oder das Skript fragt verdeckt danach. Die Schluessel werden nirgends gespeichert.
#
# Ergebnis: web-ext-artifacts\noodlefish-<version>.xpi (von Mozilla signiert,
# in jedem Firefox installierbar - auch in der Release-Version).
param(
  [ValidateSet("unlisted", "listed")]
  [string]$Channel = "unlisted",
  [switch]$NoBuild
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

if (-not $NoBuild) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root "build-extension.ps1")
  if ($LASTEXITCODE -ne 0) { throw "Build fehlgeschlagen" }
}

function Read-Secret([string]$prompt) {
  $sec = Read-Host $prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

# Entfernt Leerzeichen, Zeilenumbrueche und Anfuehrungszeichen, die beim
# Kopieren aus der AMO-Seite oder aus einer Shell mit hineingeraten.
function Clean-Credential([string]$value) {
  if ($null -eq $value) { return "" }
  $text = $value.Trim()
  while ($text.Length -ge 2) {
    $first = $text.Substring(0, 1)
    $last = $text.Substring($text.Length - 1, 1)
    if (($first -eq '"' -and $last -eq '"') -or ($first -eq "'" -and $last -eq "'")) {
      $text = $text.Substring(1, $text.Length - 2).Trim()
    } else {
      break
    }
  }
  return $text
}

if (-not $env:WEB_EXT_API_KEY) { $env:WEB_EXT_API_KEY = Read-Secret "AMO API-Key (JWT issuer, Form user:12345678:987)" }
if (-not $env:WEB_EXT_API_SECRET) { $env:WEB_EXT_API_SECRET = Read-Secret "AMO API-Secret (64 Hex-Zeichen)" }
$env:WEB_EXT_API_KEY = Clean-Credential $env:WEB_EXT_API_KEY
$env:WEB_EXT_API_SECRET = Clean-Credential $env:WEB_EXT_API_SECRET
if (-not $env:WEB_EXT_API_KEY -or -not $env:WEB_EXT_API_SECRET) { throw "AMO-Schluessel fehlen." }

# Plausibilitaetspruefung, bevor hochgeladen wird. Der Secret-Wert selbst wird
# nie ausgegeben.
$keyOk = $env:WEB_EXT_API_KEY -match '^user:\d+:\d+$'
$secretOk = $env:WEB_EXT_API_SECRET -match '^[0-9a-fA-F]{64}$'
Write-Host ("   API-Key: {0} (Laenge {1})" -f $env:WEB_EXT_API_KEY, $env:WEB_EXT_API_KEY.Length) -ForegroundColor Gray
Write-Host ("   Secret:  Laenge {0}, 64 Hex-Zeichen: {1}" -f $env:WEB_EXT_API_SECRET.Length, $(if ($secretOk) { "ja" } else { "NEIN" })) -ForegroundColor Gray
if (-not $keyOk -or -not $secretOk) {
  Write-Host ""
  Write-Host "Die Zugangsdaten sehen nicht nach einem AMO-Schluesselpaar aus:" -ForegroundColor Yellow
  if (-not $keyOk) { Write-Host "  - API-Key muss die Form user:<Zahl>:<Zahl> haben (JWT issuer, nicht der API-Key alter Seiten)." -ForegroundColor Yellow }
  if (-not $secretOk) { Write-Host "  - Secret muss aus genau 64 Hex-Zeichen bestehen. Wurde es vollstaendig eingefuegt?" -ForegroundColor Yellow }
  Write-Host "  Schluessel neu erzeugen: https://addons.mozilla.org/developers/addon/api/key/" -ForegroundColor Yellow
  Write-Host "  Im verdeckten Prompt mit Rechtsklick einfuegen - Strg+V funktioniert dort unter PowerShell 5.1 nicht." -ForegroundColor Yellow
  Write-Host ""
  $go = Read-Host "Trotzdem hochladen? (j/n)"
  if ($go -notmatch '^(j|ja|y|yes)$') { exit 1 }
}

$manifestPath = Join-Path $root "extension\manifest.json"
$manifest = [System.IO.File]::ReadAllText($manifestPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$version = $manifest.version
$artifacts = Join-Path $root "web-ext-artifacts"

Write-Host ("Signiere Noodlefish {0} (Kanal: {1}) ..." -f $version, $Channel) -ForegroundColor Cyan
Push-Location $root
try {
  & npx --yes web-ext@latest sign --source-dir extension --channel $Channel --artifacts-dir $artifacts
  $signCode = $LASTEXITCODE
} finally {
  Pop-Location
}
if ($signCode -ne 0) {
  Write-Host ""
  Write-Host "Hinweis: 'Unauthorized' / 'Error decoding signature' heisst fast immer, dass" -ForegroundColor Yellow
  Write-Host "API-Key und Secret nicht zusammengehoeren oder das Secret unvollstaendig ist." -ForegroundColor Yellow
  Write-Host "Beide neu erzeugen: https://addons.mozilla.org/developers/addon/api/key/" -ForegroundColor Yellow
  throw "web-ext sign fehlgeschlagen (Code $signCode)"
}

# web-ext benennt die XPI nach dem Manifest-Namen; fuer Releases umziehen.
$signed = Get-ChildItem $artifacts -Filter "*.xpi" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $signed) { throw "Keine signierte XPI gefunden." }
$target = Join-Path $artifacts ("noodlefish-{0}.xpi" -f $version)
if ($signed.FullName -ne $target) { Move-Item -Force $signed.FullName $target }

Write-Host ("Signiert: " + $target) -ForegroundColor Green
Write-Host "Installation: about:addons -> Zahnrad -> Add-on aus Datei installieren" -ForegroundColor Gray

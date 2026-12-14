# Signiert die Erweiterung bei addons.mozilla.org (AMO).
#
#   sign-extension.cmd                     unlisted: sofort signiert, selbst verteilen
#   sign-extension.cmd -Channel listed      öffentliche AMO-Seite (Review nötig)
#
# API-Schlüssel: https://addons.mozilla.org/developers/addon/api/key/
# Entweder vorher als Umgebungsvariablen setzen
#   $env:WEB_EXT_API_KEY = "..."; $env:WEB_EXT_API_SECRET = "..."
# oder das Skript fragt verdeckt danach. Die Schlüssel werden nirgends gespeichert.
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

if (-not $env:WEB_EXT_API_KEY) { $env:WEB_EXT_API_KEY = Read-Secret "AMO API-Key (JWT issuer)" }
if (-not $env:WEB_EXT_API_SECRET) { $env:WEB_EXT_API_SECRET = Read-Secret "AMO API-Secret" }
if (-not $env:WEB_EXT_API_KEY -or -not $env:WEB_EXT_API_SECRET) { throw "AMO-Schlüssel fehlen." }

$manifestPath = Join-Path $root "extension\manifest.json"
$manifest = [System.IO.File]::ReadAllText($manifestPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$version = $manifest.version
$artifacts = Join-Path $root "web-ext-artifacts"

Write-Host ("Signiere Noodlefish {0} (Kanal: {1}) ..." -f $version, $Channel) -ForegroundColor Cyan
Push-Location $root
try {
  & npx --yes web-ext@latest sign --source-dir extension --channel $Channel --artifacts-dir $artifacts
  if ($LASTEXITCODE -ne 0) { throw "web-ext sign fehlgeschlagen (Code $LASTEXITCODE)" }
} finally {
  Pop-Location
}

# web-ext benennt die XPI nach dem Manifest-Namen; fuer Releases umziehen.
$signed = Get-ChildItem $artifacts -Filter "*.xpi" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $signed) { throw "Keine signierte XPI gefunden." }
$target = Join-Path $artifacts ("noodlefish-{0}.xpi" -f $version)
if ($signed.FullName -ne $target) { Move-Item -Force $signed.FullName $target }

Write-Host ("Signiert: " + $target) -ForegroundColor Green
Write-Host "Installation: about:addons -> Zahnrad -> Add-on aus Datei installieren" -ForegroundColor Gray

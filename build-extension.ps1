# Baut das installierbare ZIP (XPI) fuer Firefox in web-ext-artifacts/.
#
# Warum nicht Compress-Archive: das schreibt Pfade mit Backslash (ui\popup.html).
# Firefox loest im jar:-Protokoll nur '/' auf, sonst meldet es
# "kann die Datei ... nicht finden". Hier werden die Eintraege deshalb einzeln
# mit '/' als Trenner geschrieben.
#
# Aufruf: powershell -ExecutionPolicy Bypass -File build-extension.ps1
param(
  [string]$Source = "extension",
  [string]$OutDir = "web-ext-artifacts"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = Join-Path $root $Source
$out = Join-Path $root $OutDir

if (-not (Test-Path (Join-Path $src "manifest.json"))) {
  throw "manifest.json fehlt in $src"
}

$manifest = Get-Content (Join-Path $src "manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$dest = Join-Path $out ("noodlefish-{0}.zip" -f $manifest.version)

New-Item -ItemType Directory -Force -Path $out | Out-Null
if (Test-Path $dest) { Remove-Item $dest -Force }

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::Open($dest, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  $prefix = $src.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
  $count = 0
  # Versteckte Dateien (z. B. .amo-upload-uuid von web-ext sign) bleiben draussen.
  Get-ChildItem -Path $src -Recurse -File | Where-Object { -not $_.Name.StartsWith('.') } | Sort-Object FullName | ForEach-Object {
    $rel = $_.FullName.Substring($prefix.Length).Replace('\', '/')
    $entry = $archive.CreateEntry($rel, [System.IO.Compression.CompressionLevel]::Optimal)
    $stream = $entry.Open()
    try {
      $bytes = [System.IO.File]::ReadAllBytes($_.FullName)
      $stream.Write($bytes, 0, $bytes.Length)
    } finally {
      $stream.Dispose()
    }
    $count += 1
  }
} finally {
  $archive.Dispose()
}

Write-Output ("{0} - {1} Bytes, {2} Dateien, Version {3}" -f $dest, (Get-Item $dest).Length, $count, $manifest.version)

# Selbstkontrolle: Pfadtrenner und vom Manifest referenzierte Dateien pruefen.
$check = [System.IO.Compression.ZipFile]::OpenRead($dest)
$names = @($check.Entries | ForEach-Object { $_.FullName })
$check.Dispose()

$wrong = @($names | Where-Object { $_.Contains('\') })
if ($wrong.Count -gt 0) {
  throw "ZIP-Eintraege mit Backslash: $($wrong -join ', ')"
}

$required = New-Object System.Collections.Generic.List[string]
$required.Add("manifest.json")
foreach ($script in $manifest.background.scripts) { $required.Add($script) }
foreach ($cs in $manifest.content_scripts) {
  foreach ($script in $cs.js) { $required.Add($script) }
  if ($cs.css) { foreach ($sheet in $cs.css) { $required.Add($sheet) } }
}
if ($manifest.action.default_popup) { $required.Add($manifest.action.default_popup) }
if ($manifest.options_ui.page) { $required.Add($manifest.options_ui.page) }
foreach ($icon in $manifest.icons.PSObject.Properties) { $required.Add($icon.Value) }

$missing = @($required | Where-Object { $names -notcontains $_ })
if ($missing.Count -gt 0) {
  throw "Im ZIP fehlen: $($missing -join ', ')"
}

Write-Output ("geprueft: {0} Pfade, alle Manifest-Referenzen vorhanden" -f $names.Count)

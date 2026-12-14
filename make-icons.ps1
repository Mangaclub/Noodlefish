# Erzeugt die Erweiterungs-Icons aus logo.png.
#
# Warum nicht einfach logo.png kopieren: das Logo ist ein 1254-px-Bild mit
# weissem Hintergrund und Wortmarke. Als Toolbar-Icon braucht es (a) die
# Bildmarke ohne Schrift, (b) einen transparenten Hintergrund, damit es in
# dunklen Themes nicht als weisses Kaestchen erscheint, und (c) kleine
# Kantenlaengen.
#
# Aufruf: powershell -ExecutionPolicy Bypass -File make-icons.ps1
param(
  [string]$Source = "logo.png",
  [string]$OutDir = "extension/icons",
  [int[]]$Sizes = @(16, 32, 48, 96, 128),
  [int]$WordmarkTop = 860,
  [double]$Padding = 0.04
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$srcPath = Join-Path $root $Source
$outPath = Join-Path $root $OutDir
New-Item -ItemType Directory -Force -Path $outPath | Out-Null

$bmpSource = [System.Drawing.Bitmap]::FromFile($srcPath)
try {
  # 1. Weissen Hintergrund in Transparenz umrechnen. Nur wirklich helle Pixel
  #    werden durchsichtig, die gelben Nudeln (min. Kanal ~139) bleiben deckend.
  $work = New-Object System.Drawing.Bitmap $bmpSource.Width, $bmpSource.Height, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $rect = New-Object System.Drawing.Rectangle 0, 0, $bmpSource.Width, $bmpSource.Height
  $data = $bmpSource.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $bytes = New-Object byte[] ($data.Stride * $data.Height)
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
  $bmpSource.UnlockBits($data)

  $out = New-Object byte[] ($work.Width * $work.Height * 4)
  $minX = $work.Width; $maxX = -1; $minY = $WordmarkTop; $maxY = -1
  for ($y = 0; $y -lt $work.Height; $y++) {
    $row = $y * $data.Stride
    $dst = $y * $work.Width * 4
    for ($x = 0; $x -lt $work.Width; $x++) {
      $b = $bytes[$row + $x * 3]
      $g = $bytes[$row + $x * 3 + 1]
      $r = $bytes[$row + $x * 3 + 2]
      $min = $r
      if ($g -lt $min) { $min = $g }
      if ($b -lt $min) { $min = $b }
      # Der Hintergrund ist nicht reinweiss (253/253/254), deshalb ein weicher
      # Uebergang: 12 Stufen unter der Hintergrundhelligkeit = deckend.
      $d = 253 - $min
      if ($d -le 0) {
        $a = 0
      } elseif ($d -ge 12) {
        $a = 255
      } else {
        $a = [int]($d * 255 / 12)
      }
      $p = $dst + $x * 4
      $out[$p] = $b
      $out[$p + 1] = $g
      $out[$p + 2] = $r
      $out[$p + 3] = [byte]$a
      if ($a -gt 40 -and $y -lt $WordmarkTop) {
        if ($x -lt $minX) { $minX = $x }
        if ($x -gt $maxX) { $maxX = $x }
        if ($y -lt $minY) { $minY = $y }
        if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }

  $workRect = New-Object System.Drawing.Rectangle 0, 0, $work.Width, $work.Height
  $workData = $work.LockBits($workRect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  [System.Runtime.InteropServices.Marshal]::Copy($out, 0, $workData.Scan0, $out.Length)
  $work.UnlockBits($workData)

  if ($maxX -lt 0) { throw "Keine Bildmarke oberhalb von y=$WordmarkTop gefunden." }

  # 2. Bildmarke auf eine quadratische, transparente Flaeche setzen. So bleibt
  #    sie mittig, unverzerrt und mit Rand - unabhaengig davon, wie weit die
  #    Wortmarke darunter beginnt.
  $w = $maxX - $minX + 1
  $h = $maxY - $minY + 1
  $side = [int]([Math]::Max($w, $h) * (1 + 2 * $Padding))
  $canvas = New-Object System.Drawing.Bitmap $side, $side, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $cg = [System.Drawing.Graphics]::FromImage($canvas)
  $cg.Clear([System.Drawing.Color]::Transparent)
  $cg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $cg.DrawImage($work,
    (New-Object System.Drawing.Rectangle ([int](($side - $w) / 2)), ([int](($side - $h) / 2)), $w, $h),
    (New-Object System.Drawing.Rectangle $minX, $minY, $w, $h),
    [System.Drawing.GraphicsUnit]::Pixel)
  $cg.Dispose()
  Write-Output ("Bildmarke {0}x{1} px auf {2}x{2} px Flaeche" -f $w, $h, $side)

  # 3. Verkleinern.
  foreach ($size in $Sizes) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $gfx = [System.Drawing.Graphics]::FromImage($bmp)
    $gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $gfx.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $gfx.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $gfx.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $destRect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
    $srcRect = New-Object System.Drawing.Rectangle 0, 0, $side, $side
    $gfx.DrawImage($canvas, $destRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $gfx.Dispose()
    $file = Join-Path $outPath ("icon-{0}.png" -f $size)
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Output ("{0} - {1} Bytes" -f $file, (Get-Item $file).Length)
  }
  $canvas.Dispose()
} finally {
  $bmpSource.Dispose()
  if ($work) { $work.Dispose() }
}


param(
  [int]$Port = 8765,
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$DataDir = Join-Path $Root "data"
$DbPath = Join-Path $DataDir "tracker-db.json"
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

if (-not (Test-Path $DataDir)) {
  New-Item -ItemType Directory -Path $DataDir | Out-Null
}

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".svg"  = "image/svg+xml"
  ".ico"  = "image/x-icon"
}

$Listener = New-Object System.Net.HttpListener
$Prefix = "http://localhost:$Port/"
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "TamparTrack VFX Server running at $Prefix" -ForegroundColor Cyan
Write-Host "Disk database path: $DbPath" -ForegroundColor DarkGray
Write-Host "Press Ctrl+C to stop." -ForegroundColor Yellow

if (-not $NoBrowser) {
  Start-Process $Prefix
}

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $Req = $Context.Request
    $Res = $Context.Response

    try {
      $Path = $Req.Url.AbsolutePath

      if ($Path -eq "/api/db") {
        if ($Req.HttpMethod -eq "GET") {
          $Res.ContentType = "application/json; charset=utf-8"
          if (Test-Path $DbPath) {
            $Json = [System.IO.File]::ReadAllText($DbPath, [System.Text.Encoding]::UTF8)
            $Bytes = $Utf8NoBom.GetBytes($Json)
          } else {
            $Bytes = $Utf8NoBom.GetBytes("{}")
          }
          $Res.StatusCode = 200
          $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
        } elseif ($Req.HttpMethod -eq "POST") {
          $Reader = New-Object System.IO.StreamReader($Req.InputStream, [System.Text.Encoding]::UTF8)
          $Body = $Reader.ReadToEnd()
          [System.IO.File]::WriteAllText($DbPath, $Body, $Utf8NoBom)
          $Ok = [System.Text.Encoding]::UTF8.GetBytes('{"ok":true}')
          $Res.ContentType = "application/json; charset=utf-8"
          $Res.StatusCode = 200
          $Res.OutputStream.Write($Ok, 0, $Ok.Length)
        } else {
          $Res.StatusCode = 405
        }
        $Res.Close()
        continue
      }

      if ($Path -eq "/") { $Path = "/index.html" }
      $RelPath = $Path.TrimStart("/", "\").Replace("/", "\")
      $RootFull = [System.IO.Path]::GetFullPath($Root)
      if (-not $RootFull.EndsWith([System.IO.Path]::DirectorySeparatorChar)) {
        $RootFull += [System.IO.Path]::DirectorySeparatorChar
      }
      $FullPath = [System.IO.Path]::GetFullPath((Join-Path $RootFull $RelPath))

      if (-not $FullPath.StartsWith($RootFull, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $FullPath -PathType Leaf)) {
        $Res.StatusCode = 404
        $Res.Close()
        continue
      }

      $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
      $Res.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
      $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
      $Res.StatusCode = 200
      $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
      $Res.Close()
    } catch {
      try {
        $Res.StatusCode = 500
        $Res.Close()
      } catch {}
    }
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}

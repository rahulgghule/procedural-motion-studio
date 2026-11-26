# Launcher used by the "Extral Studio" desktop shortcut.
# Starts the server (if not already running) and opens the app in its own window.
$repo = Split-Path -Parent $PSScriptRoot
$url = "http://localhost:5173"

function Test-Up { try { (Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { $false } }

if (-not (Test-Up)) {
  Start-Process -FilePath "cmd.exe" -ArgumentList "/k title Extral Studio server && pnpm dev" -WorkingDirectory $repo -WindowStyle Minimized
  for ($i = 0; $i -lt 60 -and -not (Test-Up); $i++) { Start-Sleep -Milliseconds 500 }
}

# App window without browser tabs/address bar. F11 = full screen.
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$browser = if ($edge) { $edge } else { $chrome }
if ($browser) { Start-Process $browser "--app=$url --start-maximized" } else { Start-Process $url }

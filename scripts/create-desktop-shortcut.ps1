# Creates the "Motion Studio" shortcut on your desktop (run once).
#   powershell -ExecutionPolicy Bypass -File scripts\create-desktop-shortcut.ps1
$repo = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath("Desktop")
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut((Join-Path $desktop "Motion Studio.lnk"))
$lnk.TargetPath = "powershell.exe"
$lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$repo\scripts\start-studio.ps1`""
$lnk.WorkingDirectory = $repo
$lnk.IconLocation = "$repo\scripts\assets\motion-studio.ico"
$lnk.Description = "Motion Studio - procedural motion graphics"
$lnk.Save()
Write-Host "Shortcut created: $desktop\Motion Studio.lnk"

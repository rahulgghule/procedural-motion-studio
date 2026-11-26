# One-time database setup. Run it yourself (it asks for YOUR PostgreSQL admin password):
#   powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1
# Creates role "pms" + database "motion_studio", writes .env, then applies migrations.
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repo ".env"

$adminUser = Read-Host "PostgreSQL admin user (press Enter for 'postgres')"
if ([string]::IsNullOrWhiteSpace($adminUser)) { $adminUser = "postgres" }
$sec = Read-Host "Password for $adminUser" -AsSecureString
$env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))

# Random password for the app's own database role (stored only in .env).
$appPass = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })

$roleExists = psql -U $adminUser -h localhost -tAc "select 1 from pg_roles where rolname='pms'"
if ($roleExists -eq "1") {
  psql -U $adminUser -h localhost -c "alter role pms with login password '$appPass'" | Out-Null
} else {
  psql -U $adminUser -h localhost -c "create role pms with login password '$appPass'" | Out-Null
}
$dbExists = psql -U $adminUser -h localhost -tAc "select 1 from pg_database where datname='motion_studio'"
if ($dbExists -ne "1") { psql -U $adminUser -h localhost -c "create database motion_studio owner pms" | Out-Null }
Remove-Item Env:\PGPASSWORD

$lines = @()
if (Test-Path $envFile) { $lines = Get-Content $envFile | Where-Object { $_ -notmatch '^DATABASE_URL=' } }
$lines += "DATABASE_URL=postgres://pms:$appPass@localhost:5432/motion_studio"
Set-Content -Path $envFile -Value $lines -Encoding utf8

Write-Host "Database ready. Applying migrations..."
Push-Location $repo
pnpm db:migrate
Pop-Location
Write-Host "Done. Restart Motion Studio to connect."

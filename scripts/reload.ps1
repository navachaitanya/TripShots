# Rebuilds TripShots and restarts it with the current code and settings.   Usage: scripts\reload.ps1 [demo]
param([ValidateSet('', 'demo')][string]$Mode = '')
Set-Location (Join-Path $PSScriptRoot '..')

$file = 'compose.yaml'
if ($Mode -eq 'demo') {
    $file = 'compose.demo.yaml'
} elseif (-not (Test-Path '.env.local')) {
    Write-Host 'No .env.local yet. Follow deploy\SETUP.md, or use the demo: scripts\reload.ps1 demo'
    exit 1
}

docker compose -f $file build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
docker compose -f $file up -d --force-recreate --wait
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host 'TripShots is reloaded.'

# Stops TripShots. Photos stay in Google Drive.   Usage: scripts\stop.ps1 [demo]
param([ValidateSet('', 'demo')][string]$Mode = '')
Set-Location (Join-Path $PSScriptRoot '..')

$file = 'compose.yaml'
if ($Mode -eq 'demo') {
    $file = 'compose.demo.yaml'
} elseif (-not (Test-Path '.env.local')) {
    Write-Host 'No .env.local yet. Follow deploy\SETUP.md, or use the demo: scripts\stop.ps1 demo'
    exit 1
}

docker compose -f $file down
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host 'TripShots is stopped.'

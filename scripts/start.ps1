# Starts TripShots, building it first if needed.   Usage: scripts\start.ps1 [demo]
param([ValidateSet('', 'demo')][string]$Mode = '')
Set-Location (Join-Path $PSScriptRoot '..')

$file = 'compose.yaml'
if ($Mode -eq 'demo') {
    $file = 'compose.demo.yaml'
} elseif (-not (Test-Path '.env.local')) {
    Write-Host 'No .env.local yet. Follow deploy\SETUP.md, or use the demo: scripts\start.ps1 demo'
    exit 1
}

docker compose -f $file up -d --wait
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($Mode -eq 'demo') { $port = if ($env:TRIPSHOTS_DEMO_PORT) { $env:TRIPSHOTS_DEMO_PORT } else { 3101 } }
else { $port = if ($env:TRIPSHOTS_PORT) { $env:TRIPSHOTS_PORT } else { 3100 } }
Write-Host "TripShots is running: http://localhost:$port/TripShots/"

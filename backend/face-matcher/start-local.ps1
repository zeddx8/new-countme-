$ErrorActionPreference = 'Stop'

$backendRoot = Split-Path -Parent $PSScriptRoot
$backendEnvironment = Join-Path $backendRoot '.env'
if (-not (Test-Path $backendEnvironment)) {
    throw "Laravel environment file not found: $backendEnvironment"
}

$tokenLine = Get-Content $backendEnvironment |
    Where-Object { $_ -match '^FACE_MATCHER_TOKEN=.+$' } |
    Select-Object -First 1
if (-not $tokenLine) {
    throw 'Set FACE_MATCHER_TOKEN in backend/.env before starting the face matcher.'
}

$tokenValue = (($tokenLine -split '=', 2)[1]).Trim().Trim('"').Trim("'")
if (-not $tokenValue) {
    throw 'Set a non-empty FACE_MATCHER_TOKEN in backend/.env before starting the face matcher.'
}

$env:FACE_MATCHER_TOKEN = $tokenValue
$env:FACE_MATCH_THRESHOLD = '0.363'
Set-Location $PSScriptRoot
$venvPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$pythonExe = if (Test-Path $venvPython) { $venvPython } else { 'python' }
& $pythonExe -m uvicorn face_matcher:app --host 127.0.0.1 --port 8100

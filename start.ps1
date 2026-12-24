# Runs MathTutor from the source code. People who only want to use it can install the app instead.
$ErrorActionPreference = 'Stop'
& "$PSScriptRoot\scripts\setup.ps1"
if (-not (Test-Path "$PSScriptRoot\frontend\dist\index.html")) {
    Push-Location "$PSScriptRoot\frontend"
    try { npm run build; if ($LASTEXITCODE) { throw 'The pages could not be built.' } } finally { Pop-Location }
}
Write-Host 'Press Ctrl+C to stop MathTutor.'
& "$PSScriptRoot\backend\.venv\Scripts\python.exe" "$PSScriptRoot\backend\main.py" @args

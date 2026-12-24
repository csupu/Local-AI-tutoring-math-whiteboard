<# Builds the Windows app into release\: a folder, a portable ZIP and, when Inno Setup is available, an installer.
   Needs Node 22+, and uv (https://docs.astral.sh/uv) or Python 3.12+. #>
param([string]$InnoSetup = $env:INNO_SETUP)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content "$root\frontend\package.json" -Raw | ConvertFrom-Json).version
$release = "$root\release"
function Invoke-Step([string]$what, [scriptblock]$do) {
    Write-Host $what
    & $do
    if ($LASTEXITCODE) { throw "$what failed." }
}

& "$PSScriptRoot\setup.ps1" -Dev
Push-Location "$root\frontend"
try { Invoke-Step 'Building the pages' { npm run build } } finally { Pop-Location }

foreach ($old in "$release\MathTutor", "$release\MathTutor-$version-portable.zip", "$release\MathTutor-$version-setup.exe") {
    if (Test-Path $old) { Remove-Item $old -Recurse -Force }
}
$python = "$root\backend\.venv\Scripts\python.exe"
Invoke-Step 'Packing the app' { & $python -m PyInstaller "$root\packaging\MathTutor.spec" --noconfirm --log-level WARN --distpath $release --workpath "$release\work" }
Compress-Archive "$release\MathTutor" "$release\MathTutor-$version-portable.zip"

if (-not $InnoSetup) {
    $InnoSetup = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if ($InnoSetup) { Invoke-Step 'Making the installer' { & $InnoSetup "/DVersion=$version" "/O$release" /Q "$root\packaging\installer.iss" } }
else { Write-Host 'Inno Setup was not found, so no installer was made. The portable ZIP is ready.' }
Get-ChildItem $release -File | Select-Object Name, @{ n = 'MB'; e = { [math]::Round($_.Length / 1MB, 1) } }

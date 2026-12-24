<# Prepares a source checkout: Python packages in backend\.venv and web packages in frontend\node_modules. #>
param([switch]$Dev)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = "$root\backend\.venv\Scripts\python.exe"
$uv = Get-Command uv -ErrorAction SilentlyContinue
if (-not (Test-Path $python)) {
    if ($uv) { uv venv --python 3.12 "$root\backend\.venv" }
    else { py -3 -m venv "$root\backend\.venv" }
    if ($LASTEXITCODE) { throw 'Python 3.12 or newer is needed. Get it from python.org.' }
}
$list = "$root\backend\requirements$(if ($Dev) { '-dev' }).txt"
if ($uv) { uv pip install --quiet --python $python -r $list } else { & $python -m pip install --quiet -r $list }
if ($LASTEXITCODE) { throw 'The Python packages could not be installed.' }
if (-not (Test-Path "$root\frontend\node_modules")) {
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'Node 22 or newer is needed. Get it from nodejs.org.' }
    Push-Location "$root\frontend"
    try { npm ci; if ($LASTEXITCODE) { throw 'The web packages could not be installed.' } } finally { Pop-Location }
}

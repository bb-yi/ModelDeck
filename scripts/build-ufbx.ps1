param(
  [Parameter(Mandatory)][string]$Sdk,
  [string]$Cache = (Join-Path (Split-Path -Parent $Sdk) 'emscripten-cache'),
  [string]$Output = (Join-Path $PSScriptRoot '..\public\ufbx.js')
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$env:EM_CONFIG = Join-Path $Sdk '.emscripten'
$env:EM_CACHE = $Cache
$python = Join-Path $Sdk 'python/3.9.2-nuget_64bit/python.exe'
$emcc = Join-Path $Sdk 'upstream/emscripten/emcc.py'
$source = Join-Path $PSScriptRoot '../vendor/ufbx-decoder'
$compilerArgs = @(
  $emcc, '-O2', '-sALLOW_MEMORY_GROWTH', '-sMODULARIZE', '-sEXPORT_ES6',
  '-sENVIRONMENT=web,worker', '-sEXPORTED_FUNCTIONS=["_malloc","_free"]',
  '-sFILESYSTEM=0', '-I', $source, (Join-Path $source 'ufbx.c'),
  (Join-Path $source 'bridge.c'), '-o', $Output
)
& $python @compilerArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

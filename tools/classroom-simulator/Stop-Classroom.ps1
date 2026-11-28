$ErrorActionPreference = 'Stop'
$sourceRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$pidPath = Join-Path $sourceRoot 'Local Classroom Data\Running Classroom.json'
if (-not (Test-Path -LiteralPath $pidPath)) { Write-Output 'No recorded local classroom process.'; exit }
$saved = Get-Content -LiteralPath $pidPath -Raw | ConvertFrom-Json
if ($saved.Source -ne $sourceRoot) { throw 'Process record belongs to a different source folder.' }
$process = Get-CimInstance Win32_Process -Filter ("ProcessId = " + [int]$saved.ProcessId) -ErrorAction SilentlyContinue
if ($process) {
    $expected = Join-Path $sourceRoot 'classroom-server.mjs'
    if (-not $process.CommandLine -or -not $process.CommandLine.Contains($expected) -or $process.Name -ne 'node.exe') { throw 'Recorded process does not match the classroom server.' }
    Stop-Process -Id ([int]$saved.ProcessId) -ErrorAction Stop
}
Write-Output 'Local classroom stopped. Progress and access settings are preserved.'

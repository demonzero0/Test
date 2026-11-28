$ErrorActionPreference = 'Stop'
$sourceRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$pidPath = Join-Path $sourceRoot 'Local Classroom Data\Running Classroom.json'
if (-not (Test-Path -LiteralPath $pidPath)) { Write-Output 'No recorded local classroom process.'; exit }
$saved = Get-Content -LiteralPath $pidPath -Raw | ConvertFrom-Json
if ($saved.Source -ne $sourceRoot) { throw 'Process record belongs to a different source folder.' }
$process = Get-Process -Id ([int]$saved.ProcessId) -ErrorAction SilentlyContinue
if ($process) {
    $started = $process.StartTime.ToUniversalTime().ToString('o')
    if ($process.ProcessName -ne 'node' -or -not $saved.ExecutablePath -or $process.Path -ne $saved.ExecutablePath -or $started -ne $saved.Started) { throw 'Recorded process does not match the classroom server.' }
    Stop-Process -Id ([int]$saved.ProcessId) -ErrorAction Stop
}
Write-Output 'Local classroom stopped. Progress and access settings are preserved.'

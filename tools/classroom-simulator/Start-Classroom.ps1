param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$sourceRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$dataRoot = Join-Path $sourceRoot 'Local Classroom Data'
$null = New-Item -ItemType Directory -Path $dataRoot -Force
$configPath = Join-Path $dataRoot 'Access Settings.json'
function New-PrivateCode {
    $bytes = New-Object byte[] 32
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($bytes) } finally { $random.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
}
if (-not (Test-Path -LiteralPath $configPath)) {
    $settings = @{
        port = 38431
        store = 'sqlite'
        dataFile = Join-Path $dataRoot 'Classroom Progress.db'
        secret = New-PrivateCode
        learnerCode = New-PrivateCode
        reviewerCode = New-PrivateCode
        owner = 'learner'
    }
    $settings | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding utf8NoBOM
}
$settings = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
$nodePath = (Get-Command node -ErrorAction Stop).Source
$version = & $nodePath --version
if ([int]($version.TrimStart('v').Split('.')[0]) -lt 24) { throw 'This pilot needs Node 24 or newer. It does not install anything automatically.' }
$pidPath = Join-Path $dataRoot 'Running Classroom.json'
$running = $null
if (Test-Path -LiteralPath $pidPath) {
    $saved = Get-Content -LiteralPath $pidPath -Raw | ConvertFrom-Json
    $candidate = Get-CimInstance Win32_Process -Filter ("ProcessId = " + [int]$saved.ProcessId) -ErrorAction SilentlyContinue
    if ($candidate -and $candidate.CommandLine -and $candidate.CommandLine.Contains((Join-Path $sourceRoot 'classroom-server.mjs'))) { $running = $candidate }
}
if (-not $running) {
    $arguments = @('"' + (Join-Path $sourceRoot 'classroom-server.mjs') + '"', '--config', '"' + $configPath + '"')
    $process = Start-Process -FilePath $nodePath -ArgumentList $arguments -WorkingDirectory $sourceRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $dataRoot 'Server Output.log') -RedirectStandardError (Join-Path $dataRoot 'Server Errors.log') -PassThru
    @{ ProcessId = $process.Id; Source = $sourceRoot; Started = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath $pidPath -Encoding utf8NoBOM
}
$url = 'http://127.0.0.1:' + $settings.port + '/progress'
Write-Output ('Classroom address: ' + $url)
Write-Output ('Your private learnerCode and reviewerCode are in: ' + $configPath)
Write-Output 'Keep that file private. Use the learner code for study and the separate reviewer code only for an observed practical review.'
if (-not $NoBrowser) { Start-Process $url }

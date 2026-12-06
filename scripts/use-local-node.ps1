$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$nodeFolder = Get-ChildItem -LiteralPath (Join-Path $projectRoot '.tools') -Directory -Filter 'node-v22.*-win-x64' |
    Sort-Object Name -Descending |
    Select-Object -First 1
if (-not $nodeFolder) {
    throw 'Node.js local introuvable. Installez Node.js 22 ou décompressez sa version portable dans .tools/.'
}
$projectNpmFolder = Join-Path $projectRoot '.tools/npm-project'
if (Test-Path -LiteralPath (Join-Path $projectNpmFolder 'npm.cmd')) {
    $env:PATH = "$projectNpmFolder;$($nodeFolder.FullName);$env:PATH"
} else {
    $env:PATH = "$($nodeFolder.FullName);$env:PATH"
}
Write-Host 'Node.js local activé pour ce terminal. Utilisez npm.cmd pour les commandes npm.'

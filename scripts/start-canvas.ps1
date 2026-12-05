[CmdletBinding()]
param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'local-workbench.ps1') -Action Start
if (-not $NoBrowser) { Start-Process 'http://localhost:3143' }

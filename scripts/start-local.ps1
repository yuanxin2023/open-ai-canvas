[CmdletBinding()]
param()
& (Join-Path $PSScriptRoot 'local-workbench.ps1') -Action Start

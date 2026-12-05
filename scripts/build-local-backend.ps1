$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$target = Join-Path $repoRoot '.local/cache/air/server.exe'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
$manifestText = & node (Join-Path $PSScriptRoot 'workbench-snapshot.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Cannot fingerprint the backend source.' }
$manifest = $manifestText | ConvertFrom-Json
$manifestText | Set-Content -LiteralPath (Join-Path $repoRoot '.local/workbench/backend-source.json') -Encoding utf8
$commit = $manifest.commit
$version = $manifest.version
$buildTime = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
$flags = "-X infinite-canvas/backend/internal/buildinfo.Version=$version -X infinite-canvas/backend/internal/buildinfo.Commit=$commit -X infinite-canvas/backend/internal/buildinfo.BuildTime=$buildTime"
Push-Location (Join-Path $repoRoot 'backend')
try {
    & go build -trimpath -ldflags $flags -o $target ./cmd/server
    if ($LASTEXITCODE -ne 0) { throw 'Backend compilation failed; see the backend log.' }
} finally { Pop-Location }

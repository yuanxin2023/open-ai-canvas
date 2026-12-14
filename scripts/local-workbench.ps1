[CmdletBinding()]
param(
    [ValidateSet('Start', 'Stop', 'Status', 'Infra', 'Migrate', 'Test', 'TestStop', 'RunBackend', 'RunWeb')]
    [string]$Action = 'Start'
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$stateDir = Join-Path $repoRoot '.local/workbench'
$configPath = Join-Path $stateDir 'dev.env'
$statePath = Join-Path $stateDir 'processes.json'
$testConfig = Join-Path $stateDir 'test.env'
$logDir = Join-Path $repoRoot '.local/logs'

function Read-WorkbenchConfig([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { throw "Missing configuration: $Path. Follow the local development guide; no empty database will be created." }
    $result = @{}
    foreach ($line in (Get-Content -LiteralPath $Path)) {
        if ($line -match '^([A-Z][A-Z0-9_]*)=(.*)$') { $result[$Matches[1]] = $Matches[2] }
    }
    return $result
}

function Invoke-WorkbenchCompose([string[]]$Arguments, [switch]$Test) {
    $compose = @('compose', '--project-directory', $repoRoot)
    $configuration = Read-WorkbenchConfig $(if ($Test) { $testConfig } else { $configPath })
    if ($Test) {
        $frozenSource = $configuration.WORKBENCH_SOURCE
        if (-not (Test-Path -LiteralPath (Join-Path $frozenSource 'workbench-source-manifest.json'))) { throw 'The frozen test source is missing; refusing to use a different source tree.' }
        $compose += @('--project-name', 'open-ai-canvas-test', '--env-file', $testConfig,
            '-f', (Join-Path $frozenSource 'docker-compose.deploy.yml'),
            '-f', (Join-Path $frozenSource 'docker-compose.build.yml'),
            '-f', (Join-Path $frozenSource 'docker-compose.test.yml'))
    } else {
        $compose += @('--project-name', 'open-ai-canvas-dev', '--env-file', $configPath,
            '-f', (Join-Path $repoRoot 'docker-compose.infra.yml'))
    }
    $previousEnvironment = @{}
    try {
        # Compose gives process variables precedence over --env-file; scope the selected environment explicitly.
        foreach ($key in $configuration.Keys) {
            $previousEnvironment[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
            [Environment]::SetEnvironmentVariable($key, $configuration[$key], 'Process')
        }
        & docker @compose @Arguments
        if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed ($LASTEXITCODE). See the command output." }
    } finally {
        foreach ($key in $previousEnvironment.Keys) { [Environment]::SetEnvironmentVariable($key, $previousEnvironment[$key], 'Process') }
    }
}

function Import-WorkbenchEnvironment {
    $config = Read-WorkbenchConfig $configPath
    foreach ($key in @('CANVAS_DATABASE_DRIVER', 'DATABASE_URL', 'REDIS_URL', 'POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB')) {
        if ([string]::IsNullOrWhiteSpace($config[$key])) { throw "Required setting is missing: $key" }
    }
    if ($config.CANVAS_DATABASE_DRIVER -ne 'postgres') { throw 'Daily development requires the preserved PostgreSQL database.' }
    foreach ($key in $config.Keys) { [Environment]::SetEnvironmentVariable($key, $config[$key], 'Process') }
    $env:CANVAS_BACKEND_DATA_DIR = Join-Path $repoRoot '.local/project-workbench-debug'
    if (-not (Test-Path -LiteralPath (Join-Path $env:CANVAS_BACKEND_DATA_DIR '.settings-key'))) { throw 'The restored application data or settings key is missing.' }
    $env:CANVAS_BACKEND_ADDR = '127.0.0.1:8143'
    $env:CANVAS_AUTO_MIGRATE = 'false'
    $env:CANVAS_CORS_ORIGINS = 'http://localhost:3143'
    $env:VITE_API_PROXY_TARGET = 'http://127.0.0.1:8143'
    $env:YINGCE_AGENT_URL = ''
    $env:YINGCE_AGENT_TOKEN = ''
    $env:CANVAS_PI_RUNTIME_DIR = Join-Path $repoRoot 'backend/agent-runtime/pi'
    $env:CANVAS_UPDATER_TOKEN = ''
    $manifestText = & node (Join-Path $PSScriptRoot 'workbench-snapshot.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'Cannot fingerprint the development source.' }
    $manifest = $manifestText | ConvertFrom-Json
    # The supervisor writes the shared manifest before starting both child processes.
    if ($Action -notin @('RunBackend', 'RunWeb')) {
        $manifestText | Set-Content -LiteralPath (Join-Path $stateDir 'native-source.json') -Encoding utf8
    }
    $env:CANVAS_BUILD_VERSION = $manifest.version
    $env:CANVAS_BUILD_COMMIT = $manifest.commit
    $env:CANVAS_BUILD_TIME = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    $env:GOCACHE = Join-Path $repoRoot '.local/cache/go-build'
    $env:GOMODCACHE = Join-Path $repoRoot '.local/cache/go-mod'
    $env:CGO_ENABLED = '1'
    $gcc = Join-Path $repoRoot '.local/tools/w64devkit/bin/gcc.exe'
    if (-not (Test-Path -LiteralPath $gcc)) { throw 'The Windows C compiler is missing from .local/tools/w64devkit/bin.' }
    $env:CC = $gcc
    $env:Path = (Join-Path $repoRoot '.local/tools/ffmpeg') + ';' + (Split-Path -Parent $gcc) + ';' + $env:Path
    . (Join-Path $PSScriptRoot 'windows-proxy.ps1')
    Import-CanvasWindowsProxy
}

function Get-ManagedProcess($Record) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($Record.Id)" -ErrorAction SilentlyContinue
    $expectedTicks = if ($Record.CreatedTicks) { [long]$Record.CreatedTicks } elseif ($Record.Created -is [DateTime]) { $Record.Created.ToUniversalTime().Ticks } else { [DateTimeOffset]::Parse($Record.Created).UtcDateTime.Ticks }
    if ($process -and $process.CommandLine -like '*local-workbench.ps1*' -and
        $process.CommandLine -like "*$repoRoot*" -and
        $process.CreationDate.ToUniversalTime().Ticks -eq $expectedTicks) { return $process }
    return $null
}

function Stop-Workbench {
    if (-not (Test-Path -LiteralPath $statePath)) { return }
    $records = @(Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json)
    foreach ($record in $records) {
        if (Get-ManagedProcess $record) {
            # The verified supervisor owns this process tree; never stop by port or executable name.
            & taskkill.exe /PID $record.Id /T /F | Out-Null
            if ($LASTEXITCODE -ne 0 -and (Get-ManagedProcess $record)) { throw "Could not stop $($record.Role)." }
        }
    }
    Remove-Item -LiteralPath $statePath
}

function Test-FreePort([int]$Port) {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    try { $listener.Start() } catch { throw "Port $Port is occupied. No existing process was stopped." } finally { $listener.Stop() }
}

function Wait-WorkbenchReady([string]$Url, [int]$Seconds = 180) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $response = Invoke-RestMethod -Uri $Url -TimeoutSec 3
            if ($response.code -eq 0 -and $response.data.ready) { return $response.data }
        } catch { }
        Start-Sleep -Seconds 2
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Application did not become ready: $Url. Check .local/logs; no old environment was removed."
}

if ($Action -eq 'RunBackend' -or $Action -eq 'RunWeb') {
    Import-WorkbenchEnvironment
    if ($Action -eq 'RunBackend') {
        Set-Location -LiteralPath (Join-Path $repoRoot 'backend')
        & (Join-Path $repoRoot '.local/bin/air.exe') -c .air.windows.toml
    } else {
        Set-Location -LiteralPath (Join-Path $repoRoot 'web')
        $webBindHost = if ([string]::IsNullOrWhiteSpace($env:WORKBENCH_WEB_HOST)) { '127.0.0.1' } else { $env:WORKBENCH_WEB_HOST }
        & bun run dev --host $webBindHost --port 3143 --strictPort
    }
    exit $LASTEXITCODE
}

if ($Action -eq 'Stop') { Stop-Workbench; Write-Host 'Development processes stopped. PostgreSQL and Redis remain available.'; exit }
if ($Action -eq 'TestStop') { Invoke-WorkbenchCompose -Test -Arguments @('down', '--remove-orphans'); exit }
if ($Action -eq 'Status') {
    if (Test-Path -LiteralPath $statePath) {
        foreach ($record in @(Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json)) {
            Write-Host ("{0}: PID {1}, managed process running = {2}" -f $record.Role, $record.Id, [bool](Get-ManagedProcess $record))
        }
    }
    Invoke-WorkbenchCompose -Arguments @('ps')
    try { Invoke-RestMethod 'http://localhost:3143/api/health/ready' -TimeoutSec 5 | ConvertTo-Json -Depth 6 } catch { Write-Host 'Development application is not ready.' }
    exit
}

Import-WorkbenchEnvironment
New-Item -ItemType Directory -Force -Path $stateDir, $logDir | Out-Null
if ($Action -eq 'Migrate') {
    Push-Location (Join-Path $repoRoot 'backend')
    try {
        & go run ./cmd/migrate-schema up
        if ($LASTEXITCODE -ne 0) { throw 'Explicit database migration failed.' }
        & go run ./cmd/migrate-schema verify
        if ($LASTEXITCODE -ne 0) { throw 'Database schema verification failed.' }
    } finally { Pop-Location }
    exit
}

if ($Action -eq 'Start' -or $Action -eq 'Infra') {
    Invoke-WorkbenchCompose -Arguments @('up', '-d', '--wait', '--wait-timeout', '600')
    if ($Action -eq 'Infra') { exit }
    if (Test-Path -LiteralPath $statePath) {
        $records = @(Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json)
        if (@($records | Where-Object { Get-ManagedProcess $_ }).Count -eq 2) {
            Wait-WorkbenchReady 'http://localhost:3143/api/health/ready' | Out-Null
            Write-Host 'Development environment is already running: http://localhost:3143'
            exit
        }
        Stop-Workbench
    }
    Test-FreePort 3143
    Test-FreePort 8143
    foreach ($requiredPath in @('web/node_modules/vite/bin/vite.js', 'backend/agent-runtime/pi/node_modules', '.local/bin/air.exe')) {
        if (-not (Test-Path -LiteralPath (Join-Path $repoRoot $requiredPath))) { throw "Missing development dependency: $requiredPath. Install from the documented lockfiles first." }
    }
    $shell = (Get-Process -Id $PID).Path
    $records = @()
    try {
        foreach ($role in @('Backend', 'Web')) {
            $child = Start-Process -FilePath $shell -WindowStyle Hidden -PassThru -WorkingDirectory $repoRoot `
                -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-Action', "Run$role") `
                -RedirectStandardOutput (Join-Path $logDir "$role.stdout.log") -RedirectStandardError (Join-Path $logDir "$role.stderr.log")
            $created = (Get-CimInstance Win32_Process -Filter "ProcessId=$($child.Id)").CreationDate.ToUniversalTime()
            $records += [PSCustomObject]@{ Role = $role; Id = $child.Id; Created = $created.ToString('o'); CreatedTicks = $created.Ticks.ToString() }
            $records | ConvertTo-Json -AsArray | Set-Content -LiteralPath $statePath -Encoding utf8
        }
        Wait-WorkbenchReady 'http://localhost:3143/api/health/ready' | Out-Null
        Write-Host 'Development ready: http://localhost:3143 (frontend HMR, backend automatic rebuild).'
    } catch { Stop-Workbench; throw }
    exit
}

if ($Action -eq 'Test') {
    Test-FreePort 3144
    $testDirectory = Join-Path $repoRoot '.local/docker-test'
    New-Item -ItemType Directory -Force -Path $testDirectory | Out-Null
    $account = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    & icacls $testDirectory /inheritance:r /grant:r "${account}:(OI)(CI)F" /grant:r 'SYSTEM:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not restrict access to the private test data.' }
    if (Test-Path -LiteralPath $testConfig) {
        Invoke-WorkbenchCompose -Test -Arguments @('down', '--volumes', '--remove-orphans')
        $previous = Read-WorkbenchConfig $testConfig
        foreach ($entry in @(
            @{ Path = $previous.WORKBENCH_SOURCE; Parent = '.local/docker-test/source' },
            @{ Path = (Split-Path -Parent $previous.WORKBENCH_TEST_DATA); Parent = '.local/docker-test/runs' }
        )) {
            $target = [IO.Path]::GetFullPath($entry.Path)
            $allowed = [IO.Path]::GetFullPath((Join-Path $repoRoot $entry.Parent)).TrimEnd('\') + '\'
            if (-not $target.StartsWith($allowed, [StringComparison]::OrdinalIgnoreCase)) { throw 'Previous test artifacts are outside the disposable test directory.' }
            if (Test-Path -LiteralPath $target) {
                if ((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing to remove a redirected test directory.' }
                Remove-Item -LiteralPath $target -Recurse -Force
            }
        }
    }
    Write-Host 'Freezing the current source and checking its content fingerprint...'
    $manifestText = & node (Join-Path $PSScriptRoot 'workbench-snapshot.mjs') --copy
    if ($LASTEXITCODE -ne 0) { throw 'Source snapshot failed.' }
    $manifest = $manifestText | ConvertFrom-Json
    $buildTime = ([DateTimeOffset]$manifest.builtAt).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    $testRoot = Join-Path $repoRoot ('.local/docker-test/runs/' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'))
    $testData = Join-Path $testRoot 'data'
    New-Item -ItemType Directory -Force -Path $testData | Out-Null
    $manifestText | Set-Content -LiteralPath (Join-Path $testRoot 'source.json') -Encoding utf8
    Write-Host 'Copying application files to the isolated test directory...'
    & robocopy $env:CANVAS_BACKEND_DATA_DIR $testData /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /NFL /NDL /NP /NJH /NJS
    if ($LASTEXITCODE -ge 8) { throw 'Could not copy resources to the isolated test environment.' }
    $dev = Read-WorkbenchConfig $configPath
    $dailyPostgres = (& docker ps -q --filter 'label=com.docker.compose.project=open-ai-canvas-dev' --filter 'label=com.docker.compose.service=postgres').Trim()
    if (-not $dailyPostgres) { throw 'The daily PostgreSQL container is not running.' }
    & docker exec $dailyPostgres pg_dump -U $dev.POSTGRES_USER -d $dev.POSTGRES_DB -Fc -f /tmp/workbench-test.dump
    if ($LASTEXITCODE -ne 0) { throw 'Database snapshot failed.' }
    $dumpPath = Join-Path $testRoot 'database.dump'
    & docker cp "${dailyPostgres}:/tmp/workbench-test.dump" $dumpPath
    if ($LASTEXITCODE -ne 0) { throw 'Could not export the database snapshot.' }
    $password = [Guid]::NewGuid().ToString('N')
    $token = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
    $imageTag = $manifest.hash.Substring(0, 12)
    @(
        'POSTGRES_USER=canvas_test', "POSTGRES_PASSWORD=$password", 'POSTGRES_DB=canvas_test',
        "DATABASE_URL=postgres://canvas_test:${password}@postgres:5432/canvas_test?sslmode=disable",
        'REDIS_URL=redis://redis:6379/0', "YINGCE_AGENT_TOKEN=$token",
        "CANVAS_BACKEND_IMAGE=open-ai-canvas-backend:test-$imageTag", "CANVAS_WEB_IMAGE=open-ai-canvas-web:test-$imageTag",
        "CANVAS_YINGCE_AGENT_IMAGE=open-ai-canvas-yingce-agent:test-$imageTag",
        "CANVAS_BUILD_VERSION=$($manifest.version)", "CANVAS_BUILD_COMMIT=$($manifest.commit)", "CANVAS_BUILD_TIME=$buildTime",
        "WORKBENCH_SOURCE=$($manifest.source.Replace('\', '/'))", "WORKBENCH_TEST_DATA=$($testData.Replace('\', '/'))",
        'CANVAS_CORS_ORIGINS=http://localhost:3144', 'CANVAS_PUBLIC_BASE_URL=http://web:3000',
        'CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS=web', 'CANVAS_UPDATER_TOKEN=', 'CANVAS_HTTP_PORT=3144'
    ) | Set-Content -LiteralPath $testConfig -Encoding utf8
    Invoke-WorkbenchCompose -Test -Arguments @('config', '--quiet')
    Write-Host 'Building matching Web, Backend, migration and Agent images...'
    Invoke-WorkbenchCompose -Test -Arguments @('build')
    # Windows copies can retain Linux root ownership; adjust only the disposable test copy.
    $testImage = (Read-WorkbenchConfig $testConfig).CANVAS_BACKEND_IMAGE
    & docker run --rm --network none --user 0 --entrypoint sh --mount "type=bind,source=$testData,target=/data" $testImage -c 'chown -R app:app /data && chmod -R u+rwX,go-rwx /data'
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare isolated resource permissions.' }
    Invoke-WorkbenchCompose -Test -Arguments @('up', '-d', '--wait', '--wait-timeout', '600', 'postgres', 'redis')
    $testPostgres = (& docker ps -q --filter 'label=com.docker.compose.project=open-ai-canvas-test' --filter 'label=com.docker.compose.service=postgres').Trim()
    & docker cp $dumpPath "${testPostgres}:/tmp/workbench-test.dump"
    if ($LASTEXITCODE -ne 0) { throw 'Could not transfer the test database dump.' }
    Write-Host 'Restoring the database snapshot into isolated PostgreSQL...'
    & docker exec $testPostgres pg_restore -U canvas_test -d canvas_test --no-owner --no-acl --single-transaction --exit-on-error /tmp/workbench-test.dump
    if ($LASTEXITCODE -ne 0) { throw 'Test database restore failed.' }
    Invoke-WorkbenchCompose -Test -Arguments @('up', '-d', '--wait')
    Wait-WorkbenchReady 'http://localhost:3144/api/health/ready' | Out-Null
    Write-Host 'Isolated Docker test ready: http://localhost:3144. Runtime network has no internet access. Use TestStop after acceptance.'
}

function Get-CanvasPreviewContext {
    param(
        [Parameter(Mandatory = $true)]
        [string]$RepoRoot,

        [string]$ComposeFile = $env:CANVAS_PREVIEW_COMPOSE_FILE,

        [string]$ProjectName = $env:CANVAS_PREVIEW_PROJECT_NAME
    )

    if ([string]::IsNullOrWhiteSpace($ComposeFile)) {
        $localDirectory = Join-Path $RepoRoot ".local"
        $localPreviews = @(Get-ChildItem -LiteralPath $localDirectory -Filter "preview-*.compose.yml" -File -ErrorAction SilentlyContinue)
        if ($localPreviews.Count -gt 1) {
            throw "Multiple local preview configurations were found. Set CANVAS_PREVIEW_COMPOSE_FILE to select one explicitly."
        }
        if ($localPreviews.Count -eq 1) {
            $ComposeFile = $localPreviews[0].FullName
        }
    }

    if ([string]::IsNullOrWhiteSpace($ComposeFile)) {
        return $null
    }
    if (-not (Test-Path -LiteralPath $ComposeFile -PathType Leaf)) {
        throw "Preview Compose file was not found: $ComposeFile"
    }

    $ComposeFile = (Resolve-Path -LiteralPath $ComposeFile).Path
    $environmentName = if ([IO.Path]::GetFileName($ComposeFile) -like "preview-*.compose.yml") {
        [IO.Path]::GetFileName($ComposeFile) -replace '\.compose\.yml$', '.env'
    } else {
        "preview.env"
    }
    $environmentFile = Join-Path (Split-Path -Parent $ComposeFile) $environmentName
    if (-not (Test-Path -LiteralPath $environmentFile)) {
        throw "Preview environment file was not found: $environmentFile"
    }

    return [pscustomobject]@{
        ComposeFile = $ComposeFile
        EnvironmentFile = $environmentFile
        ProjectName = $ProjectName
    }
}

function Assert-CanvasDockerReady {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "Docker was not found. Start Docker Desktop and try again."
    }

    & docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        throw "Docker is not ready. Start Docker Desktop and try again."
    }
}

function Invoke-CanvasPreviewCompose {
    param(
        [Parameter(Mandatory = $true)]
        [psobject]$Context,

        [Parameter(Mandatory = $true)]
        [string[]]$Arguments,

        [switch]$CaptureOutput
    )

    $dockerArguments = @(
        "compose",
        "--env-file", $Context.EnvironmentFile,
        "--file", $Context.ComposeFile
    )
    if (-not [string]::IsNullOrWhiteSpace($Context.ProjectName)) {
        $dockerArguments += @("--project-name", $Context.ProjectName)
    }
    $dockerArguments += $Arguments

    if ($CaptureOutput) {
        $output = & docker @dockerArguments
        if ($LASTEXITCODE -ne 0) {
            throw "Docker Compose failed with exit code $LASTEXITCODE."
        }
        return $output
    }

    & docker @dockerArguments
    if ($LASTEXITCODE -ne 0) {
        throw "Docker Compose failed with exit code $LASTEXITCODE."
    }
}

function Get-CanvasPreviewUrl {
    param(
        [Parameter(Mandatory = $true)]
        [psobject]$Context
    )

    $configText = Invoke-CanvasPreviewCompose -Context $Context -Arguments @("config", "--format", "json") -CaptureOutput
    $config = ($configText -join [Environment]::NewLine) | ConvertFrom-Json
    $webPort = @($config.services.web.ports | Where-Object { $_.target -eq 3000 } | Select-Object -First 1)
    if (-not $webPort.Count -or [string]::IsNullOrWhiteSpace([string]$webPort[0].published)) {
        throw "The preview Compose file does not publish the web service port 3000."
    }

    $hostName = if ($webPort[0].host_ip -in @("0.0.0.0", "::", "")) { "localhost" } else { $webPort[0].host_ip }
    return "http://${hostName}:$($webPort[0].published)"
}

function Test-CanvasHealth {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Url
    )

    try {
        $response = Invoke-RestMethod -Uri $Url -TimeoutSec 5
        return $response.code -eq 0 -and $response.data.ready -eq $true -and $response.data.schema.ready -eq $true
    } catch {
        return $false
    }
}

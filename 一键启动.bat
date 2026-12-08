@echo off
setlocal

set "PROJECT_ROOT=%~dp0"
set "START_SCRIPT=%PROJECT_ROOT%scripts\start-canvas.ps1"
set "POWERSHELL_EXE=%ProgramFiles%\PowerShell\7\pwsh.exe"
if not exist "%POWERSHELL_EXE%" (
    for /f "delims=" %%P in ('where.exe pwsh.exe 2^>nul') do if not exist "%POWERSHELL_EXE%" set "POWERSHELL_EXE=%%P"
)
if not exist "%POWERSHELL_EXE%" set "POWERSHELL_EXE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe"

if not exist "%START_SCRIPT%" (
    echo [ERROR] Startup script not found: "%START_SCRIPT%"
    pause
    exit /b 1
)

if not exist "%POWERSHELL_EXE%" (
    echo [ERROR] PowerShell 7 not found. Install PowerShell 7 or add pwsh.exe to PATH.
    pause
    exit /b 1
)

echo Starting AI Canvas...
set "START_ARGS="
if /I "%~1"=="--no-browser" set "START_ARGS=-NoBrowser"
"%POWERSHELL_EXE%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%START_SCRIPT%" %START_ARGS%

if errorlevel 1 (
    echo.
    echo [ERROR] Startup failed. Review the message above.
    pause
    exit /b 1
)

endlocal
exit /b 0

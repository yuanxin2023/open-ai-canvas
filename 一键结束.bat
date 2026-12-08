@echo off
setlocal
cd /d "%~dp0"
set "NO_PAUSE=0"
if /I "%~1"=="--no-pause" set "NO_PAUSE=1"

set "POWERSHELL_EXE=%ProgramFiles%\PowerShell\7\pwsh.exe"
if not exist "%POWERSHELL_EXE%" (
    for /f "delims=" %%P in ('where.exe pwsh.exe 2^>nul') do if not exist "%POWERSHELL_EXE%" set "POWERSHELL_EXE=%%P"
)
if not exist "%POWERSHELL_EXE%" set "POWERSHELL_EXE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe"
if not exist "%POWERSHELL_EXE%" (
    echo [ERROR] PowerShell 7 not found. Install PowerShell 7 or add pwsh.exe to PATH.
    if "%NO_PAUSE%"=="0" pause
    exit /b 1
)

"%POWERSHELL_EXE%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-canvas.ps1"
set "exit_code=%errorlevel%"

if not "%exit_code%"=="0" (
    echo.
    echo Failed to stop open-ai-canvas. See the error above.
    if "%NO_PAUSE%"=="0" pause
    exit /b %exit_code%
)

echo.
echo open-ai-canvas stopped successfully.
if "%NO_PAUSE%"=="0" pause
exit /b 0

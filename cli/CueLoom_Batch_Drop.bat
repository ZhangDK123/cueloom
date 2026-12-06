@echo off
chcp 65001 >nul
setlocal
echo ========================================================
echo   CueLoom Batch Pro - Drag ^& Drop Subtitle Batch Fixer
echo ========================================================
if "%~1"=="" (
  echo.
  echo Usage: Drag and drop any .srt/.vtt/.ass file OR a folder onto this .bat file!
  echo Or run: python cli\cueloom_cli.py fix "path\to\folder" --out "output" --preset tiktok --format ass
  echo.
  pause
  exit /b 1
)

set "INPUT=%~1"
set "OUTDIR=%~dp1cueloom_cleaned"
set "SCRIPT_DIR=%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python 3 is not in PATH. Please install Python 3.10+ from python.org.
  pause
  exit /b 1
)

echo Input : %INPUT%
echo Output: %OUTDIR%
echo.
python "%SCRIPT_DIR%cueloom_cli.py" fix "%INPUT%" --out "%OUTDIR%" --preset youtube --format srt --strip-sdh --strip-fillers --report "%OUTDIR%\qc_report.json"
echo.
echo Done! Cleaned files and qc_report.json saved to:
echo %OUTDIR%
pause

@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8

rem Prefer the Python 3.11 interpreter that has mediapipe installed; fall back to python on PATH.
set "WENHE_PY=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if not exist "%WENHE_PY%" set "WENHE_PY=python"

echo Starting WenHe home server with "%WENHE_PY%" ...
"%WENHE_PY%" -m server %*
pause

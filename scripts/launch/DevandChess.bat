@echo off
setlocal
chcp 65001 >nul 2>&1
title DevandChess
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0DevandChess.ps1" %*
if errorlevel 1 (
    echo.
    echo [DevandChess] Startup failed. Press any key to close...
    pause >nul
)
endlocal

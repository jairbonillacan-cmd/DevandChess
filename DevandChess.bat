@echo off
setlocal
chcp 65001 >nul 2>&1
title DevandChess - Entorno Local-First de Maestria en Ajedrez
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0DevandChess.ps1" %*
if errorlevel 1 (
    echo.
    echo [DevandChess] Ocurrio un problema al iniciar. Presiona una tecla para cerrar...
    pause >nul
)
endlocal

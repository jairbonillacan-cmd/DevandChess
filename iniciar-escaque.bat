@echo off
setlocal
chcp 65001 >nul 2>&1
title Escaque - Entorno de Maestria en Ajedrez
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-escaque.ps1" %*
if errorlevel 1 (
    echo.
    echo [Escaque] Ocurrio un problema al iniciar. Presiona una tecla para cerrar...
    pause >nul
)
endlocal

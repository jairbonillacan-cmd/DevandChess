param(
    [switch]$WebOnly,
    [switch]$NativeOnly,
    [switch]$SkipBuild,
    [int]$Port = 3141
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$ApiHost = '127.0.0.1'
$Url = "http://${ApiHost}:${Port}"
$HealthUrl = "$Url/api/health"

function Add-PathIfPresent {
    param([string]$DirPath)
    if (-not $DirPath -or -not (Test-Path -LiteralPath $DirPath)) {
        return
    }
    $existing = $env:PATH -split ';' | Where-Object { $_ } | ForEach-Object { $_.TrimEnd('\').ToLowerInvariant() }
    $normalized = $DirPath.TrimEnd('\').ToLowerInvariant()
    if ($existing -notcontains $normalized) {
        $env:PATH = "$DirPath;$env:PATH"
    }
}

function Write-CheckLine {
    param(
        [string]$Label,
        [bool]$Ok,
        [string]$Detail
    )
    if ($Ok) {
        Write-Host ("  [OK]    {0,-22} {1}" -f $Label, $Detail) -ForegroundColor Green
    } else {
        Write-Host ("  [AVISO] {0,-22} {1}" -f $Label, $Detail) -ForegroundColor Yellow
    }
}

function Test-EscaqueHealth {
    param([string]$Endpoint)
    try {
        $resp = Invoke-WebRequest -Uri $Endpoint -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
        return ($resp.StatusCode -eq 200)
    } catch {
        return $false
    }
}

function Find-ElectrobunLauncher {
    param([string]$ProjectRoot)
    $desktopBuild = Join-Path $ProjectRoot 'apps\desktop\build'
    if (-not (Test-Path -LiteralPath $desktopBuild)) {
        return $null
    }

    $preferred = @(
        (Join-Path $desktopBuild 'stable-win-x64\Escaque\bin\launcher.exe'),
        (Join-Path $desktopBuild 'canary-win-x64\Escaque-canary\bin\launcher.exe'),
        (Join-Path $desktopBuild 'dev-win-x64\Escaque-dev\bin\launcher.exe')
    )
    foreach ($candidate in $preferred) {
        if (Test-Path -LiteralPath $candidate) {
            return $candidate
        }
    }

    $discovered = Get-ChildItem -Path $desktopBuild -Filter 'launcher.exe' -Recurse -File -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($discovered) {
        return $discovered.FullName
    }
    return $null
}

function Find-BloodBinary {
    param([string]$ProjectRoot)
    $candidates = @(
        (Join-Path $ProjectRoot 'core\escaque-blood\bin\escaque-blood.exe'),
        (Join-Path $ProjectRoot 'core\escaque-blood\target\release\escaque-blood.exe'),
        (Join-Path $ProjectRoot 'core\escaque-blood\build\escaque-blood.exe'),
        (Join-Path $ProjectRoot 'core\escaque-blood\escaque-blood.exe')
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) {
            return $candidate
        }
    }
    return $null
}

function Resolve-ApiLaunchSpec {
    param([string]$ProjectRoot)
    $apiDir = Join-Path $ProjectRoot 'apps\api'
    $distEntry = Join-Path $apiDir 'dist\index.js'
    $srcEntry = Join-Path $apiDir 'src\index.ts'
    $pkgPath = Join-Path $apiDir 'package.json'

    $prefersNode = $false
    if (Test-Path -LiteralPath $pkgPath) {
        try {
            $pkg = Get-Content -LiteralPath $pkgPath -Raw | ConvertFrom-Json
            $startCmd = ''
            if ($pkg.scripts -and $pkg.scripts.start) {
                $startCmd = [string]$pkg.scripts.start
            } elseif ($pkg.scripts -and $pkg.scripts.dev) {
                $startCmd = [string]$pkg.scripts.dev
            }
            if ($startCmd -match '^\s*node\b') {
                $prefersNode = $true
            }
        } catch {}
    }

    $bunCmd = Get-Command 'bun' -ErrorAction SilentlyContinue
    $nodeCmd = Get-Command 'node' -ErrorAction SilentlyContinue

    if ($prefersNode -and $nodeCmd) {
        if (Test-Path -LiteralPath $distEntry) {
            return @{ FilePath = $nodeCmd.Source; Arguments = "`"$distEntry`""; Runtime = 'node' }
        }
        if (Test-Path -LiteralPath $srcEntry) {
            return @{ FilePath = $nodeCmd.Source; Arguments = "--experimental-strip-types `"$srcEntry`""; Runtime = 'node' }
        }
    }

    if ($bunCmd) {
        if (Test-Path -LiteralPath $distEntry) {
            return @{ FilePath = $bunCmd.Source; Arguments = "run `"$distEntry`""; Runtime = 'bun' }
        }
        if (Test-Path -LiteralPath $srcEntry) {
            return @{ FilePath = $bunCmd.Source; Arguments = "run `"$srcEntry`""; Runtime = 'bun' }
        }
    }

    if ($nodeCmd) {
        if (Test-Path -LiteralPath $distEntry) {
            return @{ FilePath = $nodeCmd.Source; Arguments = "`"$distEntry`""; Runtime = 'node' }
        }
        if (Test-Path -LiteralPath $srcEntry) {
            return @{ FilePath = $nodeCmd.Source; Arguments = "--experimental-strip-types `"$srcEntry`""; Runtime = 'node' }
        }
    }

    return $null
}

# 1. Configurar PATH automatico para Bun y Blood
Add-PathIfPresent 'C:\Users\jairb\.bun\bin'
Add-PathIfPresent (Join-Path $env:USERPROFILE '.bun\bin')
Add-PathIfPresent (Join-Path $Root 'tools\blood\bin')

Write-Host ''
Write-Host '======================================================' -ForegroundColor DarkYellow
Write-Host '  ESCAQUE - Entorno Local de Maestria en Ajedrez' -ForegroundColor White
Write-Host '======================================================' -ForegroundColor DarkYellow
Write-Host ''

# 2. Verificacion de entorno, nucleo Blood, frontend, motores IA y datasets Parquet
$bunCmd = Get-Command 'bun' -ErrorAction SilentlyContinue
Write-CheckLine 'Bun runtime' ($null -ne $bunCmd) $(if ($bunCmd) { $bunCmd.Source } else { 'No encontrado en PATH ni en %USERPROFILE%\.bun\bin' })

$bloodBin = Find-BloodBinary -ProjectRoot $Root
$bloodCmdWrapper = Join-Path $Root 'tools\blood\blood.cmd'
$bloodProjectDir = Join-Path $Root 'core\escaque-blood'
if (-not $bloodBin -and -not $SkipBuild -and (Test-Path -LiteralPath $bloodCmdWrapper) -and (Test-Path -LiteralPath (Join-Path $bloodProjectDir 'package.blood'))) {
    Write-Host '  [INFO]  Compilando nucleo nativo Blood (core\escaque-blood)...' -ForegroundColor Cyan
    try {
        Push-Location $bloodProjectDir
        if (-not (Test-Path -LiteralPath 'bin')) {
            New-Item -ItemType Directory -Path 'bin' -Force | Out-Null
        }
        & $bloodCmdWrapper build escaque_blood.main --opt 1 -o 'bin\escaque-blood.exe'
    } catch {
        Write-Host "  [AVISO] No se pudo compilar Blood automaticamente; se usara ts-fallback. Detalle: $($_.Exception.Message)" -ForegroundColor Yellow
    } finally {
        Pop-Location
    }
    $bloodBin = Find-BloodBinary -ProjectRoot $Root
}
Write-CheckLine 'Nucleo Blood' ($null -ne $bloodBin) $(if ($bloodBin) { $bloodBin } else { 'No compilado (apps/api usara ts-fallback determinista)' })

$webIndex = Join-Path $Root 'apps\web\dist\index.html'
if (-not (Test-Path -LiteralPath $webIndex) -and -not $SkipBuild -and $bunCmd -and (Test-Path -LiteralPath (Join-Path $Root 'apps\web\package.json'))) {
    Write-Host '  [INFO]  Compilando interfaz SolidJS (apps\web)...' -ForegroundColor Cyan
    & $bunCmd.Source --cwd (Join-Path $Root 'apps\web') run build
    if ($LASTEXITCODE -ne 0) {
        Write-Host '  [AVISO] Fallo la compilacion automatica de apps\web.' -ForegroundColor Yellow
    }
}
Write-CheckLine 'Frontend SolidJS' (Test-Path -LiteralPath $webIndex) $(if (Test-Path -LiteralPath $webIndex) { 'apps\web\dist\index.html' } else { 'Falta apps\web\dist\index.html (ejecuta bun run build)' })

$sfExe = Get-ChildItem -Path (Join-Path $Root 'engines\stockfish') -Filter 'stockfish*.exe' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
Write-CheckLine 'Stockfish 19' ($null -ne $sfExe) $(if ($sfExe) { $sfExe.Name } else { 'No encontrado en engines\stockfish' })

$lc0Exe = Join-Path $Root 'engines\lc0\lc0.exe'
$lc0Net = Get-ChildItem -Path (Join-Path $Root 'engines\lc0') -Filter '*.pb.gz' -File -ErrorAction SilentlyContinue | Select-Object -First 1
$lc0Ready = (Test-Path -LiteralPath $lc0Exe) -and ($null -ne $lc0Net)
Write-CheckLine 'Lc0 DirectML GPU' $lc0Ready $(if ($lc0Ready) { "lc0.exe + $($lc0Net.Name)" } else { 'Falta lc0.exe o red .pb.gz en engines\lc0' })

$visionModel = Join-Path $Root 'engines\vision\modelo_cnn.onnx'
$visionClasses = Join-Path $Root 'engines\vision\classes_cnn.json'
$visionReady = (Test-Path -LiteralPath $visionModel) -and (Test-Path -LiteralPath $visionClasses)
Write-CheckLine 'ChessTal ONNX' $visionReady $(if ($visionReady) { 'modelo_cnn.onnx + classes_cnn.json' } else { 'Falta modelo ONNX en engines\vision' })

$puzzlesParquet = Join-Path $Root 'data\puzzles.parquet'
$ecoParquet = Join-Path $Root 'data\eco.parquet'
Write-CheckLine 'Dataset Puzzles' (Test-Path -LiteralPath $puzzlesParquet) $(if (Test-Path -LiteralPath $puzzlesParquet) { 'data\puzzles.parquet' } else { 'Falta data\puzzles.parquet' })
Write-CheckLine 'Dataset ECO' (Test-Path -LiteralPath $ecoParquet) $(if (Test-Path -LiteralPath $ecoParquet) { 'data\eco.parquet' } else { 'Falta data\eco.parquet' })

Write-Host ''

# 3. Intentar lanzar la app nativa de escritorio Electrobun (WebView2) si ya esta compilada
$env:ESCAQUE_ROOT = $Root
$env:ESCAQUE_HOST = $ApiHost
$env:ESCAQUE_PORT = "$Port"
$env:HOST = $ApiHost
$env:PORT = "$Port"

if (-not $WebOnly) {
    $electrobunLauncher = Find-ElectrobunLauncher -ProjectRoot $Root
    if (-not $electrobunLauncher -and $NativeOnly -and $bunCmd -and (Test-Path -LiteralPath (Join-Path $Root 'apps\desktop\package.json'))) {
        Write-Host 'Compilando ventana nativa Electrobun (WebView2)...' -ForegroundColor Cyan
        & $bunCmd.Source --cwd (Join-Path $Root 'apps\desktop') run build
        $electrobunLauncher = Find-ElectrobunLauncher -ProjectRoot $Root
    }

    if ($electrobunLauncher) {
        Write-Host "Iniciando Escaque en ventana nativa Electrobun (WebView2)..." -ForegroundColor Green
        Write-Host "  Binario: $electrobunLauncher" -ForegroundColor Gray
        Start-Process -FilePath $electrobunLauncher -WorkingDirectory $Root
        exit 0
    } elseif ($NativeOnly) {
        Write-Host 'No se encontro una compilacion de Electrobun en apps\desktop\build.' -ForegroundColor Red
        Write-Host 'Compila primero con: bun --cwd apps/desktop run build' -ForegroundColor Yellow
        exit 1
    }
}

# 4. Respaldo inteligente: levantar servidor local en 127.0.0.1:3141 y abrir ventana sin bordes (Edge App Mode)
if (-not (Test-EscaqueHealth -Endpoint $HealthUrl)) {
    $launchSpec = Resolve-ApiLaunchSpec -ProjectRoot $Root
    if (-not $launchSpec) {
        Write-Host 'No se encontro apps\api ni un runtime valido (bun o node) para iniciar el servidor.' -ForegroundColor Red
        exit 1
    }

    Write-Host "Iniciando servidor local Escaque ($($launchSpec.Runtime)) en $Url ..." -ForegroundColor Green
    $serverProc = Start-Process -FilePath $launchSpec.FilePath -ArgumentList $launchSpec.Arguments -WorkingDirectory $Root -WindowStyle Minimized -PassThru

    $ready = $false
    for ($i = 0; $i -lt 45; $i++) {
        if ($serverProc.HasExited) {
            Write-Host "El servidor Escaque termino prematuramente con codigo $($serverProc.ExitCode)." -ForegroundColor Red
            exit 1
        }
        Start-Sleep -Milliseconds 300
        if (Test-EscaqueHealth -Endpoint $HealthUrl) {
            $ready = $true
            break
        }
    }

    if (-not $ready) {
        Write-Host "No se pudo confirmar $HealthUrl tras 13.5 segundos. Revisa los logs del servidor." -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "Escaque ya esta activo en $Url" -ForegroundColor Green
}

# 5. Abrir en modo ventana de escritorio sin bordes (Edge App Mode -> Chrome App Mode -> Navegador por defecto)
$edgeCandidates = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
)
$edgeExe = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

$chromeCandidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$chromeExe = $chromeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if ($edgeExe) {
    Write-Host "Abriendo ventana de escritorio sin bordes (Microsoft Edge WebView App)..." -ForegroundColor Cyan
    Start-Process -FilePath $edgeExe -ArgumentList "--app=$Url", '--window-size=1440,900'
} elseif ($chromeExe) {
    Write-Host "Abriendo ventana de escritorio sin bordes (Chrome App)..." -ForegroundColor Cyan
    Start-Process -FilePath $chromeExe -ArgumentList "--app=$Url", '--window-size=1440,900'
} else {
    Write-Host "Abriendo Escaque en tu navegador predeterminado ($Url)..." -ForegroundColor Cyan
    Start-Process $Url
}

Write-Host 'Listo. Puedes cerrar esta consola cuando termines de entrenar.' -ForegroundColor Gray

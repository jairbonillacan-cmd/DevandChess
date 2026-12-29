param(
    [switch]$WebOnly,
    [switch]$NativeOnly,
    [switch]$SkipBuild,
    [switch]$Silent,
    [switch]$CreateShortcut,
    [int]$Port = 3141
)

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent (Split-Path -Parent $ScriptDir)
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

function Write-Info {
    param(
        [string]$Message,
        [ConsoleColor]$Color = [ConsoleColor]::Gray
    )
    if (-not $Silent) {
        Write-Host $Message -ForegroundColor $Color
    }
}

function Write-CheckLine {
    param(
        [string]$Label,
        [bool]$Ok,
        [string]$Detail
    )
    if ($Silent) { return }
    if ($Ok) {
        Write-Host ("  [OK]   {0,-22} {1}" -f $Label, $Detail) -ForegroundColor Green
    } else {
        Write-Host ("  [WARN] {0,-22} {1}" -f $Label, $Detail) -ForegroundColor Yellow
    }
}

function Test-DevandChessHealth {
    param([string]$Endpoint)
    try {
        $resp = Invoke-WebRequest -Uri $Endpoint -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
        return ($resp.StatusCode -eq 200)
    } catch {
        return $false
    }
}

function Find-ExpandedElectrobunLauncher {
    param([string]$ProjectRoot)
    $desktopBuild = Join-Path $ProjectRoot 'apps\desktop\build'
    if (-not (Test-Path -LiteralPath $desktopBuild)) {
        return $null
    }

    $preferred = @(
        (Join-Path $desktopBuild 'dev-win-x64\DevandChess-dev\bin\launcher.exe'),
        (Join-Path $desktopBuild 'stable-win-x64\DevandChess\bin\launcher.exe'),
        (Join-Path $desktopBuild 'canary-win-x64\DevandChess-canary\bin\launcher.exe')
    )
    foreach ($candidate in $preferred) {
        if (Test-Path -LiteralPath $candidate) {
            $bunSibling = Join-Path (Split-Path -Parent $candidate) 'bun.exe'
            if (Test-Path -LiteralPath $bunSibling) {
                return $candidate
            }
        }
    }

    $discovered = Get-ChildItem -Path $desktopBuild -Filter 'launcher.exe' -Recurse -File -ErrorAction SilentlyContinue |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.DirectoryName 'bun.exe') } |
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

function New-RepoShortcut {
    param(
        [string]$ProjectRoot,
        [string]$LauncherDir
    )
    $lnkPath = Join-Path $ProjectRoot 'DevandChess.lnk'
    $icoPath = Join-Path $ProjectRoot 'apps\desktop\assets\icon.ico'
    $nativeLauncher = Find-ExpandedElectrobunLauncher -ProjectRoot $ProjectRoot
    $vbsLauncher = Join-Path $LauncherDir 'DevandChess.vbs'

    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut($lnkPath)
    if ($nativeLauncher) {
        $sc.TargetPath = $nativeLauncher
        $sc.Arguments = ''
    } else {
        $sc.TargetPath = (Join-Path $env:SystemRoot 'System32\wscript.exe')
        $sc.Arguments = "//nologo `"$vbsLauncher`""
    }
    $sc.WorkingDirectory = $ProjectRoot
    $sc.Description = 'DevandChess - Local-first desktop chess studio (Early Alpha)'
    if (Test-Path -LiteralPath $icoPath) {
        $sc.IconLocation = "$icoPath,0"
    }
    $sc.Save()
    Write-Info "Shortcut updated: $lnkPath" ([ConsoleColor]::Green)
}

# 1. Add Bun and Blood toolchains to PATH when present
Add-PathIfPresent (Join-Path $env:USERPROFILE '.bun\bin')
Add-PathIfPresent (Join-Path $Root 'tools\blood\bin')

if ($CreateShortcut) {
    New-RepoShortcut -ProjectRoot $Root -LauncherDir $ScriptDir
    exit 0
}

Write-Info ''
Write-Info '======================================================' ([ConsoleColor]::Cyan)
Write-Info '  DevandChess · Local-First Chess Studio (Alpha)' ([ConsoleColor]::White)
Write-Info '======================================================' ([ConsoleColor]::Cyan)
Write-Info ''

# 2. Check local runtime, optional Blood core, frontend build, engines, and datasets
$bunCmd = Get-Command 'bun' -ErrorAction SilentlyContinue
Write-CheckLine 'Bun runtime' ($null -ne $bunCmd) $(if ($bunCmd) { $bunCmd.Source } else { 'Not found in PATH or %USERPROFILE%\.bun\bin' })

$bloodBin = Find-BloodBinary -ProjectRoot $Root
$bloodCmdWrapper = Join-Path $Root 'tools\blood\blood.cmd'
$bloodProjectDir = Join-Path $Root 'core\escaque-blood'
if (-not $bloodBin -and -not $SkipBuild -and (Test-Path -LiteralPath $bloodCmdWrapper) -and (Test-Path -LiteralPath (Join-Path $bloodProjectDir 'package.blood'))) {
    Write-Info '  [INFO] Building native Blood core...' ([ConsoleColor]::Cyan)
    try {
        Push-Location $bloodProjectDir
        if (-not (Test-Path -LiteralPath 'bin')) {
            New-Item -ItemType Directory -Path 'bin' -Force | Out-Null
        }
        & $bloodCmdWrapper build escaque_blood.main --opt 1 -o 'bin\escaque-blood.exe'
    } catch {
        Write-Info "  [WARN] Could not build Blood automatically; falling back to TypeScript core. Detail: $($_.Exception.Message)" ([ConsoleColor]::Yellow)
    } finally {
        Pop-Location
    }
    $bloodBin = Find-BloodBinary -ProjectRoot $Root
}
Write-CheckLine 'Blood core' ($null -ne $bloodBin) $(if ($bloodBin) { $bloodBin } else { 'Not built (using deterministic TypeScript fallback)' })

$webIndex = Join-Path $Root 'apps\web\dist\index.html'
if (-not (Test-Path -LiteralPath $webIndex) -and -not $SkipBuild -and $bunCmd -and (Test-Path -LiteralPath (Join-Path $Root 'apps\web\package.json'))) {
    Write-Info '  [INFO] Building SolidJS frontend (apps\web)...' ([ConsoleColor]::Cyan)
    & $bunCmd.Source --cwd (Join-Path $Root 'apps\web') run build
    if ($LASTEXITCODE -ne 0) {
        Write-Info '  [WARN] Automatic build of apps\web failed.' ([ConsoleColor]::Yellow)
    }
}
Write-CheckLine 'Web UI bundle' (Test-Path -LiteralPath $webIndex) $(if (Test-Path -LiteralPath $webIndex) { 'apps\web\dist\index.html' } else { 'Missing apps\web\dist\index.html (run bun run build)' })

$sfExe = Get-ChildItem -Path (Join-Path $Root 'engines\stockfish') -Filter 'stockfish*.exe' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
Write-CheckLine 'Stockfish 19' ($null -ne $sfExe) $(if ($sfExe) { $sfExe.Name } else { 'Not found (run .\scripts\setup-engines.ps1)' })

$lc0Exe = Join-Path $Root 'engines\lc0\lc0.exe'
$lc0Net = Get-ChildItem -Path (Join-Path $Root 'engines\lc0') -Filter '*.pb.gz' -File -ErrorAction SilentlyContinue | Select-Object -First 1
$lc0Ready = (Test-Path -LiteralPath $lc0Exe) -and ($null -ne $lc0Net)
Write-CheckLine 'Lc0 DirectML GPU' $lc0Ready $(if ($lc0Ready) { "lc0.exe + $($lc0Net.Name)" } else { 'Not configured (run .\scripts\setup-engines.ps1)' })

$visionModel = Join-Path $Root 'engines\vision\modelo_cnn.onnx'
$visionClasses = Join-Path $Root 'engines\vision\classes_cnn.json'
$visionReady = (Test-Path -LiteralPath $visionModel) -and (Test-Path -LiteralPath $visionClasses)
Write-CheckLine 'ONNX Vision' $visionReady $(if ($visionReady) { 'modelo_cnn.onnx + classes_cnn.json' } else { 'Optional (see .\scripts\setup-engines.ps1)' })

$puzzlesParquet = Join-Path $Root 'data\puzzles.parquet'
$ecoParquet = Join-Path $Root 'data\eco.parquet'
Write-CheckLine 'Puzzles dataset' (Test-Path -LiteralPath $puzzlesParquet) $(if (Test-Path -LiteralPath $puzzlesParquet) { 'data\puzzles.parquet' } else { 'Missing data\puzzles.parquet (.\scripts\setup-engines.ps1)' })
Write-CheckLine 'ECO dataset' (Test-Path -LiteralPath $ecoParquet) $(if (Test-Path -LiteralPath $ecoParquet) { 'data\eco.parquet' } else { 'Missing data\eco.parquet (.\scripts\setup-engines.ps1)' })

Write-Info ''

# 3. Prefer the native Electrobun desktop shell (WebView2)
$env:DEVANDCHESS_ROOT = $Root
$env:ESCAQUE_ROOT_DIR = $Root
$env:ESCAQUE_ROOT = $Root
$env:ESCAQUE_HOST = $ApiHost
$env:ESCAQUE_PORT = "$Port"
$env:HOST = $ApiHost
$env:PORT = "$Port"

if (-not $WebOnly) {
    $electrobunLauncher = Find-ExpandedElectrobunLauncher -ProjectRoot $Root
    if (-not $electrobunLauncher -and $NativeOnly -and $bunCmd -and (Test-Path -LiteralPath (Join-Path $Root 'apps\desktop\package.json'))) {
        Write-Info 'Building native desktop shell (Electrobun WebView2)...' ([ConsoleColor]::Cyan)
        & $bunCmd.Source --cwd (Join-Path $Root 'apps\desktop') run build
        $electrobunLauncher = Find-ExpandedElectrobunLauncher -ProjectRoot $Root
    }

    if ($electrobunLauncher) {
        Write-Info 'Launching DevandChess native window (Electrobun WebView2)...' ([ConsoleColor]::Green)
        Write-Info "  Executable: $electrobunLauncher" ([ConsoleColor]::Gray)
        Start-Process -FilePath $electrobunLauncher -WorkingDirectory $Root
        exit 0
    } elseif ($NativeOnly) {
        Write-Info 'No native build found under apps\desktop\build.' ([ConsoleColor]::Red)
        Write-Info 'Build it first with: bun --cwd apps/desktop run build' ([ConsoleColor]::Yellow)
        exit 1
    }
}

# 4. Fallback: start the hidden local server on 127.0.0.1:3141 and open App Mode
if (-not (Test-DevandChessHealth -Endpoint $HealthUrl)) {
    $launchSpec = Resolve-ApiLaunchSpec -ProjectRoot $Root
    if (-not $launchSpec) {
        Write-Info 'Could not find apps\api or a valid runtime (bun or node) to start the local server.' ([ConsoleColor]::Red)
        exit 1
    }

    Write-Info "Starting local DevandChess server ($($launchSpec.Runtime)) at $Url ..." ([ConsoleColor]::Green)
    $serverProc = Start-Process -FilePath $launchSpec.FilePath -ArgumentList $launchSpec.Arguments -WorkingDirectory $Root -WindowStyle Hidden -PassThru

    $ready = $false
    for ($i = 0; $i -lt 50; $i++) {
        if ($serverProc.HasExited) {
            Write-Info "DevandChess server exited prematurely with code $($serverProc.ExitCode)." ([ConsoleColor]::Red)
            exit 1
        }
        Start-Sleep -Milliseconds 300
        if (Test-DevandChessHealth -Endpoint $HealthUrl) {
            $ready = $true
            break
        }
    }

    if (-not $ready) {
        Write-Info "Timed out after 15 seconds waiting for $HealthUrl." ([ConsoleColor]::Red)
        exit 1
    }
} else {
    Write-Info "DevandChess API is already running at $Url" ([ConsoleColor]::Green)
}

# 5. Open in a frameless app window (Edge App Mode -> Chrome App Mode -> Default browser)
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
    Write-Info 'Opening desktop window (Microsoft Edge App Mode)...' ([ConsoleColor]::Cyan)
    Start-Process -FilePath $edgeExe -ArgumentList "--app=$Url", '--window-size=1480,920'
} elseif ($chromeExe) {
    Write-Info 'Opening desktop window (Chrome App Mode)...' ([ConsoleColor]::Cyan)
    Start-Process -FilePath $chromeExe -ArgumentList "--app=$Url", '--window-size=1480,920'
} else {
    Write-Info "Opening DevandChess in your default browser ($Url)..." ([ConsoleColor]::Cyan)
    Start-Process $Url
}

Write-Info 'DevandChess is running.' ([ConsoleColor]::Gray)

<#
.SYNOPSIS
    DevandChess Engine, Neural Network & Dataset Bootstrap Script (Windows).

.DESCRIPTION
    Idempotently downloads and configures the local-first AI stack required by DevandChess:
      1. Stockfish 19 (official Windows x86-64 release) -> engines\stockfish\
      2. Lc0 DirectML GPU (onnx-dml + DirectML.dll + distilled neural network .pb.gz) -> engines\lc0\
      3. Maia-3 ONNX human-like engine cache (5m / 23m / 79m via maia3-js) -> data\models\
      4. ChessTal ONNX diagram scanner scaffold & optional model import -> engines\vision\
      5. Lichess ECO openings & tactical puzzles Parquet datasets -> data\eco.parquet & data\puzzles.parquet

.EXAMPLE
    .\scripts\setup-engines.ps1
    .\scripts\setup-engines.ps1 -CheckOnly
    .\scripts\setup-engines.ps1 -MaiaVariant 23m -RefreshDatasets -PuzzleLimit 50000
    .\scripts\setup-engines.ps1 -VisionModelUrl "https://example.com/modelo_cnn.onnx"
#>
param(
    [switch]$CheckOnly,
    [switch]$Force,
    [switch]$CpuOnlyLc0,
    [switch]$SkipStockfish,
    [switch]$SkipLc0,
    [switch]$SkipMaia,
    [switch]$SkipVision,
    [switch]$SkipDatasets,
    [switch]$RefreshDatasets,
    [ValidateSet('5m', '23m', '79m')]
    [string]$MaiaVariant = '5m',
    [int]$PuzzleLimit = 25000,
    [string]$VisionModelPath = '',
    [string]$VisionModelUrl = ''
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$EnginesDir = Join-Path $Root 'engines'
$StockfishDir = Join-Path $EnginesDir 'stockfish'
$Lc0Dir = Join-Path $EnginesDir 'lc0'
$VisionDir = Join-Path $EnginesDir 'vision'
$DataDir = Join-Path $Root 'data'
$ModelsDir = Join-Path $DataDir 'models'
$BooksDir = Join-Path $DataDir 'books'
$TempDir = Join-Path $env:TEMP "devandchess-setup-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"

$GitHubHeaders = @{
    'User-Agent' = 'DevandChess-Bootstrap/1.0'
    'Accept'     = 'application/vnd.github+json'
}

function Add-PathIfPresent {
    param([string]$DirPath)
    if (-not $DirPath -or -not (Test-Path -LiteralPath $DirPath)) { return }
    $existing = $env:PATH -split ';' | Where-Object { $_ } | ForEach-Object { $_.TrimEnd('\').ToLowerInvariant() }
    if ($existing -notcontains $DirPath.TrimEnd('\').ToLowerInvariant()) {
        $env:PATH = "$DirPath;$env:PATH"
    }
}

function Write-Section {
    param([string]$Title)
    Write-Host ''
    Write-Host "[$Title]" -ForegroundColor Cyan
}

function Write-StepOk {
    param([string]$Message)
    Write-Host "  [OK]    $Message" -ForegroundColor Green
}

function Write-StepInfo {
    param([string]$Message)
    Write-Host "  [INFO]  $Message" -ForegroundColor Gray
}

function Write-StepWarn {
    param([string]$Message)
    Write-Host "  [AVISO] $Message" -ForegroundColor Yellow
}

function Ensure-Dir {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) {
        New-Item -ItemType Directory -Path $Path -Force | Out-Null
    }
}

function Download-File {
    param(
        [string]$Url,
        [string]$Destination
    )
    Ensure-Dir (Split-Path -Parent $Destination)
    $curl = Get-Command 'curl.exe' -ErrorAction SilentlyContinue
    if ($curl) {
        & $curl.Source -fL --retry 3 --retry-delay 2 --ssl-no-revoke -o $Destination $Url
        if ($LASTEXITCODE -ne 0) {
            throw "curl.exe fallo descargando $Url (exit $LASTEXITCODE)"
        }
    } else {
        Invoke-WebRequest -Uri $Url -OutFile $Destination -UseBasicParsing -Headers @{ 'User-Agent' = 'DevandChess-Bootstrap/1.0' }
    }
}

function Test-UciEngine {
    param([string]$ExePath)
    if (-not (Test-Path -LiteralPath $ExePath)) { return $false }
    $proc = $null
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $ExePath
        $psi.WorkingDirectory = Split-Path -Parent $ExePath
        $psi.UseShellExecute = $false
        $psi.RedirectStandardInput = $true
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        $psi.CreateNoWindow = $true
        $proc = [System.Diagnostics.Process]::Start($psi)

        # Flush any Windows PowerShell UTF-8 stdin BOM on an ignored blank line before sending 'uci'
        $proc.StandardInput.WriteLine('')
        $proc.StandardInput.WriteLine('uci')
        $proc.StandardInput.Flush()

        $deadline = [DateTime]::UtcNow.AddSeconds(6)
        $uciOk = $false
        while ([DateTime]::UtcNow -lt $deadline) {
            $readTask = $proc.StandardOutput.ReadLineAsync()
            if (-not $readTask.Wait(1500)) { break }
            $line = $readTask.Result
            if ($null -eq $line) { break }
            if ($line.Trim() -eq 'uciok') {
                $uciOk = $true
                break
            }
        }

        try {
            $proc.StandardInput.WriteLine('quit')
            $proc.StandardInput.Flush()
        } catch {}
        if (-not $proc.WaitForExit(2000)) {
            $proc.Kill()
        }
        return $uciOk
    } catch {
        if ($proc -and -not $proc.HasExited) {
            try { $proc.Kill() } catch {}
        }
        return $false
    }
}

function Test-ParquetFile {
    param([string]$FilePath)
    if (-not (Test-Path -LiteralPath $FilePath)) { return $false }
    $info = Get-Item -LiteralPath $FilePath
    if ($info.Length -lt 12) { return $false }
    $bytes = [System.IO.File]::ReadAllBytes($FilePath)
    $head = [System.Text.Encoding]::ASCII.GetString($bytes, 0, 4)
    $tail = [System.Text.Encoding]::ASCII.GetString($bytes, $bytes.Length - 4, 4)
    return ($head -eq 'PAR1' -and $tail -eq 'PAR1')
}

function Find-StockfishExe {
    if (-not (Test-Path -LiteralPath $StockfishDir)) { return $null }
    return Get-ChildItem -Path $StockfishDir -Filter 'stockfish*.exe' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
}

function Find-Lc0Weights {
    if (-not (Test-Path -LiteralPath $Lc0Dir)) { return $null }
    return Get-ChildItem -Path $Lc0Dir -Filter '*.pb.gz' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
}

function Install-Stockfish {
    Write-Section '1/5 Stockfish 19 (Motor UCI Tactico)'
    $existing = Find-StockfishExe
    if ($existing -and -not $Force) {
        $uciOk = Test-UciEngine -ExePath $existing.FullName
        Write-StepOk "Ya instalado: $($existing.FullName) (UCI=$uciOk)"
        return
    }
    if ($CheckOnly) {
        Write-StepWarn 'Stockfish no encontrado en engines\stockfish'
        return
    }

    Ensure-Dir $StockfishDir
    Write-StepInfo 'Consultando ultimo release oficial de Stockfish en GitHub...'
    $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/official-stockfish/Stockfish/releases/latest' -Headers $GitHubHeaders -TimeoutSec 20
    $asset = $release.assets | Where-Object { $_.name -match 'stockfish-windows-x86-64-(universal|avx2|bmi2)\.zip$' } | Select-Object -First 1
    if (-not $asset) {
        $asset = $release.assets | Where-Object { $_.name -match 'stockfish-windows-x86-64.*\.zip$' } | Select-Object -First 1
    }
    if (-not $asset) {
        throw "No se encontro asset Windows x86-64 en Stockfish release $($release.tag_name)"
    }

    $zipPath = Join-Path $TempDir $asset.name
    Write-StepInfo "Descargando $($asset.name) ($($release.tag_name))..."
    Download-File -Url $asset.browser_download_url -Destination $zipPath
    Expand-Archive -Path $zipPath -DestinationPath $StockfishDir -Force

    $installed = Find-StockfishExe
    if (-not $installed) {
        throw 'Se extrajo el archivo pero no se encontro stockfish*.exe en engines\stockfish'
    }
    $uciOk = Test-UciEngine -ExePath $installed.FullName
    Write-StepOk "Instalado $($installed.Name) (UCI=$uciOk)"
}

function Install-Lc0 {
    Write-Section '2/5 Leela Chess Zero (Lc0 DirectML GPU + Red Neuronal)'
    $lc0Exe = Join-Path $Lc0Dir 'lc0.exe'
    $dmlDll = Join-Path $Lc0Dir 'DirectML.dll'
    $weights = Find-Lc0Weights

    $binReady = Test-Path -LiteralPath $lc0Exe
    $netReady = $null -ne $weights
    if ($binReady -and $netReady -and -not $Force) {
        $uciOk = Test-UciEngine -ExePath $lc0Exe
        Write-StepOk "Ya instalado: lc0.exe + $($weights.Name) (UCI=$uciOk)"
        if (-not $CpuOnlyLc0 -and -not (Test-Path -LiteralPath $dmlDll)) {
            Write-StepInfo 'Nota: DirectML.dll del sistema o paquete NuGet se usa para aceleracion GPU.'
        }
        return
    }
    if ($CheckOnly) {
        if (-not $binReady) { Write-StepWarn 'Falta engines\lc0\lc0.exe' }
        if (-not $netReady) { Write-StepWarn 'Falta red neuronal .pb.gz en engines\lc0' }
        return
    }

    Ensure-Dir $Lc0Dir
    if (-not $binReady -or $Force) {
        Write-StepInfo 'Consultando ultimo release oficial de LeelaChessZero/lc0...'
        $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/LeelaChessZero/lc0/releases/latest' -Headers $GitHubHeaders -TimeoutSec 20
        $pattern = if ($CpuOnlyLc0) { 'windows-cpu-dnnl\.zip$' } else { 'windows-onnx-dml\.zip$' }
        $asset = $release.assets | Where-Object { $_.name -match $pattern } | Select-Object -First 1
        if (-not $asset) {
            $asset = $release.assets | Where-Object { $_.name -match 'windows-.*\.zip$' } | Select-Object -First 1
        }
        if (-not $asset) {
            throw "No se encontro asset Windows en Lc0 release $($release.tag_name)"
        }

        $zipPath = Join-Path $TempDir $asset.name
        Write-StepInfo "Descargando $($asset.name) ($($release.tag_name))..."
        Download-File -Url $asset.browser_download_url -Destination $zipPath
        Expand-Archive -Path $zipPath -DestinationPath $Lc0Dir -Force

        # Install DirectML.dll from official NuGet package for onnx-dml backend
        if (-not $CpuOnlyLc0 -and (-not (Test-Path -LiteralPath $dmlDll) -or $Force)) {
            $nupkgPath = Join-Path $TempDir 'microsoft.ai.directml.zip'
            $dmlExtract = Join-Path $TempDir 'directml'
            Write-StepInfo 'Descargando DirectML.dll (Microsoft.AI.DirectML 1.15.4)...'
            Download-File -Url 'https://globalcdn.nuget.org/packages/microsoft.ai.directml.1.15.4.nupkg' -Destination $nupkgPath
            Expand-Archive -Path $nupkgPath -DestinationPath $dmlExtract -Force
            $extractedDll = Join-Path $dmlExtract 'bin\x64-win\DirectML.dll'
            if (Test-Path -LiteralPath $extractedDll) {
                Copy-Item -LiteralPath $extractedDll -Destination $dmlDll -Force
                Write-StepOk 'DirectML.dll instalado en engines\lc0\'
            }
        }
    }

    if (-not $netReady -or $Force) {
        $netUrl = 'https://storage.lczero.org/files/networks-contrib/t1-256x10-distilled-swa-2432500.pb.gz'
        $netDest = Join-Path $Lc0Dir 't1-256x10-distilled-swa-2432500.pb.gz'
        Write-StepInfo 'Descargando red neuronal destilada Lc0 (~35 MB)...'
        Download-File -Url $netUrl -Destination $netDest
        Write-StepOk "Red neuronal guardada: $netDest"
    }

    $uciOk = Test-UciEngine -ExePath $lc0Exe
    Write-StepOk "Lc0 listo en engines\lc0\lc0.exe (UCI=$uciOk)"
}

function Install-Maia3 {
    Write-Section "3/5 Maia-3 ONNX (Motor Humano Elo 600-2600, variante $MaiaVariant)"
    Ensure-Dir $ModelsDir
    $cachedModels = Get-ChildItem -Path $ModelsDir -Filter '*maia*.onnx' -File -ErrorAction SilentlyContinue
    if ($cachedModels -and -not $Force) {
        Write-StepOk "Cache local encontrada en data\models\: $(($cachedModels | ForEach-Object Name) -join ', ')"
        return
    }
    if ($CheckOnly) {
        Write-StepInfo 'Maia-3 se descarga automaticamente al primer uso (o ejecuta setup-engines.ps1 sin -CheckOnly para precargarla).'
        return
    }

    $bunCmd = Get-Command 'bun' -ErrorAction SilentlyContinue
    if (-not $bunCmd) {
        Write-StepWarn 'Bun no esta disponible en PATH; omitiendo precarga de Maia-3 (se descargara al abrir la app).'
        return
    }

    Write-StepInfo "Precargando modelo Maia-3 ($MaiaVariant) en data\models\ via maia3-js..."
    $probeScript = @'
import { Maia3 } from 'maia3-js';
const modelDir = process.env.DEVANDCHESS_MODELS_DIR;
const variant = process.env.DEVANDCHESS_MAIA_VARIANT || '5m';
const m = new Maia3({ variant, modelDir });
await m.load();
console.log('Maia-3 loaded:', variant, 'in', modelDir);
await m.close();
'@
    $env:DEVANDCHESS_MODELS_DIR = $ModelsDir
    $env:DEVANDCHESS_MAIA_VARIANT = $MaiaVariant
    Push-Location (Join-Path $Root 'apps\api')
    try {
        $probeScript | & $bunCmd.Source -
        if ($LASTEXITCODE -eq 0) {
            Write-StepOk "Maia-3 ($MaiaVariant) verificada y almacenada en data\models\"
        } else {
            Write-StepWarn 'No se pudo precargar Maia-3 en este momento; se descargara automaticamente al usarla.'
        }
    } finally {
        Pop-Location
    }
}

function Install-Vision {
    Write-Section '4/5 ChessTal ONNX (Escaner de Diagramas PDF/Imagen)'
    Ensure-Dir $VisionDir
    $classesPath = Join-Path $VisionDir 'classes_cnn.json'
    $modelPath = Join-Path $VisionDir 'modelo_cnn.onnx'

    if (-not (Test-Path -LiteralPath $classesPath) -or $Force) {
        if (-not $CheckOnly) {
            $classesJson = @"
[
  "bb",
  "bk",
  "bn",
  "bp",
  "bq",
  "br",
  "empty",
  "wb",
  "wk",
  "wn",
  "wp",
  "wq",
  "wr"
]
"@
            [System.IO.File]::WriteAllText($classesPath, $classesJson, (New-Object System.Text.UTF8Encoding($false)))
            Write-StepOk "Creado $classesPath (13 clases estandar)"
        }
    }

    if ($VisionModelPath -and (Test-Path -LiteralPath $VisionModelPath)) {
        Copy-Item -LiteralPath $VisionModelPath -Destination $modelPath -Force
        Write-StepOk "Modelo ONNX copiado desde $VisionModelPath"
        return
    }

    if ($VisionModelUrl) {
        Write-StepInfo "Descargando ChessTal ONNX desde $VisionModelUrl ..."
        Download-File -Url $VisionModelUrl -Destination $modelPath
        Write-StepOk "Modelo ONNX guardado en $modelPath"
        return
    }

    if (Test-Path -LiteralPath $modelPath) {
        $sizeMb = [Math]::Round((Get-Item -LiteralPath $modelPath).Length / 1MB, 2)
        Write-StepOk "Ya disponible: engines\vision\modelo_cnn.onnx ($sizeMb MB) + classes_cnn.json"
    } else {
        Write-StepWarn 'Falta engines\vision\modelo_cnn.onnx (modulo opcional de escaneo de diagramas).'
        Write-StepInfo 'Proporciona tu modelo CNN 64x64 grayscale con: .\scripts\setup-engines.ps1 -VisionModelPath <ruta> o -VisionModelUrl <url>'
    }
}

function Install-Datasets {
    Write-Section '5/5 Datasets DuckDB Parquet (Lichess ECO & Puzzles)'
    Ensure-Dir $DataDir
    $ecoPath = Join-Path $DataDir 'eco.parquet'
    $puzzlesPath = Join-Path $DataDir 'puzzles.parquet'

    $ecoOk = Test-ParquetFile -FilePath $ecoPath
    $puzzlesOk = Test-ParquetFile -FilePath $puzzlesPath

    if ($ecoOk -and -not $RefreshDatasets -and -not $Force) {
        $kb = [Math]::Round((Get-Item -LiteralPath $ecoPath).Length / 1KB, 1)
        Write-StepOk "ECO Parquet valido: data\eco.parquet ($kb KB)"
    } elseif ($CheckOnly) {
        Write-StepWarn 'Falta o esta invalido data\eco.parquet'
    } else {
        Build-EcoParquet -TargetPath $ecoPath
    }

    if ($puzzlesOk -and -not $RefreshDatasets -and -not $Force) {
        $mb = [Math]::Round((Get-Item -LiteralPath $puzzlesPath).Length / 1MB, 2)
        Write-StepOk "Puzzles Parquet valido: data\puzzles.parquet ($mb MB)"
    } elseif ($CheckOnly) {
        Write-StepWarn 'Falta o esta invalido data\puzzles.parquet'
    } else {
        Build-PuzzlesParquet -TargetPath $puzzlesPath -Limit $PuzzleLimit
    }
}

function Build-EcoParquet {
    param([string]$TargetPath)
    $bunCmd = Get-Command 'bun' -ErrorAction SilentlyContinue
    if (-not $bunCmd) {
        Write-StepWarn 'Bun no encontrado: no se puede generar data\eco.parquet automaticamente.'
        return
    }

    $ecoTmpDir = Join-Path $TempDir 'eco'
    Ensure-Dir $ecoTmpDir
    Write-StepInfo 'Descargando catalogo oficial Lichess ECO (a.tsv .. e.tsv)...'
    foreach ($vol in @('a', 'b', 'c', 'd', 'e')) {
        $url = "https://raw.githubusercontent.com/lichess-org/chess-openings/master/$vol.tsv"
        Download-File -Url $url -Destination (Join-Path $ecoTmpDir "$vol.tsv")
    }

    Write-StepInfo 'Compilando data\eco.parquet (con UCI y EPD reales) via chess.js + DuckDB...'
    $script = @'
import fs from 'node:fs';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { Chess } from 'chess.js';

const dir = process.env.DEVANDCHESS_ECO_TMP || '';
const out = (process.env.DEVANDCHESS_ECO_OUT || '').replace(/\\/g, '/').replace(/'/g, "''");
const rows = [];

for (const vol of ['a', 'b', 'c', 'd', 'e']) {
  const raw = fs.readFileSync(path.join(dir, `${vol}.tsv`), 'utf8');
  const lines = raw.split(/\r?\n/).slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [eco = '', name = '', pgn = ''] = line.split('\t');
    if (!eco || !pgn) continue;
    const chess = new Chess();
    let uci = '';
    let epd = '';
    try {
      chess.loadPgn(pgn);
      const history = chess.history({ verbose: true });
      uci = history.map((m) => `${m.from}${m.to}${m.promotion || ''}`).join(' ');
      epd = chess.fen().split(' ').slice(0, 4).join(' ');
    } catch {
      continue;
    }
    rows.push({ eco, name, name_es: name, pgn, uci, epd });
  }
}

const jsonPath = path.join(dir, 'eco_enriched.json');
fs.writeFileSync(jsonPath, JSON.stringify(rows), 'utf8');
const safeJson = jsonPath.replace(/\\/g, '/').replace(/'/g, "''");
const inst = await DuckDBInstance.create(':memory:');
const conn = await inst.connect();
await conn.run(`
  COPY (
    SELECT eco, name, name_es, pgn, uci, epd
    FROM read_json_auto('${safeJson}')
  ) TO '${out}' (FORMAT PARQUET, COMPRESSION ZSTD);
`);
conn.closeSync();
inst.closeSync();
'@
    $env:DEVANDCHESS_ECO_TMP = $ecoTmpDir
    $env:DEVANDCHESS_ECO_OUT = $TargetPath
    Push-Location (Join-Path $Root 'apps\api')
    try {
        $script | & $bunCmd.Source -
        if ($LASTEXITCODE -eq 0 -and (Test-ParquetFile -FilePath $TargetPath)) {
            Write-StepOk "Generado $TargetPath"
        } else {
            Write-StepWarn 'No se pudo generar data\eco.parquet.'
        }
    } finally {
        Pop-Location
    }
}

function Build-PuzzlesParquet {
    param(
        [string]$TargetPath,
        [int]$Limit
    )
    $bunCmd = Get-Command 'bun' -ErrorAction SilentlyContinue
    if (-not $bunCmd) {
        Write-StepWarn 'Bun no encontrado: no se puede generar data\puzzles.parquet automaticamente.'
        return
    }

    $zstPath = Join-Path $TempDir 'lichess_db_puzzle.csv.zst'
    Write-StepInfo "Descargando Lichess Puzzle DB (comprimido .csv.zst) y muestreando $Limit problemas..."
    Download-File -Url 'https://database.lichess.org/lichess_db_puzzle.csv.zst' -Destination $zstPath

    $script = @'
import { DuckDBInstance } from '@duckdb/node-api';
const src = (process.env.DEVANDCHESS_PUZZLE_SRC || '').replace(/\\/g, '/').replace(/'/g, "''");
const out = (process.env.DEVANDCHESS_PUZZLE_OUT || '').replace(/\\/g, '/').replace(/'/g, "''");
const lim = Math.max(100, Number(process.env.DEVANDCHESS_PUZZLE_LIMIT || '25000'));
const inst = await DuckDBInstance.create(':memory:');
const conn = await inst.connect();
await conn.run(`
  COPY (
    SELECT
      PuzzleId AS id,
      FEN AS fen,
      Moves AS moves_uci,
      CAST(Rating AS INTEGER) AS rating,
      CAST(RatingDeviation AS INTEGER) AS rating_deviation,
      CAST(Popularity AS INTEGER) AS popularity,
      CAST(NbPlays AS INTEGER) AS nb_plays,
      Themes AS themes,
      GameUrl AS game_url,
      COALESCE(OpeningTags, '') AS opening_tags
    FROM read_csv('${src}', header=true, compression='zstd', ignore_errors=true)
    WHERE CAST(Popularity AS INTEGER) >= 80
    LIMIT ${lim}
  ) TO '${out}' (FORMAT PARQUET, COMPRESSION ZSTD);
`);
conn.closeSync();
inst.closeSync();
'@
    $env:DEVANDCHESS_PUZZLE_SRC = $zstPath
    $env:DEVANDCHESS_PUZZLE_OUT = $TargetPath
    $env:DEVANDCHESS_PUZZLE_LIMIT = "$Limit"
    Push-Location (Join-Path $Root 'apps\api')
    try {
        $script | & $bunCmd.Source -
        if ($LASTEXITCODE -eq 0 -and (Test-ParquetFile -FilePath $TargetPath)) {
            Write-StepOk "Generado $TargetPath ($Limit problemas)"
        } else {
            Write-StepWarn 'No se pudo generar data\puzzles.parquet.'
        }
    } finally {
        Pop-Location
    }
}

# ==============================================================================
# Main Execution
# ==============================================================================
Add-PathIfPresent (Join-Path $env:USERPROFILE '.bun\bin')
Add-PathIfPresent (Join-Path $Root 'tools\blood\bin')

Write-Host ''
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host '  DevandChess - Bootstrap de Motores IA y Datasets' -ForegroundColor White
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host "  Workspace: $Root" -ForegroundColor Gray
if ($CheckOnly) {
    Write-Host '  Modo:      Verificacion (-CheckOnly, sin descargas)' -ForegroundColor Yellow
}

Ensure-Dir $EnginesDir
Ensure-Dir $DataDir
Ensure-Dir $ModelsDir
Ensure-Dir $BooksDir
Ensure-Dir $TempDir

try {
    if (-not $SkipStockfish) { Install-Stockfish }
    if (-not $SkipLc0)       { Install-Lc0 }
    if (-not $SkipMaia)      { Install-Maia3 }
    if (-not $SkipVision)    { Install-Vision }
    if (-not $SkipDatasets)  { Install-Datasets }
} finally {
    if (Test-Path -LiteralPath $TempDir) {
        Remove-Item -LiteralPath $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Write-Host ''
Write-Host 'Bootstrap de DevandChess completado.' -ForegroundColor Green
Write-Host 'Para iniciar la app nativa: abre DevandChess.lnk o ejecuta .\DevandChess.vbs' -ForegroundColor Gray
Write-Host ''

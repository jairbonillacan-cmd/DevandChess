import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import Electrobun, { BrowserWindow, Utils } from 'electrobun/bun';
import { DEVANDCHESS_LOGO_DATA_URI } from './brandAssets';

const API_HOST = process.env.DEVANDCHESS_HOST ?? process.env.ESCAQUE_HOST ?? '127.0.0.1';
const API_PORT = Number(
  process.env.DEVANDCHESS_PORT ?? process.env.ESCAQUE_PORT ?? process.env.PORT ?? '3141'
);
const API_URL = `http://${API_HOST}:${API_PORT}`;
const HEALTH_URL = `${API_URL}/api/health`;
const WINDOW_TITLE = 'DevandChess';
const WINDOW_WIDTH = 1480;
const WINDOW_HEIGHT = 920;
const HEALTH_TIMEOUT_MS = 20_000;
const HEALTH_POLL_MS = 180;
const MIN_SPLASH_MS = 340;
const MAX_STDERR_CHARS = 3500;

let apiProcess: Bun.Subprocess | null = null;
let ownsApiProcess = false;
let cleanupExecuted = false;
let apiStderrTail = '';

function isWorkspaceRoot(dir: string): boolean {
  return (
    existsSync(join(dir, 'apps', 'api', 'package.json')) ||
    existsSync(join(dir, 'apps', 'api', 'src', 'index.ts')) ||
    existsSync(join(dir, 'apps', 'api', 'dist', 'index.js'))
  );
}

function hasBuiltWebDist(dir: string): boolean {
  return existsSync(join(dir, 'apps', 'web', 'dist', 'index.html'));
}

function resolveRepoRoot(): string {
  const envCandidates = [
    process.env.DEVANDCHESS_ROOT,
    process.env.ESCAQUE_ROOT_DIR,
    process.env.ESCAQUE_ROOT,
  ];
  for (const envRoot of envCandidates) {
    if (envRoot && isWorkspaceRoot(resolve(envRoot))) {
      return resolve(envRoot);
    }
  }

  const startDirs = [
    process.cwd(),
    import.meta.dir,
    dirname(process.execPath),
    ...(process.argv[0] ? [dirname(resolve(process.argv[0]))] : []),
    ...(process.argv[1] ? [dirname(resolve(process.argv[1]))] : []),
  ];

  const seenStarts = new Set<string>();
  let fallbackMatch: string | null = null;

  for (const start of startDirs) {
    if (!start) continue;
    let current = resolve(start);
    const normalizedStart = process.platform === 'win32' ? current.toLowerCase() : current;
    if (seenStarts.has(normalizedStart)) continue;
    seenStarts.add(normalizedStart);

    for (let depth = 0; depth < 14; depth++) {
      if (isWorkspaceRoot(current)) {
        if (hasBuiltWebDist(current)) {
          return current;
        }
        fallbackMatch ??= current;
      }
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }

  return fallbackMatch ?? resolve(process.cwd());
}

function buildEnrichedEnv(repoRoot: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }

  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
  const currentPath = env[pathKey] ?? '';
  const sep = process.platform === 'win32' ? ';' : ':';
  const additions = [join(homedir(), '.bun', 'bin'), join(repoRoot, 'tools', 'blood', 'bin')].filter((dir) =>
    existsSync(dir)
  );

  const existingParts = new Set(
    currentPath
      .split(sep)
      .filter(Boolean)
      .map((p) => (process.platform === 'win32' ? p.toLowerCase() : p))
  );

  const missing = additions.filter(
    (dir) => !existingParts.has(process.platform === 'win32' ? dir.toLowerCase() : dir)
  );
  if (missing.length > 0) {
    env[pathKey] = [...missing, currentPath].filter(Boolean).join(sep);
  }

  env.HOST = API_HOST;
  env.PORT = String(API_PORT);
  env.ESCAQUE_HOST = API_HOST;
  env.ESCAQUE_PORT = String(API_PORT);
  env.ESCAQUE_ROOT_DIR = repoRoot;
  env.ESCAQUE_ROOT = repoRoot;
  env.DEVANDCHESS_ROOT = repoRoot;
  return env;
}

function resolveBunExecutable(): string {
  const envBun = process.env.DEVANDCHESS_BUN_BIN ?? process.env.ESCAQUE_BUN_BIN;
  if (envBun && existsSync(envBun)) return envBun;

  if (process.platform === 'win32') {
    const userBun = join(homedir(), '.bun', 'bin', 'bun.exe');
    if (existsSync(userBun)) return userBun;
  }

  const fromPath = Bun.which('bun');
  if (fromPath) return fromPath;

  return process.execPath;
}

function detectApiCommand(repoRoot: string): string[] {
  const apiDir = join(repoRoot, 'apps', 'api');
  const distEntry = join(apiDir, 'dist', 'index.js');
  const srcEntry = join(apiDir, 'src', 'index.ts');
  const pkgPath = join(apiDir, 'package.json');

  const runtimePref = process.env.DEVANDCHESS_API_RUNTIME ?? process.env.ESCAQUE_API_RUNTIME;
  let prefersNode = runtimePref === 'node';
  if (!prefersNode && runtimePref !== 'bun' && existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>;
      };
      const startScript = pkg.scripts?.start ?? pkg.scripts?.dev ?? '';
      if (/^\s*node\b/i.test(startScript)) {
        prefersNode = true;
      }
    } catch {
      // Fall back to Bun runtime below.
    }
  }

  if (prefersNode) {
    const nodeExe = Bun.which('node') ?? 'node';
    if (existsSync(distEntry)) {
      return [nodeExe, distEntry];
    }
    if (existsSync(srcEntry)) {
      return [nodeExe, '--experimental-strip-types', srcEntry];
    }
  }

  const bunExe = resolveBunExecutable();
  if (existsSync(distEntry)) {
    return [bunExe, 'run', distEntry];
  }
  if (existsSync(srcEntry)) {
    return [bunExe, 'run', srcEntry];
  }

  throw new Error(
    `No se encontró el servidor DevandChess API en ${apiDir} (ni dist/index.js ni src/index.ts).`
  );
}

async function isApiHealthy(timeoutMs = 1500): Promise<boolean> {
  try {
    const response = await fetch(HEALTH_URL, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function drainStderr(stream: ReadableStream<Uint8Array> | number | null | undefined): Promise<void> {
  if (!stream || typeof stream === 'number') return;
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        apiStderrTail = (apiStderrTail + decoder.decode(value, { stream: true })).slice(-MAX_STDERR_CHARS);
      }
    }
  } catch {
    // Ignore stream close errors during shutdown.
  } finally {
    reader.releaseLock();
  }
}

function formatStartupFailure(reason: string): string {
  const stderr = apiStderrTail.trim();
  if (!stderr) return reason;
  if (/EADDRINUSE/i.test(stderr)) {
    return `El puerto ${API_PORT} ya está ocupado por otro proceso.\n\n${stderr}`;
  }
  return `${reason}\n\nDetalle del servidor:\n${stderr}`;
}

async function waitForApiHealth(child: Bun.Subprocess): Promise<void> {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      await Bun.sleep(60);
      throw new Error(
        formatStartupFailure(
          `El servidor local DevandChess terminó inesperadamente (código ${child.exitCode}).`
        )
      );
    }
    if (await isApiHealthy(1200)) {
      return;
    }
    await Bun.sleep(HEALTH_POLL_MS);
  }

  throw new Error(
    formatStartupFailure(
      `Tiempo de espera agotado (${HEALTH_TIMEOUT_MS / 1000}s) esperando respuesta de ${HEALTH_URL}.`
    )
  );
}

function stopApiServer(): void {
  if (cleanupExecuted || !ownsApiProcess || !apiProcess) {
    return;
  }
  cleanupExecuted = true;

  const child = apiProcess;
  const pid = child.pid;
  apiProcess = null;

  try {
    if (child.exitCode === null) {
      child.kill();
    }
  } catch {
    // Process may have already exited.
  }

  if (process.platform === 'win32' && typeof pid === 'number' && pid > 0) {
    try {
      Bun.spawnSync(['taskkill', '/PID', String(pid), '/T', '/F'], {
        stdout: 'ignore',
        stderr: 'ignore',
        windowsHide: true,
      });
    } catch {
      // Ignore if taskkill finds the process already terminated.
    }
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderSplashHtml(): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="dark" />
<title>DevandChess</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #090b10;
    --surface: #11141c;
    --border: rgba(255, 255, 255, 0.08);
    --text: #f3f5f8;
    --muted: #8b93a5;
    --accent: #60a5fa;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: radial-gradient(65% 55% at 50% 42%, #131826 0%, var(--bg) 100%);
    color: var(--text);
    font-family: "Inter", "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
    user-select: none;
  }
  body {
    display: grid;
    place-items: center;
    padding: 32px;
  }
  .shell {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 18px;
    animation: fadeIn 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .mark-wrap {
    width: 88px;
    height: 88px;
    border-radius: 22px;
    display: grid;
    place-items: center;
    background: rgba(255, 255, 255, 0.025);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.06);
  }
  .mark {
    width: 82px;
    height: 82px;
    display: block;
    border-radius: 19px;
  }
  .wordmark {
    margin: 0;
    font-size: 24px;
    font-weight: 600;
    letter-spacing: -0.025em;
    color: var(--text);
  }
  .subtitle {
    margin: -10px 0 4px;
    font-size: 13px;
    font-weight: 400;
    color: var(--muted);
    letter-spacing: 0.01em;
  }
  .track {
    width: 220px;
    height: 3px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
    position: relative;
  }
  .bar {
    position: absolute;
    inset: 0 auto 0 0;
    width: 42%;
    border-radius: 999px;
    background: linear-gradient(90deg, rgba(96, 165, 250, 0.2), var(--accent), rgba(147, 197, 253, 0.95));
    animation: sweep 1.35s cubic-bezier(0.4, 0, 0.2, 1) infinite;
  }
  .status {
    margin: 0;
    font-size: 12px;
    color: #6b7385;
    font-variant-numeric: tabular-nums;
  }
  @keyframes sweep {
    0% { transform: translateX(-110%); }
    100% { transform: translateX(260%); }
  }
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(6px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
</style>
</head>
<body>
  <main class="shell">
    <div class="mark-wrap">
      <img class="mark" src="${DEVANDCHESS_LOGO_DATA_URI}" alt="DevandChess" />
    </div>
    <h1 class="wordmark">DevandChess</h1>
    <p class="subtitle">Entorno Local-First de Maestría en Ajedrez</p>
    <div class="track" role="progressbar" aria-label="Iniciando DevandChess">
      <div class="bar"></div>
    </div>
    <p class="status">Iniciando núcleo local en ${escapeHtml(API_HOST)}:${API_PORT}…</p>
  </main>
</body>
</html>`;
}

function renderStartupErrorHtml(errorMessage: string, repoRoot: string, webDistPresent: boolean): string {
  const safeError = escapeHtml(errorMessage);
  const safeRoot = escapeHtml(repoRoot);
  const safeHealth = escapeHtml(HEALTH_URL);
  const safeApiUrl = escapeHtml(API_URL);
  const hint = webDistPresent
    ? `Verifica si el puerto ${API_PORT} está libre o ejecuta <code>DevandChess.ps1</code> desde una terminal para ver los logs completos.`
    : 'Falta compilar la interfaz web (<code>apps/web/dist/index.html</code>). Ejecuta <code>bun run build</code> en la raíz del proyecto y vuelve a abrir DevandChess.';

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="dark" />
<title>DevandChess · Recuperación de inicio</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #090b10;
    --card: #12151e;
    --panel: #0b0e14;
    --border: rgba(255, 255, 255, 0.09);
    --text: #f3f5f8;
    --muted: #98a1b3;
    --subtle: #6e778a;
    --accent: #60a5fa;
    --warn: #f59e0b;
    --danger: #f87171;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    min-height: 100vh;
    background: radial-gradient(70% 60% at 50% 20%, #141927 0%, var(--bg) 100%);
    color: var(--text);
    font-family: "Inter", "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body {
    display: grid;
    place-items: center;
    padding: 32px;
  }
  .card {
    max-width: 680px;
    width: 100%;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 28px 70px rgba(0, 0, 0, 0.55);
  }
  .header {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 18px;
  }
  .logo {
    width: 44px;
    height: 44px;
    border-radius: 11px;
    flex-shrink: 0;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--warn);
    margin-bottom: 3px;
  }
  h1 {
    margin: 0;
    font-size: 19px;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--text);
  }
  p {
    margin: 0 0 14px;
    color: var(--muted);
    line-height: 1.55;
    font-size: 13.5px;
  }
  pre {
    margin: 14px 0 18px;
    padding: 14px 16px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    color: #fca5a5;
    font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
    font-size: 12px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 200px;
    overflow: auto;
  }
  code {
    background: rgba(255, 255, 255, 0.06);
    padding: 1px 6px;
    border-radius: 5px;
    font-family: "JetBrains Mono", Consolas, monospace;
    font-size: 12px;
    color: #d7e2f8;
  }
  .meta-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 10px;
    margin-bottom: 18px;
  }
  .meta-box {
    background: rgba(255, 255, 255, 0.025);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 10px;
    padding: 10px 12px;
  }
  .meta-label {
    font-size: 11px;
    color: var(--subtle);
    margin-bottom: 4px;
  }
  .meta-value {
    font-size: 12px;
    color: #d2d9e6;
    font-family: "JetBrains Mono", Consolas, monospace;
    word-break: break-all;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-top: 18px;
  }
  button {
    appearance: none;
    border: 1px solid transparent;
    border-radius: 10px;
    padding: 9px 16px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: transform 140ms ease, background 140ms ease, border-color 140ms ease;
  }
  button:active { transform: scale(0.98); }
  .btn-primary {
    background: var(--accent);
    color: #07101e;
  }
  .btn-primary:hover { background: #7bb6fb; }
  .btn-ghost {
    background: rgba(255, 255, 255, 0.04);
    border-color: var(--border);
    color: var(--text);
  }
  .btn-ghost:hover { background: rgba(255, 255, 255, 0.08); }
  .probe-msg {
    font-size: 12px;
    color: var(--muted);
    margin-left: auto;
  }
</style>
</head>
<body>
  <main class="card">
    <div class="header">
      <img class="logo" src="${DEVANDCHESS_LOGO_DATA_URI}" alt="DevandChess" />
      <div>
        <div class="badge">Recuperación de inicio</div>
        <h1>No se pudo iniciar el núcleo local de DevandChess</h1>
      </div>
    </div>
    <p>La aplicación de escritorio no recibió respuesta en <code>${safeHealth}</code>.</p>
    <pre id="diag-log">${safeError}</pre>
    <div class="meta-grid">
      <div class="meta-box">
        <div class="meta-label">Raíz de proyecto detectada</div>
        <div class="meta-value">${safeRoot}</div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Interfaz web compilada</div>
        <div class="meta-value">${webDistPresent ? 'apps/web/dist/index.html (OK)' : 'No encontrada (requiere bun run build)'}</div>
      </div>
    </div>
    <p>${hint}</p>
    <div class="actions">
      <button type="button" class="btn-primary" id="retry-btn">Reintentar conexión</button>
      <button type="button" class="btn-ghost" id="copy-btn">Copiar diagnóstico</button>
      <span class="probe-msg" id="probe-msg"></span>
    </div>
  </main>
  <script>
    const retryBtn = document.getElementById('retry-btn');
    const copyBtn = document.getElementById('copy-btn');
    const probeMsg = document.getElementById('probe-msg');
    const diagText = document.getElementById('diag-log')?.textContent || '';

    retryBtn?.addEventListener('click', async () => {
      if (probeMsg) probeMsg.textContent = 'Comprobando ${safeHealth}…';
      try {
        const res = await fetch('${safeHealth}', { cache: 'no-store' });
        if (res.ok) {
          window.location.href = '${safeApiUrl}';
          return;
        }
        if (probeMsg) probeMsg.textContent = 'El servidor respondió HTTP ' + res.status;
      } catch {
        if (probeMsg) probeMsg.textContent = 'Sin conexión en ${safeApiUrl}. Inicia DevandChess.ps1 y reintenta.';
      }
    });

    copyBtn?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(
          'DevandChess Startup Diagnostic\\nURL: ${safeHealth}\\nRoot: ${safeRoot}\\n\\n' + diagText
        );
        if (probeMsg) probeMsg.textContent = 'Diagnóstico copiado al portapapeles.';
      } catch {
        if (probeMsg) probeMsg.textContent = 'No se pudo copiar automáticamente.';
      }
    });
  </script>
</body>
</html>`;
}

async function ensureApiServer(repoRoot: string): Promise<void> {
  if (await isApiHealthy(800)) {
    ownsApiProcess = false;
    return;
  }

  const cmd = detectApiCommand(repoRoot);
  const env = buildEnrichedEnv(repoRoot);
  apiStderrTail = '';
  cleanupExecuted = false;

  apiProcess = Bun.spawn(cmd, {
    cwd: repoRoot,
    env,
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'pipe',
    windowsHide: true,
  });
  ownsApiProcess = true;
  void drainStderr(apiProcess.stderr);

  try {
    await waitForApiHealth(apiProcess);
  } catch (error) {
    stopApiServer();
    throw error;
  }
}

function registerShutdownHooks(windowId: number): void {
  Electrobun.events.on('close', (event: { data?: { id?: number } }) => {
    if (event?.data?.id === windowId) {
      stopApiServer();
    }
  });

  Electrobun.events.on('before-quit', () => {
    stopApiServer();
  });

  process.on('SIGINT', () => {
    stopApiServer();
    Utils.quit(0);
  });

  process.on('SIGTERM', () => {
    stopApiServer();
    Utils.quit(0);
  });

  process.on('exit', () => {
    stopApiServer();
  });
}

async function main(): Promise<void> {
  const repoRoot = resolveRepoRoot();
  const webDistPresent = hasBuiltWebDist(repoRoot);

  // Fast path: if DevandChess API is already running and web dist exists, load directly
  if (webDistPresent && (await isApiHealthy(450))) {
    const mainWindow = new BrowserWindow({
      title: WINDOW_TITLE,
      url: API_URL,
      frame: {
        width: WINDOW_WIDTH,
        height: WINDOW_HEIGHT,
      },
      renderer: 'native',
      titleBarStyle: 'default',
      activate: true,
    });

    mainWindow.on('close', () => {
      stopApiServer();
    });
    registerShutdownHooks(mainWindow.id);
    return;
  }

  // Cold-start path: open dark obsidian splash immediately (zero white flash)
  const splashShownAt = Date.now();
  const mainWindow = new BrowserWindow({
    title: WINDOW_TITLE,
    html: renderSplashHtml(),
    frame: {
      width: WINDOW_WIDTH,
      height: WINDOW_HEIGHT,
    },
    renderer: 'native',
    titleBarStyle: 'default',
    activate: true,
  });

  mainWindow.on('close', () => {
    stopApiServer();
  });
  registerShutdownHooks(mainWindow.id);

  try {
    if (!webDistPresent) {
      throw new Error(
        `No se encontró el frontend compilado en ${join(repoRoot, 'apps', 'web', 'dist', 'index.html')}.`
      );
    }

    await ensureApiServer(repoRoot);

    // Ensure Electrobun's initial 100ms loadHTML constructor timer has settled before navigating
    const elapsed = Date.now() - splashShownAt;
    if (elapsed < MIN_SPLASH_MS) {
      await Bun.sleep(MIN_SPLASH_MS - elapsed);
    }

    mainWindow.webview.loadURL(API_URL);
  } catch (error) {
    stopApiServer();
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[DevandChess Desktop] ${message}`);

    const elapsed = Date.now() - splashShownAt;
    if (elapsed < 220) {
      await Bun.sleep(220 - elapsed);
    }

    mainWindow.setTitle('DevandChess · Recuperación de inicio');
    mainWindow.webview.loadHTML(renderStartupErrorHtml(message, repoRoot, webDistPresent));
  }
}

void main();

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  type EngineBenchmarkResult,
  type EngineEvaluation,
  type EngineKind,
  type MultiPVLine,
  uciListToSanList,
} from '@escaque/shared';
import { findLc0Binary, findLc0Weights, findStockfishBinary } from '../paths.js';

export interface UciSessionOptions {
  kind: Exclude<EngineKind, 'maia3'>;
  binaryPath?: string;
  weightsPath?: string;
  backend?: string;
  threads?: number;
  hashMb?: number;
  multiPv?: number;
  nodesLimit?: number;
  name?: string;
}

export interface UciSearchOptions {
  depth?: number;
  nodes?: number;
  moveTimeMs?: number;
  multiPv?: number;
  elo?: number;
  skillLevel?: number;
  onUpdate?: (ev: EngineEvaluation) => void;
  /** Returns true if a newer request already superseded this queued search. */
  shouldCancel?: () => boolean;
}

type RawMultiPVLine = Omit<MultiPVLine, 'pvSan'>;

function parseUciInfoLine(line: string, isBlackToMove: boolean): RawMultiPVLine | null {
  if (!line.startsWith('info ')) return null;
  if (line.includes(' string ')) return null;

  const tokens = line.trim().split(/\s+/);
  let multipv = 1;
  let depth = 0;
  let seldepth: number | undefined;
  let nodes: number | undefined;
  let nps: number | undefined;
  let scoreCp: number | undefined;
  let scoreMate: number | undefined;
  let wdl: [number, number, number] | undefined;
  let pvUci: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'multipv' && tokens[i + 1]) {
      multipv = Number(tokens[++i]) || 1;
    } else if (t === 'depth' && tokens[i + 1]) {
      depth = Number(tokens[++i]) || 0;
    } else if (t === 'seldepth' && tokens[i + 1]) {
      seldepth = Number(tokens[++i]);
    } else if (t === 'nodes' && tokens[i + 1]) {
      nodes = Number(tokens[++i]);
    } else if (t === 'nps' && tokens[i + 1]) {
      nps = Number(tokens[++i]);
    } else if (t === 'score') {
      const kind = tokens[++i];
      const val = Number(tokens[++i]);
      if (kind === 'cp' && !Number.isNaN(val)) scoreCp = val;
      if (kind === 'mate' && !Number.isNaN(val)) scoreMate = val;
    } else if (t === 'wdl' && tokens[i + 3]) {
      const w = Number(tokens[++i]);
      const d = Number(tokens[++i]);
      const l = Number(tokens[++i]);
      if (!Number.isNaN(w) && !Number.isNaN(d) && !Number.isNaN(l)) {
        wdl = [w, d, l];
      }
    } else if (t === 'pv') {
      pvUci = tokens.slice(i + 1).filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
      break;
    }
  }

  if (pvUci.length === 0 && scoreCp === undefined && scoreMate === undefined) {
    return null;
  }

  // Normalize score & WDL universally to White's perspective
  if (isBlackToMove) {
    if (scoreCp !== undefined) scoreCp = -scoreCp;
    if (scoreMate !== undefined) scoreMate = -scoreMate;
    if (wdl) wdl = [wdl[2], wdl[1], wdl[0]];
  }

  return {
    multipv,
    depth,
    seldepth,
    nodes,
    nps,
    scoreCp,
    scoreMate,
    wdl,
    pvUci: pvUci.slice(0, 14),
  };
}

export class UciSession {
  readonly kind: Exclude<EngineKind, 'maia3'>;
  readonly binaryPath: string;
  readonly weightsPath: string;
  readonly backend: string;
  private threads: number;
  private hashMb: number;
  private multiPv: number;
  private nodesLimit: number;
  private engineName: string;

  private proc: ChildProcessWithoutNullStreams | null = null;
  private rl: readline.Interface | null = null;
  private started = false;
  private supportedOptions = new Set<string>();
  private lineListeners = new Set<(line: string) => void>();
  private activeSearchCancel: (() => void) | null = null;
  private searchQueue: Promise<unknown> = Promise.resolve();

  constructor(opts: UciSessionOptions) {
    this.kind = opts.kind;
    if (opts.kind === 'stockfish') {
      this.binaryPath = opts.binaryPath || findStockfishBinary() || '';
      this.weightsPath = '';
      this.backend = opts.backend || 'cpu-avx2';
      this.threads = Math.max(1, Math.min(8, opts.threads ?? 4));
      this.hashMb = Math.max(16, Math.min(2048, opts.hashMb ?? 512));
      this.multiPv = Math.max(1, Math.min(5, opts.multiPv ?? 3));
      this.nodesLimit = 0;
      this.engineName = opts.name || 'Stockfish 19 NNUE';
    } else if (opts.kind === 'lc0') {
      this.binaryPath = opts.binaryPath || findLc0Binary() || '';
      this.weightsPath = opts.weightsPath || findLc0Weights() || '';
      this.backend = opts.backend || 'onnx-dml';
      this.threads = Math.max(1, Math.min(4, opts.threads ?? 2));
      this.hashMb = 0;
      this.multiPv = Math.max(1, Math.min(4, opts.multiPv ?? 2));
      this.nodesLimit = Math.max(50, Math.min(5000, opts.nodesLimit ?? 800));
      this.engineName = opts.name || 'Leela Chess Zero (DirectML GPU)';
    } else {
      this.binaryPath = opts.binaryPath || '';
      this.weightsPath = opts.weightsPath || '';
      this.backend = opts.backend || 'cpu';
      this.threads = Math.max(1, Math.min(8, opts.threads ?? 2));
      this.hashMb = Math.max(16, Math.min(1024, opts.hashMb ?? 128));
      this.multiPv = Math.max(1, Math.min(5, opts.multiPv ?? 2));
      this.nodesLimit = opts.nodesLimit ?? 0;
      this.engineName = opts.name || 'Motor UCI';
    }
  }

  getEngineName(): string {
    return this.engineName;
  }

  isRunning(): boolean {
    return Boolean(this.proc && !this.proc.killed && this.started);
  }

  private send(cmd: string): void {
    if (this.proc && !this.proc.killed && this.proc.stdin.writable) {
      this.proc.stdin.write(`${cmd}\n`);
    }
  }

  private waitForToken(predicate: (line: string) => boolean, timeoutMs = 15000): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.lineListeners.delete(onLine);
        reject(new Error(`UCI timeout waiting for ${this.engineName} (${timeoutMs}ms)`));
      }, timeoutMs);

      const onLine = (line: string) => {
        if (predicate(line)) {
          clearTimeout(timer);
          this.lineListeners.delete(onLine);
          resolve(line);
        }
      };
      this.lineListeners.add(onLine);
    });
  }

  private setOptionIfSupported(name: string, value: string | number | boolean): void {
    const key = name.toLowerCase();
    // Strict hardware & protocol rule: NEVER send Stockfish-only options to Lc0!
    if (
      this.kind === 'lc0' &&
      (key === 'hash' || key === 'uci_limitstrength' || key === 'uci_elo' || key === 'skill level')
    ) {
      return;
    }
    if (this.supportedOptions.size === 0 || this.supportedOptions.has(key)) {
      this.send(`setoption name ${name} value ${value}`);
    }
  }

  async start(): Promise<void> {
    if (this.started && this.proc && !this.proc.killed) return;
    if (!this.binaryPath || !fs.existsSync(this.binaryPath)) {
      throw new Error(`Binario del motor no encontrado: ${this.binaryPath || this.kind}`);
    }

    const args: string[] = [];
    if (this.kind === 'lc0') {
      if (this.weightsPath && fs.existsSync(this.weightsPath)) {
        args.push(`--weights=${this.weightsPath}`);
      }
      if (this.backend) {
        args.push(`--backend=${this.backend}`);
      }
    }

    const cwd = path.dirname(this.binaryPath);
    const child = spawn(this.binaryPath, args, {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = child;
    this.supportedOptions.clear();

    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    this.rl = rl;
    rl.on('line', (raw) => {
      const line = raw.trim();
      if (!line) return;
      if (line.startsWith('id name ')) {
        this.engineName = line.slice('id name '.length).trim();
      } else if (line.startsWith('option name ')) {
        const match = /^option name (.+?)\s+type\s+/i.exec(line);
        if (match?.[1]) {
          this.supportedOptions.add(match[1].trim().toLowerCase());
        }
      }
      for (const listener of [...this.lineListeners]) {
        listener(line);
      }
    });

    child.on('exit', () => {
      if (this.proc === child) {
        this.started = false;
        this.proc = null;
      }
    });

    const uciOkPromise = this.waitForToken((l) => l === 'uciok', 20000);
    this.send('uci');
    await uciOkPromise;

    // Apply profile-specific safe UCI options
    if (this.kind === 'stockfish') {
      this.setOptionIfSupported('Threads', this.threads);
      this.setOptionIfSupported('Hash', this.hashMb);
      this.setOptionIfSupported('UCI_ShowWDL', 'true');
      this.setOptionIfSupported('MultiPV', this.multiPv);
    } else if (this.kind === 'lc0') {
      this.setOptionIfSupported('Threads', this.threads);
      this.setOptionIfSupported('MultiPV', this.multiPv);
      this.setOptionIfSupported('UCI_ShowWDL', 'true');
    } else {
      this.setOptionIfSupported('Threads', this.threads);
      this.setOptionIfSupported('Hash', this.hashMb);
      this.setOptionIfSupported('MultiPV', this.multiPv);
    }

    const readyPromise = this.waitForToken((l) => l === 'readyok', 20000);
    this.send('isready');
    await readyPromise;
    this.started = true;
  }

  stop(): void {
    if (this.activeSearchCancel) {
      this.activeSearchCancel();
      this.activeSearchCancel = null;
    }
    if (this.proc && !this.proc.killed) {
      this.send('stop');
    }
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.searchQueue.then(fn, fn);
    this.searchQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async evaluate(fen: string, opts: UciSearchOptions = {}): Promise<EngineEvaluation> {
    const makeEmptyEval = (): EngineEvaluation => ({
      fen,
      depth: 0,
      lines: [],
      engineName: this.engineName,
      engineKind: this.kind,
      backend: this.backend,
    });

    if (opts.shouldCancel?.()) {
      return makeEmptyEval();
    }

    // Cancel any in-flight search immediately so rapid arrow-key navigation stays instant
    this.stop();

    return this.runSerialized(async () => {
      if (opts.shouldCancel?.()) {
        return makeEmptyEval();
      }
      await this.start();
      if (opts.shouldCancel?.()) {
        return makeEmptyEval();
      }

      const targetMultiPv = Math.max(1, Math.min(5, opts.multiPv ?? this.multiPv));
      if (targetMultiPv !== this.multiPv) {
        this.multiPv = targetMultiPv;
        this.setOptionIfSupported('MultiPV', targetMultiPv);
      }

      // Strength limiting only applies to Stockfish (never Lc0!)
      if (this.kind === 'stockfish') {
        if (opts.elo !== undefined) {
          const clampedElo = Math.max(1320, Math.min(3190, Math.round(opts.elo)));
          this.setOptionIfSupported('UCI_LimitStrength', 'true');
          this.setOptionIfSupported('UCI_Elo', clampedElo);
        } else {
          this.setOptionIfSupported('UCI_LimitStrength', 'false');
          if (opts.skillLevel !== undefined) {
            this.setOptionIfSupported('Skill Level', Math.max(0, Math.min(20, Math.round(opts.skillLevel))));
          } else {
            this.setOptionIfSupported('Skill Level', 20);
          }
        }
      }

      const ready = this.waitForToken((l) => l === 'readyok', 10000);
      this.send('isready');
      await ready;
      if (opts.shouldCancel?.()) {
        return makeEmptyEval();
      }

      const isBlackToMove = fen.split(' ')[1] === 'b';
      const lineMap = new Map<number, RawMultiPVLine>();
      const sanCache = new Map<string, string[]>();
      let bestDepth = 0;
      let latestNodes = 0;
      let latestNps = 0;
      let lastEmitTs = 0;
      let emitTimer: ReturnType<typeof setTimeout> | null = null;
      const throttleMs = this.kind === 'lc0' ? 90 : 75;

      const resolvePvSan = (pvUci: string[]): string[] => {
        if (pvUci.length === 0) return [];
        const key = pvUci.join(' ');
        const cached = sanCache.get(key);
        if (cached) return cached;
        const computed = uciListToSanList(fen, pvUci);
        if (sanCache.size > 128) sanCache.clear();
        sanCache.set(key, computed);
        return computed;
      };

      const buildEval = (bestMoveUci?: string): EngineEvaluation => {
        const lines: MultiPVLine[] = [...lineMap.values()]
          .sort((a, b) => a.multipv - b.multipv)
          .map((raw) => ({
            ...raw,
            pvSan: resolvePvSan(raw.pvUci),
          }));
        return {
          fen,
          depth: bestDepth,
          nodes: latestNodes || lines[0]?.nodes,
          nps: latestNps || lines[0]?.nps,
          lines,
          bestMoveUci: bestMoveUci ?? lines[0]?.pvUci[0],
          engineName: this.engineName,
          engineKind: this.kind,
          backend: this.backend,
        };
      };

      return new Promise<EngineEvaluation>((resolve) => {
        let settled = false;
        const clearEmitTimer = () => {
          if (emitTimer !== null) {
            clearTimeout(emitTimer);
            emitTimer = null;
          }
        };

        const timeoutMs = this.kind === 'lc0' ? 35000 : 30000;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          clearEmitTimer();
          this.lineListeners.delete(onLine);
          this.activeSearchCancel = null;
          this.send('stop');
          resolve(buildEval());
        }, timeoutMs);

        const finish = (bestMove?: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          clearEmitTimer();
          this.lineListeners.delete(onLine);
          this.activeSearchCancel = null;
          const ev = buildEval(bestMove);
          resolve(ev);
        };

        this.activeSearchCancel = () => {
          this.send('stop');
          finish();
        };

        const scheduleUpdate = () => {
          if (!opts.onUpdate || settled) return;
          const now = Date.now();
          const elapsed = now - lastEmitTs;
          if (elapsed >= throttleMs && emitTimer === null) {
            lastEmitTs = now;
            opts.onUpdate(buildEval());
            return;
          }
          if (emitTimer === null) {
            emitTimer = setTimeout(
              () => {
                emitTimer = null;
                if (settled || !opts.onUpdate) return;
                lastEmitTs = Date.now();
                opts.onUpdate(buildEval());
              },
              Math.max(1, throttleMs - elapsed)
            );
          }
        };

        const onLine = (line: string) => {
          if (line.startsWith('info ')) {
            const parsed = parseUciInfoLine(line, isBlackToMove);
            if (parsed) {
              lineMap.set(parsed.multipv, parsed);
              if (parsed.depth > bestDepth) bestDepth = parsed.depth;
              if (parsed.nodes) latestNodes = parsed.nodes;
              if (parsed.nps) latestNps = parsed.nps;
              scheduleUpdate();
            }
          } else if (line.startsWith('bestmove ')) {
            const bestMove = line.split(/\s+/)[1];
            finish(bestMove && bestMove !== '(none)' ? bestMove : undefined);
          }
        };

        this.lineListeners.add(onLine);
        this.send(`position fen ${fen}`);

        if (this.kind === 'lc0') {
          const nodes = Math.max(50, Math.min(5000, opts.nodes ?? this.nodesLimit ?? 800));
          this.send(`go nodes ${nodes}`);
        } else if (opts.moveTimeMs) {
          this.send(`go movetime ${Math.max(50, Math.min(10000, opts.moveTimeMs))}`);
        } else if (opts.nodes) {
          this.send(`go nodes ${Math.max(100, opts.nodes)}`);
        } else {
          const depth = Math.max(1, Math.min(30, opts.depth ?? 18));
          this.send(`go depth ${depth}`);
        }
      });
    });
  }

  async chooseMove(
    fen: string,
    opts: { elo?: number; skillLevel?: number; moveTimeMs?: number; nodes?: number } = {}
  ): Promise<{ bestMove: string; evalCp?: number }> {
    const ev = await this.evaluate(fen, {
      multiPv: 1,
      elo: opts.elo,
      skillLevel: opts.skillLevel,
      moveTimeMs: this.kind === 'lc0' ? undefined : (opts.moveTimeMs ?? 400),
      nodes: this.kind === 'lc0' ? (opts.nodes ?? this.nodesLimit ?? 400) : undefined,
    });
    const bestMove = ev.bestMoveUci ?? ev.lines[0]?.pvUci[0] ?? '';
    return { bestMove, evalCp: ev.lines[0]?.scoreCp };
  }

  async benchmark(engineId: string, opts: { nodesLimit?: number } = {}): Promise<EngineBenchmarkResult> {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    await this.start();
    const t0 = performance.now();
    const ev = await this.evaluate(startFen, {
      multiPv: 1,
      depth: this.kind === 'lc0' ? undefined : 14,
      nodes: this.kind === 'lc0' ? (opts.nodesLimit ?? 400) : undefined,
    });
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    const nodes = ev.nodes ?? ev.lines[0]?.nodes ?? 0;
    const nps = ev.nps ?? ev.lines[0]?.nps ?? Math.round((nodes / elapsedMs) * 1000);

    return {
      engineId,
      engineName: this.engineName,
      kind: this.kind,
      backend: this.backend,
      depth: ev.depth,
      nodes,
      nps,
      elapsedMs,
    };
  }

  async quit(): Promise<void> {
    this.stop();
    const proc = this.proc;
    this.started = false;
    this.proc = null;

    if (this.rl) {
      this.rl.removeAllListeners();
      this.rl.close();
      this.rl = null;
    }
    this.lineListeners.clear();

    if (!proc || proc.killed) return;

    try {
      if (proc.stdin.writable) {
        proc.stdin.write('quit\n');
        proc.stdin.end();
      }
    } catch {
      // ignore
    }

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = setTimeout(() => {
        try {
          if (!proc.killed) proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        finish();
      }, 800);

      proc.once('exit', () => {
        clearTimeout(timer);
        finish();
      });
    });
  }
}

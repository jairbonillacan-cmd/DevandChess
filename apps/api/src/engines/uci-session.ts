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

const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const LC0_FORBIDDEN_OPTIONS = new Set(['hash', 'uci_limitstrength', 'uci_elo', 'skill level']);

function hasMultiPvLineChanged(prev: RawMultiPVLine | undefined, next: RawMultiPVLine): boolean {
  if (!prev) return true;
  if (prev.depth !== next.depth || prev.scoreCp !== next.scoreCp || prev.scoreMate !== next.scoreMate) {
    return true;
  }
  if (prev.wdl || next.wdl) {
    if (
      !prev.wdl ||
      !next.wdl ||
      prev.wdl[0] !== next.wdl[0] ||
      prev.wdl[1] !== next.wdl[1] ||
      prev.wdl[2] !== next.wdl[2]
    ) {
      return true;
    }
  }
  if (prev.pvUci.length !== next.pvUci.length) return true;
  for (let i = 0; i < prev.pvUci.length; i++) {
    if (prev.pvUci[i] !== next.pvUci[i]) return true;
  }
  return false;
}

function parseUciInfoLine(line: string, isBlackToMove: boolean): RawMultiPVLine | null {
  if (!line.startsWith('info ')) return null;
  if (line.includes(' string ')) return null;
  // Fast-reject currmove / hashfull / nps-only info lines without allocating token arrays
  if (!line.includes(' score ') && !line.includes(' pv ')) return null;

  const tokens = line.trim().split(/\s+/);
  let multipv = 1;
  let depth = 0;
  let seldepth: number | undefined;
  let nodes: number | undefined;
  let nps: number | undefined;
  let scoreCp: number | undefined;
  let scoreMate: number | undefined;
  let wdl: [number, number, number] | undefined;
  const pvUci: string[] = [];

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
      for (let j = i + 1; j < tokens.length && pvUci.length < 14; j++) {
        const mv = tokens[j];
        if (UCI_MOVE_RE.test(mv)) {
          pvUci.push(mv);
        }
      }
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
    pvUci,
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
  private startPromise: Promise<void> | null = null;
  private searching = false;
  private dirty = false;
  private limitStrength = false;
  private currentElo: number | null = null;
  private currentSkillLevel = 20;
  private supportedOptions = new Set<string>();
  private lineListeners = new Set<(line: string) => void>();
  private waiterCancels = new Set<(err: Error) => void>();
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
    return Boolean(this.proc && !this.proc.killed && this.proc.exitCode === null && this.started);
  }

  isDirty(): boolean {
    return this.dirty;
  }

  private cancelWaiters(reason: Error): void {
    if (this.waiterCancels.size === 0) return;
    const cancels = [...this.waiterCancels];
    this.waiterCancels.clear();
    for (const cancel of cancels) {
      cancel(reason);
    }
  }

  private send(cmd: string): void {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null && this.proc.stdin.writable) {
      try {
        this.proc.stdin.write(`${cmd}\n`);
      } catch {
        // ignore broken pipe race during shutdown
      }
    }
  }

  private waitForToken(predicate: (line: string) => boolean, timeoutMs = 15000): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.proc || this.proc.killed || this.proc.exitCode !== null) {
        reject(new Error(`UCI process ${this.engineName} is not running`));
        return;
      }

      let done = false;
      const cleanup = () => {
        clearTimeout(timer);
        this.lineListeners.delete(onLine);
        this.waiterCancels.delete(onCancel);
      };

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error(`UCI timeout waiting for ${this.engineName} (${timeoutMs}ms)`));
      }, timeoutMs);
      timer.unref?.();

      const onCancel = (err: Error) => {
        if (done) return;
        done = true;
        cleanup();
        reject(err);
      };

      const onLine = (line: string) => {
        if (done) return;
        if (predicate(line)) {
          done = true;
          cleanup();
          resolve(line);
        }
      };

      this.lineListeners.add(onLine);
      this.waiterCancels.add(onCancel);
    });
  }

  private setOptionIfSupported(name: string, value: string | number | boolean): void {
    const key = name.toLowerCase();
    // Strict hardware & protocol rule: NEVER send Stockfish-only options to Lc0!
    if (this.kind === 'lc0' && LC0_FORBIDDEN_OPTIONS.has(key)) {
      return;
    }
    if (this.supportedOptions.size === 0 || this.supportedOptions.has(key)) {
      this.send(`setoption name ${name} value ${value}`);
    }
  }

  async syncReady(): Promise<void> {
    if (!this.isRunning() || !this.dirty) return;
    await this.runSerialized(async () => {
      if (!this.isRunning() || !this.dirty) return;
      const ready = this.waitForToken((l) => l === 'readyok', 10000);
      this.send('isready');
      await ready;
      this.dirty = false;
    });
  }

  async start(): Promise<void> {
    if (this.started && this.proc && !this.proc.killed) return;
    if (this.startPromise) return this.startPromise;

    this.startPromise = this.startInternal().finally(() => {
      this.startPromise = null;
    });
    return this.startPromise;
  }

  private async startInternal(): Promise<void> {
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
    this.searching = false;
    this.dirty = false;
    this.limitStrength = false;
    this.currentElo = null;
    this.currentSkillLevel = 20;

    // Prevent EPIPE exceptions on shutdown and stderr pipe backpressure deadlocks (especially Lc0 DirectML)
    child.stdin.on('error', () => {});
    child.stderr.on('error', () => {});
    child.stderr.resume();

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

    const handleTermination = (reason: Error) => {
      if (this.proc !== child) return;
      this.started = false;
      this.searching = false;
      this.dirty = false;
      this.proc = null;
      if (this.rl === rl) {
        rl.removeAllListeners();
        rl.close();
        this.rl = null;
      }
      const activeCancel = this.activeSearchCancel;
      this.activeSearchCancel = null;
      if (activeCancel) {
        activeCancel();
      }
      this.cancelWaiters(reason);
    };

    child.on('error', (err) => {
      handleTermination(err instanceof Error ? err : new Error(String(err)));
    });

    child.on('exit', (code, signal) => {
      handleTermination(
        new Error(
          `UCI process ${this.engineName} exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`
        )
      );
    });

    try {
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
      this.dirty = false;
    } catch (err) {
      await this.quit().catch(() => {});
      throw err;
    }
  }

  stop(): void {
    if (this.activeSearchCancel) {
      this.dirty = true;
      this.activeSearchCancel();
      this.activeSearchCancel = null;
      return;
    }
    if (this.searching && this.proc && !this.proc.killed) {
      this.searching = false;
      this.dirty = true;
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

      let optionsChanged = false;
      const targetMultiPv = Math.max(1, Math.min(5, opts.multiPv ?? this.multiPv));
      if (targetMultiPv !== this.multiPv) {
        this.multiPv = targetMultiPv;
        this.setOptionIfSupported('MultiPV', targetMultiPv);
        optionsChanged = true;
      }

      // Strength limiting only applies to Stockfish (never Lc0!)
      if (this.kind === 'stockfish') {
        if (opts.elo !== undefined) {
          const clampedElo = Math.max(1320, Math.min(3190, Math.round(opts.elo)));
          if (!this.limitStrength) {
            this.setOptionIfSupported('UCI_LimitStrength', 'true');
            this.limitStrength = true;
            optionsChanged = true;
          }
          if (this.currentElo !== clampedElo) {
            this.setOptionIfSupported('UCI_Elo', clampedElo);
            this.currentElo = clampedElo;
            optionsChanged = true;
          }
        } else {
          if (this.limitStrength) {
            this.setOptionIfSupported('UCI_LimitStrength', 'false');
            this.limitStrength = false;
            this.currentElo = null;
            optionsChanged = true;
          }
          const targetSkill =
            opts.skillLevel !== undefined ? Math.max(0, Math.min(20, Math.round(opts.skillLevel))) : 20;
          if (this.currentSkillLevel !== targetSkill) {
            this.setOptionIfSupported('Skill Level', targetSkill);
            this.currentSkillLevel = targetSkill;
            optionsChanged = true;
          }
        }
      }

      // Sync via isready ONLY when options changed or a prior search was interrupted.
      // A freshly pre-warmed idle standby session skips this extra round-trip completely.
      if (optionsChanged || this.dirty) {
        const ready = this.waitForToken((l) => l === 'readyok', 10000);
        this.send('isready');
        await ready;
        this.dirty = false;
      }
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
      const throttleMs = this.kind === 'lc0' ? 60 : 50;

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
          this.searching = false;
          this.dirty = true;
          clearEmitTimer();
          this.lineListeners.delete(onLine);
          this.activeSearchCancel = null;
          this.send('stop');
          resolve(buildEval());
        }, timeoutMs);
        timer.unref?.();

        const finish = (bestMove?: string, interrupted = false) => {
          if (settled) return;
          settled = true;
          this.searching = false;
          if (interrupted) this.dirty = true;
          clearTimeout(timer);
          clearEmitTimer();
          this.lineListeners.delete(onLine);
          this.activeSearchCancel = null;
          const ev = buildEval(bestMove);
          resolve(ev);
        };

        this.activeSearchCancel = () => {
          this.send('stop');
          finish(undefined, true);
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
              // Guard against async UCI engines (notably Lc0 DirectML) flushing trailing
              // info lines from a cancelled previous search after `isready` / `readyok`.
              if (parsed.pvUci.length > 0 && resolvePvSan(parsed.pvUci).length === 0) {
                return;
              }
              const prev = lineMap.get(parsed.multipv);
              if (parsed.pvUci.length === 0 && prev && prev.pvUci.length > 0) {
                parsed.pvUci = prev.pvUci;
              }
              const changed = hasMultiPvLineChanged(prev, parsed);
              lineMap.set(parsed.multipv, parsed);
              if (parsed.depth > bestDepth) bestDepth = parsed.depth;
              if (parsed.nodes) latestNodes = parsed.nodes;
              if (parsed.nps) latestNps = parsed.nps;
              if (changed) {
                scheduleUpdate();
              }
            }
          } else if (line.startsWith('bestmove ')) {
            const bestMove = line.split(/\s+/)[1];
            const validBest = bestMove && bestMove !== '(none)' ? bestMove : undefined;
            if (validBest && lineMap.size === 0 && uciListToSanList(fen, [validBest]).length === 0) {
              return;
            }
            finish(validBest);
          }
        };

        this.lineListeners.add(onLine);
        this.searching = true;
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
    this.searching = false;
    this.dirty = false;
    this.proc = null;

    this.cancelWaiters(new Error(`UCI session ${this.engineName} closed`));

    if (this.rl) {
      this.rl.removeAllListeners();
      this.rl.close();
      this.rl = null;
    }
    this.lineListeners.clear();

    if (!proc || proc.killed || proc.exitCode !== null || proc.signalCode !== null) return;

    try {
      if (proc.stdin.writable) {
        proc.stdin.write('quit\n');
        proc.stdin.end();
      }
    } catch {
      // ignore
    }

    await new Promise<void>((resolve) => {
      if (proc.exitCode !== null || proc.signalCode !== null) {
        resolve();
        return;
      }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = setTimeout(() => {
        try {
          if (!proc.killed && proc.exitCode === null) proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        finish();
      }, 600);
      timer.unref?.();

      proc.once('exit', () => {
        clearTimeout(timer);
        finish();
      });
    });
  }
}

/* ---------- Warm Standby Stockfish 19 Pool (0% idle CPU, < 50ms first eval) ---------- */

export interface WarmStockfishConfig {
  binaryPath?: string;
  threads?: number;
  hashMb?: number;
  multiPv?: number;
  name?: string;
  backend?: string;
}

export interface WarmPoolStatus {
  enabled: boolean;
  warming: boolean;
  ready: boolean;
  warmUpMs: number | null;
  hits: number;
  misses: number;
  returns: number;
  binaryPath: string | null;
}

export interface WarmUciSessionLike {
  readonly kind: Exclude<EngineKind, 'maia3'>;
  isRunning(): boolean;
  start(): Promise<void>;
  stop(): void;
  quit(): Promise<void>;
  isDirty?(): boolean;
  syncReady?(): Promise<void>;
}

export function isWarmStockfishTestEnv(): boolean {
  return (
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.VITEST) ||
    process.env.ESCAQUE_DISABLE_WARM_STOCKFISH === '1'
  );
}

export function normalizeWarmStockfishConfig(
  config: WarmStockfishConfig = {}
): Required<WarmStockfishConfig> {
  return {
    binaryPath: config.binaryPath || findStockfishBinary() || '',
    threads: Math.max(1, Math.min(8, config.threads ?? 4)),
    hashMb: Math.max(16, Math.min(2048, config.hashMb ?? 512)),
    multiPv: Math.max(1, Math.min(5, config.multiPv ?? 3)),
    name: config.name || 'Stockfish 19 NNUE',
    backend: config.backend || 'cpu-avx2',
  };
}

function buildStockfishPoolKey(cfg: Required<WarmStockfishConfig>): string {
  // MultiPV is changed dynamically via setoption, so standby matches across MultiPV values.
  return `${path.resolve(cfg.binaryPath).toLowerCase()}|t=${cfg.threads}|h=${cfg.hashMb}|b=${cfg.backend}`;
}

export class StockfishWarmPool<TSession extends WarmUciSessionLike = UciSession> {
  private standby: TSession | null = null;
  private standbyKey = '';
  private standbyBinary: string | null = null;
  private warmingPromise: Promise<boolean> | null = null;
  private warmingKey = '';
  private shuttingDown = false;
  private forcedInTest = false;
  private warmUpMs: number | null = null;
  private hits = 0;
  private misses = 0;
  private returns = 0;

  private readonly createSession: (cfg: Required<WarmStockfishConfig>) => TSession;
  private readonly checkBinaryExists: (binaryPath: string) => boolean;

  constructor(opts?: {
    createSession?: (cfg: Required<WarmStockfishConfig>) => TSession;
    checkBinaryExists?: (binaryPath: string) => boolean;
  }) {
    this.createSession =
      opts?.createSession ??
      ((cfg) =>
        new UciSession({
          kind: 'stockfish',
          binaryPath: cfg.binaryPath,
          threads: cfg.threads,
          hashMb: cfg.hashMb,
          multiPv: cfg.multiPv,
          name: cfg.name,
          backend: cfg.backend,
        }) as unknown as TSession);
    this.checkBinaryExists = opts?.checkBinaryExists ?? ((p) => Boolean(p) && fs.existsSync(p));
  }

  getStatus(): WarmPoolStatus {
    const alive = Boolean(this.standby?.isRunning());
    if (this.standby && !alive) {
      this.standby = null;
      this.standbyKey = '';
      this.standbyBinary = null;
    }
    return {
      enabled: !this.shuttingDown && (!isWarmStockfishTestEnv() || this.forcedInTest),
      warming: this.warmingPromise !== null,
      ready: alive,
      warmUpMs: this.warmUpMs,
      hits: this.hits,
      misses: this.misses,
      returns: this.returns,
      binaryPath: this.standbyBinary,
    };
  }

  async warmUp(config: WarmStockfishConfig = {}, opts?: { force?: boolean }): Promise<boolean> {
    if (!opts?.force && isWarmStockfishTestEnv()) {
      return false;
    }
    if (opts?.force) {
      this.shuttingDown = false;
      this.forcedInTest = true;
    }
    if (this.shuttingDown) {
      return false;
    }

    const resolved = normalizeWarmStockfishConfig(config);
    if (!resolved.binaryPath || !this.checkBinaryExists(resolved.binaryPath)) {
      return false;
    }

    const key = buildStockfishPoolKey(resolved);
    if (this.standby?.isRunning() && this.standbyKey === key) {
      return true;
    }
    if (this.warmingPromise && this.warmingKey === key) {
      return this.warmingPromise;
    }

    // If config changed while an old standby exists, dispose the old one first.
    if (this.standby) {
      const old = this.standby;
      this.standby = null;
      this.standbyKey = '';
      this.standbyBinary = null;
      await old.quit().catch(() => {});
    }

    const t0 = performance.now();
    this.warmingKey = key;
    let task: Promise<boolean> | null = null;
    task = (async (): Promise<boolean> => {
      const session = this.createSession(resolved);
      try {
        await session.start();
        if (this.shuttingDown || this.warmingKey !== key) {
          await session.quit().catch(() => {});
          return false;
        }
        this.standby = session;
        this.standbyKey = key;
        this.standbyBinary = resolved.binaryPath;
        this.warmUpMs = Math.max(1, Math.round(performance.now() - t0));
        return true;
      } catch {
        await session.quit().catch(() => {});
        return false;
      } finally {
        if (this.warmingPromise === task) {
          this.warmingPromise = null;
          this.warmingKey = '';
        }
      }
    })();

    this.warmingPromise = task;
    return task;
  }

  async acquire(config: WarmStockfishConfig = {}): Promise<TSession | null> {
    if (this.shuttingDown) {
      this.misses++;
      return null;
    }

    const resolved = normalizeWarmStockfishConfig(config);
    if (!resolved.binaryPath) {
      this.misses++;
      return null;
    }
    const key = buildStockfishPoolKey(resolved);

    // Drop stale dead standby reference immediately
    if (this.standby && !this.standby.isRunning()) {
      this.standby = null;
      this.standbyKey = '';
      this.standbyBinary = null;
    }

    // Fast path: standby is already hot & waiting at 0% idle CPU
    if (this.standby && this.standbyKey === key) {
      const readySession = this.standby;
      this.standby = null;
      this.standbyKey = '';
      this.standbyBinary = null;
      this.hits++;
      return readySession;
    }

    // Coalesce if background warm-up is already in progress for the same config
    if (this.warmingPromise && this.warmingKey === key) {
      await this.warmingPromise.catch(() => false);
      if (this.standby?.isRunning() && this.standbyKey === key) {
        const readySession = this.standby;
        this.standby = null;
        this.standbyKey = '';
        this.standbyBinary = null;
        this.hits++;
        return readySession;
      }
    }

    this.misses++;
    return null;
  }

  async release(session: TSession, config: WarmStockfishConfig = {}): Promise<void> {
    session.stop();
    const resolved = normalizeWarmStockfishConfig(config);
    const canRecycle =
      !this.shuttingDown &&
      (!isWarmStockfishTestEnv() || this.forcedInTest) &&
      session.kind === 'stockfish' &&
      session.isRunning() &&
      !this.standby &&
      !this.warmingPromise &&
      Boolean(resolved.binaryPath);

    if (canRecycle) {
      this.standby = session;
      this.standbyKey = buildStockfishPoolKey(resolved);
      this.standbyBinary = resolved.binaryPath;
      this.returns++;
      // If the recycled session was interrupted mid-search, drain stop -> readyok in the
      // background so the next acquire() skips isready completely on its critical path.
      if (session.isDirty?.()) {
        void session.syncReady?.().catch(() => {});
      }
      return;
    }

    await session.quit().catch(() => {});
  }

  async invalidate(): Promise<void> {
    this.warmingKey = '';
    const inflight = this.warmingPromise;
    this.warmingPromise = null;
    const current = this.standby;
    this.standby = null;
    this.standbyKey = '';
    this.standbyBinary = null;
    if (inflight) {
      await inflight.catch(() => false);
    }
    if (current) {
      await current.quit().catch(() => {});
    }
    if (this.standby) {
      const late = this.standby as TSession;
      this.standby = null;
      this.standbyKey = '';
      this.standbyBinary = null;
      await late.quit().catch(() => {});
    }
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    await this.invalidate();
  }
}

export const stockfishWarmPool = new StockfishWarmPool();

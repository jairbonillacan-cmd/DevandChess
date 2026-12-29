import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import readline from 'node:readline';
import {
  type BloodCoachData,
  type BloodCoachRequest,
  type BloodCommand,
  type BloodEnvelope,
  type BloodHealthData,
  type BloodInspectFenData,
  type BloodInspectFenRequest,
  type BloodMetricsData,
  type BloodMetricsRequest,
  type BloodNotationData,
  type BloodNotationRequest,
  type BloodStatus,
  type BloodZobristData,
  type BloodZobristRequest,
  tsBloodCoach,
  tsBloodHealth,
  tsBloodInspectFen,
  tsBloodMetrics,
  tsBloodNotation,
  tsBloodZobrist,
} from '@escaque/shared';
import { findBloodBinary } from '../paths.js';

interface PendingRequest {
  resolve: (value: BloodEnvelope<unknown>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const DEFAULT_COMMANDS: BloodCommand[] = ['health', 'notation', 'inspect-fen', 'metrics', 'zobrist', 'coach'];

class BloodBridge {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private rl: readline.Interface | null = null;
  private pending = new Map<string, PendingRequest>();
  private reqCounter = 0;
  private binaryPath: string | null = null;
  private mode: 'blood-native' | 'ts-fallback' = 'ts-fallback';
  private version = '1.0.0';
  private bloodVersion = 'ts-fallback';
  private commands: BloodCommand[] = DEFAULT_COMMANDS;
  private requestsServed = 0;
  private lastPingMs = 0;
  private lastError: string | null = null;
  private startingPromise: Promise<boolean> | null = null;
  private crashCount = 0;
  private lastProbeAttempt = 0;

  private cleanupProcess(): void {
    for (const [id, item] of this.pending.entries()) {
      clearTimeout(item.timer);
      item.reject(new Error('Blood daemon process terminated'));
      this.pending.delete(id);
    }
    if (this.rl) {
      this.rl.removeAllListeners();
      this.rl.close();
      this.rl = null;
    }
    if (this.proc) {
      this.proc.removeAllListeners();
      try {
        if (!this.proc.killed) {
          this.proc.kill();
        }
      } catch {
        // ignore
      }
      this.proc = null;
    }
  }

  async ensureConnected(forceRefresh = false): Promise<boolean> {
    if (this.proc && !this.proc.killed && this.mode === 'blood-native' && !forceRefresh) {
      return true;
    }

    if (this.startingPromise) {
      return this.startingPromise;
    }

    const now = Date.now();
    // Avoid spawning storm if binary isn't built yet or crashed repeatedly; re-probe every 2s
    if (!forceRefresh && now - this.lastProbeAttempt < 2000 && this.crashCount >= 2) {
      return false;
    }
    this.lastProbeAttempt = now;

    const detected = findBloodBinary();
    if (!detected) {
      this.binaryPath = null;
      this.mode = 'ts-fallback';
      this.bloodVersion = 'ts-fallback';
      return false;
    }

    if (forceRefresh && this.proc) {
      await this.shutdown();
    }

    this.startingPromise = this.spawnDaemon(detected).finally(() => {
      this.startingPromise = null;
    });
    return this.startingPromise;
  }

  private async spawnDaemon(binPath: string): Promise<boolean> {
    this.cleanupProcess();
    try {
      const child = spawn(binPath, ['serve'], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      this.proc = child;
      this.binaryPath = binPath;

      const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
      this.rl = rl;

      rl.on('line', (rawLine) => {
        const line = rawLine.trim();
        if (!line) return;
        try {
          const parsed = JSON.parse(line) as BloodEnvelope<unknown>;
          const id = parsed.id;
          if (id && this.pending.has(id)) {
            const p = this.pending.get(id)!;
            this.pending.delete(id);
            clearTimeout(p.timer);
            p.resolve(parsed);
          }
        } catch (err) {
          this.lastError = `Malformed JSON from escaque-blood: ${err instanceof Error ? err.message : String(err)}`;
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        const msg = chunk.toString('utf8').trim();
        if (msg) this.lastError = msg.slice(0, 300);
      });

      child.on('exit', (code) => {
        if (this.proc === child) {
          this.cleanupProcess();
          this.mode = 'ts-fallback';
          if (code !== 0 && code !== null) {
            this.crashCount++;
            this.lastError = `escaque-blood exited with code ${code}`;
          }
        }
      });

      child.on('error', (err) => {
        if (this.proc === child) {
          this.cleanupProcess();
          this.mode = 'ts-fallback';
          this.crashCount++;
          this.lastError = err.message;
        }
      });

      // Verify daemon liveness with health ping
      const t0 = performance.now();
      const healthResp = await this.sendRaw<BloodHealthData>('health', {});
      this.lastPingMs = Number((performance.now() - t0).toFixed(2));

      if (healthResp.ok) {
        this.mode = 'blood-native';
        this.version = healthResp.data.version || '1.0.0';
        this.bloodVersion = healthResp.data.bloodVersion || '0.0.26';
        this.commands =
          Array.isArray(healthResp.data.commands) && healthResp.data.commands.length > 0
            ? healthResp.data.commands
            : DEFAULT_COMMANDS;
        this.crashCount = 0;
        this.lastError = null;
        return true;
      }

      this.lastError = healthResp.error.message;
      this.cleanupProcess();
      this.mode = 'ts-fallback';
      return false;
    } catch (err) {
      this.cleanupProcess();
      this.mode = 'ts-fallback';
      this.crashCount++;
      this.lastError = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  private sendRaw<T>(cmd: BloodCommand, payload: unknown, timeoutMs = 2500): Promise<BloodEnvelope<T>> {
    return new Promise((resolve, reject) => {
      if (!this.proc || this.proc.killed || !this.proc.stdin.writable) {
        reject(new Error('Blood daemon is not running'));
        return;
      }
      const id = String(++this.reqCounter);
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Blood command '${cmd}' timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (v: BloodEnvelope<unknown>) => void,
        reject,
        timer,
      });

      const line = `${JSON.stringify({ id, cmd, payload })}\n`;
      this.proc.stdin.write(line, 'utf8', (err) => {
        if (err) {
          this.pending.delete(id);
          clearTimeout(timer);
          reject(err);
        }
      });
    });
  }

  private async callCommand<T>(
    cmd: BloodCommand,
    payload: unknown,
    fallbackFn: () => T
  ): Promise<{ data: T; mode: 'blood-native' | 'ts-fallback'; latencyMs: number }> {
    const t0 = performance.now();
    const connected = await this.ensureConnected();

    if (connected) {
      try {
        const resp = await this.sendRaw<T>(cmd, payload);
        if (resp.ok) {
          this.requestsServed++;
          const latencyMs = Number((performance.now() - t0).toFixed(2));
          if (cmd === 'health') this.lastPingMs = latencyMs;
          return { data: resp.data, mode: 'blood-native', latencyMs };
        }
        // Surface real domain errors (like INVALID_FEN) cleanly without silently swallowing
        if (resp.error.code === 'INVALID_FEN' || resp.error.code === 'INVALID_ARGS') {
          throw new Error(`${resp.error.code}: ${resp.error.message}`);
        }
        this.lastError = `${resp.error.code}: ${resp.error.message}`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.startsWith('INVALID_FEN:') || msg.startsWith('INVALID_ARGS:')) {
          throw err;
        }
        this.lastError = msg;
        this.cleanupProcess();
        this.mode = 'ts-fallback';
      }
    }

    const data = fallbackFn();
    this.requestsServed++;
    const latencyMs = Number((performance.now() - t0).toFixed(2));
    return { data, mode: 'ts-fallback', latencyMs };
  }

  async health(): Promise<BloodHealthData> {
    const res = await this.callCommand<BloodHealthData>('health', {}, () => tsBloodHealth());
    return res.data;
  }

  async notation(req: BloodNotationRequest): Promise<BloodNotationData> {
    const res = await this.callCommand<BloodNotationData>('notation', req, () => tsBloodNotation(req));
    return res.data;
  }

  async inspectFen(req: BloodInspectFenRequest): Promise<BloodInspectFenData> {
    const res = await this.callCommand<BloodInspectFenData>('inspect-fen', req, () => tsBloodInspectFen(req));
    return res.data;
  }

  async metrics(req: BloodMetricsRequest): Promise<BloodMetricsData> {
    const normalized: BloodMetricsRequest = {
      evalBeforeCp: Math.round(req.evalBeforeCp),
      evalAfterCp: Math.round(req.evalAfterCp),
      mateBefore: req.mateBefore ?? null,
      mateAfter: req.mateAfter ?? null,
      color: req.color === 'b' ? 'b' : 'w',
      isBestMove: Boolean(req.isBestMove),
      isBook: Boolean(req.isBook),
      isSacrifice: Boolean(req.isSacrifice),
    };
    const res = await this.callCommand<BloodMetricsData>('metrics', normalized, () =>
      tsBloodMetrics(normalized)
    );
    return res.data;
  }

  async zobrist(req: BloodZobristRequest): Promise<BloodZobristData> {
    const res = await this.callCommand<BloodZobristData>('zobrist', req, () => tsBloodZobrist(req));
    return res.data;
  }

  async coach(req: BloodCoachRequest): Promise<BloodCoachData> {
    const inferredColor = req.color ?? (req.fenBefore.split(' ')[1] === 'b' ? 'b' : 'w');
    const normalized: BloodCoachRequest = {
      fenBefore: req.fenBefore,
      fenAfter: req.fenAfter ?? req.fenBefore,
      moveSan: req.moveSan ?? '',
      bestMoveSan: req.bestMoveSan ?? '',
      evalBeforeCp: Math.round(req.evalBeforeCp ?? 0),
      evalAfterCp: Math.round(req.evalAfterCp ?? req.evalBeforeCp ?? 0),
      mateAfter: req.mateAfter ?? null,
      color: inferredColor,
      classification: req.classification ?? 'good',
      ply: req.ply ?? 1,
      notation: req.notation ?? 'es',
    };
    const res = await this.callCommand<BloodCoachData>('coach', normalized, () => tsBloodCoach(normalized));
    return res.data;
  }

  async getStatus(forceProbe = false): Promise<BloodStatus> {
    const t0 = performance.now();
    await this.ensureConnected(forceProbe);
    if (this.mode === 'blood-native') {
      try {
        const resp = await this.sendRaw<BloodHealthData>('health', {});
        if (resp.ok) {
          this.lastPingMs = Number((performance.now() - t0).toFixed(2));
          this.version = resp.data.version || this.version;
          this.bloodVersion = resp.data.bloodVersion || this.bloodVersion;
        }
      } catch {
        this.mode = 'ts-fallback';
      }
    } else {
      this.lastPingMs = Number((performance.now() - t0).toFixed(2));
    }

    return {
      mode: this.mode,
      binaryPath: this.binaryPath ?? findBloodBinary(),
      version: this.version,
      bloodVersion: this.bloodVersion,
      pingMs: this.lastPingMs,
      requestsServed: this.requestsServed,
      commands: this.commands,
      lastError: this.lastError,
    };
  }

  async shutdown(): Promise<void> {
    if (this.proc && !this.proc.killed && this.proc.stdin.writable) {
      try {
        this.proc.stdin.write(`${JSON.stringify({ id: 'quit', cmd: 'quit', payload: {} })}\n`);
        this.proc.stdin.end();
      } catch {
        // ignore
      }
      await new Promise((r) => setTimeout(r, 80));
    }
    this.cleanupProcess();
  }
}

export const bloodBridge = new BloodBridge();

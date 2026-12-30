import { describe, expect, it, vi } from 'vitest';
import {
  isWarmStockfishTestEnv,
  StockfishWarmPool,
  type UciSession,
  type WarmUciSessionLike,
} from './engines/uci-session.js';
import { findStockfishBinary } from './paths.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

class FakeUciSession implements WarmUciSessionLike {
  readonly kind = 'stockfish' as const;
  started = false;
  startCalls = 0;
  stopCalls = 0;
  quitCalls = 0;
  private readonly startDelayMs: number;

  constructor(startDelayMs = 0) {
    this.startDelayMs = startDelayMs;
  }

  isRunning(): boolean {
    return this.started;
  }

  async start(): Promise<void> {
    this.startCalls++;
    if (this.startDelayMs > 0) {
      await new Promise((r) => setTimeout(r, this.startDelayMs));
    }
    this.started = true;
  }

  stop(): void {
    this.stopCalls++;
  }

  async quit(): Promise<void> {
    this.quitCalls++;
    this.started = false;
  }
}

describe('StockfishWarmPool Standby Lifecycle', () => {
  it('respeta automáticamente el entorno Vitest/test sin spawnear procesos salvo force:true', async () => {
    expect(isWarmStockfishTestEnv()).toBe(true);
    const factory = vi.fn(() => new FakeUciSession());
    const pool = new StockfishWarmPool<FakeUciSession>({
      createSession: factory,
      checkBinaryExists: () => true,
    });

    const warmed = await pool.warmUp({ binaryPath: '/fake/stockfish.exe' });
    expect(warmed).toBe(false);
    expect(factory).not.toHaveBeenCalled();
    expect(pool.getStatus().ready).toBe(false);
  });

  it('precalienta, entrega en 0ms, coalesce warm-up en vuelo, recicla en release() y cierra sin fugas', async () => {
    const created: FakeUciSession[] = [];
    const pool = new StockfishWarmPool<FakeUciSession>({
      createSession: () => {
        const s = new FakeUciSession(25);
        created.push(s);
        return s;
      },
      checkBinaryExists: () => true,
    });

    const cfg = { binaryPath: '/fake/stockfish.exe', threads: 4, hashMb: 512, multiPv: 3 };

    // 1. Concurrent warmUp + acquire coalesce onto a SINGLE process spawn
    const pWarm1 = pool.warmUp(cfg, { force: true });
    const pWarm2 = pool.warmUp(cfg, { force: true });
    const pAcq = pool.acquire({ ...cfg, multiPv: 2 }); // different multiPv still hits same warm process

    const [w1, w2, session] = await Promise.all([pWarm1, pWarm2, pAcq]);
    expect(w1).toBe(true);
    expect(w2).toBe(true);
    expect(created).toHaveLength(1);
    expect(session).toBe(created[0]);
    expect(pool.getStatus().hits).toBe(1);
    expect(pool.getStatus().ready).toBe(false); // checked out

    // 2. Second concurrent acquire while standby is empty returns null (miss)
    const miss = await pool.acquire(cfg);
    expect(miss).toBeNull();
    expect(pool.getStatus().misses).toBe(1);

    // 3. Returning healthy session recycles it into standby at 0% idle CPU
    await pool.release(session!, cfg);
    expect(session!.stopCalls).toBe(1);
    expect(session!.quitCalls).toBe(0);
    expect(pool.getStatus().ready).toBe(true);
    expect(pool.getStatus().returns).toBe(1);

    // 4. Returning a second extra session while standby is occupied quits it cleanly (zero leak)
    const extra = new FakeUciSession();
    await extra.start();
    await pool.release(extra, cfg);
    expect(extra.quitCalls).toBe(1);

    // 5. Re-acquire gets recycled standby instantly
    const recycled = await pool.acquire(cfg);
    expect(recycled).toBe(session);
    expect(pool.getStatus().hits).toBe(2);

    // 6. Put back and shutdown -> cleanly quits standby
    await pool.release(recycled!, cfg);
    await pool.shutdown();
    expect(session!.quitCalls).toBe(1);
    expect(pool.getStatus().ready).toBe(false);
  });

  it('adjunta al Stockfish 19 precalentado real y emite la primera línea en < 120ms', async () => {
    const bin = findStockfishBinary();
    if (!bin) return;

    const pool = new StockfishWarmPool<UciSession>();
    const cfg = { binaryPath: bin, threads: 4, hashMb: 128, multiPv: 3 };
    let acquired: UciSession | null = null;

    try {
      const ok = await pool.warmUp(cfg, { force: true });
      expect(ok).toBe(true);
      expect(pool.getStatus().ready).toBe(true);

      const t0 = performance.now();
      acquired = await pool.acquire(cfg);
      expect(acquired).not.toBeNull();
      expect(acquired!.isRunning()).toBe(true);

      let firstLineMs = -1;
      const ev = await acquired!.evaluate(START_FEN, {
        depth: 12,
        multiPv: 3,
        onUpdate: (update) => {
          if (firstLineMs < 0 && update.lines.length > 0) {
            firstLineMs = performance.now() - t0;
          }
        },
      });
      if (firstLineMs < 0) firstLineMs = performance.now() - t0;

      expect(ev.lines.length).toBeGreaterThanOrEqual(1);
      expect(ev.bestMoveUci).toMatch(/^[a-h][1-8][a-h][1-8]/);
      expect(firstLineMs).toBeLessThan(120);
    } finally {
      if (acquired) {
        await acquired.quit();
      }
      await pool.shutdown();
    }
  }, 25000);
});

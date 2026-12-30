import type { EngineEvaluation, EngineWsClientMsg, EngineWsServerMsg } from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/sqlite.js';
import { maiaService } from '../engines/maia-service.js';
import { stockfishWarmPool, UciSession, type WarmStockfishConfig } from '../engines/uci-session.js';
import { findLc0Binary, findLc0Weights, findStockfishBinary } from '../paths.js';

interface EngineRow {
  id: string;
  name: string;
  kind: 'stockfish' | 'lc0' | 'maia3' | 'uci';
  binary_path: string;
  weights_path: string;
  backend: string;
  threads: number;
  hash_mb: number;
  multi_pv: number;
  nodes_limit: number;
}

export interface EvalLaneCoalescer {
  enqueue(requestId: string, data: EngineEvaluation): void;
  flushFinal(requestId: string, data: EngineEvaluation): void;
  cancel(): void;
}

export const ENGINE_WS_COALESCE_MS = 75;

/**
 * Leading + trailing coalescer for high-frequency UCI `info` bursts.
 * Guarantees at most ~1 frame per `intervalMs` while ALWAYS flushing the latest
 * depth/MultiPV frame on the trailing edge and emitting `done: true` immediately.
 */
export function createEvalCoalescer(
  engine: 'stockfish' | 'lc0',
  intervalMs: number,
  emit: (msg: EngineWsServerMsg) => void
): EvalLaneCoalescer {
  let latest: { requestId: string; data: EngineEvaluation } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastSentAt = 0;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    enqueue(requestId: string, data: EngineEvaluation) {
      latest = { requestId, data };
      const now = Date.now();
      const elapsed = now - lastSentAt;

      if (elapsed >= intervalMs && timer === null) {
        const next = latest;
        latest = null;
        lastSentAt = now;
        emit({ type: 'eval', engine, requestId: next.requestId, done: false, data: next.data });
        return;
      }

      if (timer === null) {
        timer = setTimeout(
          () => {
            timer = null;
            if (!latest) return;
            const next = latest;
            latest = null;
            lastSentAt = Date.now();
            emit({ type: 'eval', engine, requestId: next.requestId, done: false, data: next.data });
          },
          Math.max(1, intervalMs - elapsed)
        );
      }
    },

    flushFinal(requestId: string, data: EngineEvaluation) {
      clearTimer();
      latest = null;
      lastSentAt = Date.now();
      emit({ type: 'eval', engine, requestId, done: true, data });
    },

    cancel() {
      clearTimer();
      latest = null;
    },
  };
}

function loadEngineRow(id: string | undefined, fallbackKind: 'stockfish' | 'lc0'): EngineRow | null {
  const db = getDb();
  if (id) {
    const row = db.prepare('SELECT * FROM engines WHERE id = ?').get(id) as EngineRow | undefined;
    if (row) return row;
  }
  const byKind = db
    .prepare('SELECT * FROM engines WHERE kind = ? ORDER BY is_default DESC LIMIT 1')
    .get(fallbackKind) as EngineRow | undefined;
  return byKind ?? null;
}

export function resolveDefaultStockfishConfig(): WarmStockfishConfig {
  const row = loadEngineRow(undefined, 'stockfish');
  const binaryPath = row?.binary_path || findStockfishBinary() || '';
  return {
    binaryPath,
    threads: row?.threads ?? 4,
    hashMb: row?.hash_mb ?? 512,
    multiPv: row?.multi_pv ?? 3,
    name: row?.name ?? 'Stockfish 19 NNUE',
    backend: row?.backend ?? 'cpu-avx2',
  };
}

export async function registerEngineWebSocket(app: FastifyInstance): Promise<void> {
  app.get('/ws/engine', { websocket: true }, (socket) => {
    let sfSession: UciSession | null = null;
    let sfEngineKey = '';
    let sfWarmConfig: WarmStockfishConfig | null = null;
    let sfSeq = 0;

    let lc0Session: UciSession | null = null;
    let lc0EngineKey = '';
    let lc0Seq = 0;

    let maiaSeq = 0;
    let closed = false;

    const sendMsg = (msg: EngineWsServerMsg) => {
      if (closed || socket.readyState !== 1) return;
      try {
        socket.send(JSON.stringify(msg));
      } catch {
        // ignore closed socket race
      }
    };

    const sfCoalescer = createEvalCoalescer('stockfish', ENGINE_WS_COALESCE_MS, sendMsg);
    const lc0Coalescer = createEvalCoalescer('lc0', ENGINE_WS_COALESCE_MS, sendMsg);

    const ensureStockfishSession = async (engineId?: string, multiPv?: number): Promise<UciSession> => {
      const row = loadEngineRow(engineId, 'stockfish');
      const binPath = row?.binary_path || findStockfishBinary() || '';
      const kind = row?.kind === 'uci' ? 'uci' : 'stockfish';
      const key = `${row?.id ?? 'stockfish-19'}:${binPath}`;

      if (sfSession && sfEngineKey !== key) {
        if (sfWarmConfig) {
          await stockfishWarmPool.release(sfSession, sfWarmConfig);
        } else {
          await sfSession.quit();
        }
        sfSession = null;
        sfWarmConfig = null;
      }

      if (!sfSession) {
        sfEngineKey = key;
        const warmCfg: WarmStockfishConfig = {
          binaryPath: binPath,
          threads: row?.threads ?? 4,
          hashMb: row?.hash_mb ?? 512,
          multiPv: multiPv ?? row?.multi_pv ?? 3,
          name: row?.name ?? 'Stockfish 19 NNUE',
          backend: row?.backend ?? 'cpu-avx2',
        };

        if (kind === 'stockfish') {
          const warm = await stockfishWarmPool.acquire(warmCfg);
          if (warm) {
            sfSession = warm;
            sfWarmConfig = warmCfg;
            return sfSession;
          }
        }

        sfWarmConfig = kind === 'stockfish' ? warmCfg : null;
        sfSession = new UciSession({
          kind,
          binaryPath: binPath,
          threads: warmCfg.threads,
          hashMb: warmCfg.hashMb,
          multiPv: warmCfg.multiPv,
          name: warmCfg.name,
          backend: warmCfg.backend,
        });
      }
      return sfSession;
    };

    const ensureLc0Session = async (engineId?: string, multiPv?: number): Promise<UciSession> => {
      const row = loadEngineRow(engineId, 'lc0');
      const binPath = row?.binary_path || findLc0Binary() || '';
      const weightsPath = row?.weights_path || findLc0Weights() || '';
      const backend = row?.backend || 'onnx-dml';
      const key = `${row?.id ?? 'lc0-directml'}:${binPath}:${weightsPath}:${backend}`;

      if (lc0Session && lc0EngineKey !== key) {
        await lc0Session.quit();
        lc0Session = null;
      }

      if (!lc0Session) {
        lc0EngineKey = key;
        lc0Session = new UciSession({
          kind: 'lc0',
          binaryPath: binPath,
          weightsPath,
          backend,
          threads: row?.threads ?? 2,
          multiPv: multiPv ?? row?.multi_pv ?? 2,
          nodesLimit: row?.nodes_limit ?? 800,
          name: row?.name ?? 'Leela Chess Zero (DirectML GPU)',
        });
      }
      return lc0Session;
    };

    socket.on('message', (raw: Buffer | string) => {
      let msg: EngineWsClientMsg;
      try {
        msg = JSON.parse(raw.toString()) as EngineWsClientMsg;
      } catch {
        sendMsg({ type: 'error', source: 'protocol', message: 'Mensaje JSON inválido en /ws/engine' });
        return;
      }

      if (msg.type === 'ping') {
        sendMsg({ type: 'pong', ts: Date.now() });
        return;
      }

      if (msg.type === 'stop') {
        const target = msg.engine ?? 'all';
        if (target === 'all' || target === 'stockfish') {
          sfSeq++;
          sfCoalescer.cancel();
          sfSession?.stop();
          sendMsg({ type: 'status', engine: 'stockfish', state: 'idle' });
        }
        if (target === 'all' || target === 'lc0') {
          lc0Seq++;
          lc0Coalescer.cancel();
          lc0Session?.stop();
          sendMsg({ type: 'status', engine: 'lc0', state: 'idle' });
        }
        return;
      }

      if (msg.type === 'analyze') {
        const { requestId, fen, engines } = msg;
        if (!fen || !requestId) {
          sendMsg({
            type: 'error',
            source: 'protocol',
            requestId,
            message: 'fen y requestId son obligatorios',
          });
          return;
        }

        // Lane 1: Stockfish 19 CPU
        if (engines?.stockfish?.enabled) {
          const mySeq = ++sfSeq;
          sfCoalescer.cancel();
          sfSession?.stop();
          const sfCfg = engines.stockfish;
          void (async () => {
            try {
              const session = await ensureStockfishSession(sfCfg.engineId, sfCfg.multiPv);
              if (closed || mySeq !== sfSeq) return;
              sendMsg({ type: 'status', engine: 'stockfish', state: 'running' });

              const finalEval = await session.evaluate(fen, {
                depth: sfCfg.depth ?? 20,
                multiPv: sfCfg.multiPv ?? 3,
                shouldCancel: () => closed || mySeq !== sfSeq,
                onUpdate: (ev) => {
                  if (closed || mySeq !== sfSeq) return;
                  sfCoalescer.enqueue(requestId, ev);
                },
              });

              if (closed || mySeq !== sfSeq) return;
              sfCoalescer.flushFinal(requestId, finalEval);
              sendMsg({ type: 'status', engine: 'stockfish', state: 'idle' });
            } catch (err) {
              if (closed || mySeq !== sfSeq) return;
              sfCoalescer.cancel();
              sendMsg({
                type: 'error',
                source: 'stockfish',
                requestId,
                message: err instanceof Error ? err.message : String(err),
              });
              sendMsg({ type: 'status', engine: 'stockfish', state: 'unavailable' });
            }
          })();
        } else if (engines?.stockfish?.enabled === false) {
          sfSeq++;
          sfCoalescer.cancel();
          sfSession?.stop();
          sendMsg({ type: 'status', engine: 'stockfish', state: 'idle' });
        }

        // Lane 2: Lc0 DirectML GPU (opt-in, nodes-bounded)
        if (engines?.lc0?.enabled) {
          const mySeq = ++lc0Seq;
          lc0Coalescer.cancel();
          lc0Session?.stop();
          const lc0Cfg = engines.lc0;
          void (async () => {
            try {
              const bin = findLc0Binary();
              if (!bin) {
                sendMsg({
                  type: 'status',
                  engine: 'lc0',
                  state: 'unavailable',
                  detail: 'Lc0 no instalado en engines/lc0/',
                });
                return;
              }
              const session = await ensureLc0Session(lc0Cfg.engineId, lc0Cfg.multiPv);
              if (closed || mySeq !== lc0Seq) return;
              sendMsg({ type: 'status', engine: 'lc0', state: 'starting' });

              const finalEval = await session.evaluate(fen, {
                nodes: lc0Cfg.nodes ?? 800,
                multiPv: lc0Cfg.multiPv ?? 2,
                shouldCancel: () => closed || mySeq !== lc0Seq,
                onUpdate: (ev) => {
                  if (closed || mySeq !== lc0Seq) return;
                  lc0Coalescer.enqueue(requestId, ev);
                },
              });

              if (closed || mySeq !== lc0Seq) return;
              lc0Coalescer.flushFinal(requestId, finalEval);
              sendMsg({ type: 'status', engine: 'lc0', state: 'idle' });
            } catch (err) {
              if (closed || mySeq !== lc0Seq) return;
              lc0Coalescer.cancel();
              sendMsg({
                type: 'error',
                source: 'lc0',
                requestId,
                message: err instanceof Error ? err.message : String(err),
              });
              sendMsg({ type: 'status', engine: 'lc0', state: 'unavailable' });
            }
          })();
        } else if (engines?.lc0?.enabled === false) {
          lc0Seq++;
          lc0Coalescer.cancel();
          lc0Session?.stop();
          sendMsg({ type: 'status', engine: 'lc0', state: 'idle' });
        }

        // Lane 3: Maia-3 Human Neural Radar (one-shot ONNX)
        if (engines?.maia?.enabled) {
          const mySeq = ++maiaSeq;
          const maiaCfg = engines.maia;
          void (async () => {
            try {
              if (closed || mySeq !== maiaSeq) return;
              sendMsg({ type: 'status', engine: 'maia3', state: 'running' });
              const prediction = await maiaService.predict({
                fen,
                elo: maiaCfg.elo ?? 1500,
                variant: maiaCfg.variant,
                priorMoves: maiaCfg.priorMoves,
                topK: maiaCfg.topK ?? 5,
              });
              if (closed || mySeq !== maiaSeq) return;
              sendMsg({ type: 'maia', requestId, data: prediction });
              sendMsg({ type: 'status', engine: 'maia3', state: 'idle' });
            } catch (err) {
              if (closed || mySeq !== maiaSeq) return;
              sendMsg({
                type: 'error',
                source: 'maia3',
                requestId,
                message: err instanceof Error ? err.message : String(err),
              });
              sendMsg({ type: 'status', engine: 'maia3', state: 'unavailable' });
            }
          })();
        } else if (engines?.maia?.enabled === false) {
          maiaSeq++;
          sendMsg({ type: 'status', engine: 'maia3', state: 'idle' });
        }
      }
    });

    const cleanup = () => {
      if (closed) return;
      closed = true;
      sfSeq++;
      lc0Seq++;
      maiaSeq++;
      sfCoalescer.cancel();
      lc0Coalescer.cancel();
      const sfToRelease = sfSession;
      const sfCfg = sfWarmConfig;
      sfSession = null;
      sfWarmConfig = null;
      if (sfToRelease) {
        if (sfCfg) {
          void stockfishWarmPool.release(sfToRelease, sfCfg);
        } else {
          void sfToRelease.quit();
        }
      }
      void lc0Session?.quit();
      lc0Session = null;
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });
}

import fs from 'node:fs';
import os from 'node:os';
import {
  type EngineConfig,
  type EngineKind,
  type Lc0Status,
  type MaiaVariant,
  makeNullMoveFen,
} from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/sqlite.js';
import { maiaService } from '../engines/maia-service.js';
import { stockfishWarmPool, UciSession } from '../engines/uci-session.js';
import { findLc0Binary, findLc0Weights, findStockfishBinary } from '../paths.js';
import { sendApiError } from '../utils/http.js';
import { resolveDefaultStockfishConfig } from '../ws/engine-ws.js';

const BUILTIN_ENGINE_IDS = new Set(['stockfish-19', 'lc0-directml', 'maia3-local']);

interface ThreatResult {
  available: boolean;
  reason?: 'in_check' | 'game_over' | 'no_threat';
  nullMoveFen?: string;
  threatMoveUci: string | null;
  threatMoveSan: string | null;
  pvSan: string[];
  scoreCp?: number;
  scoreMate?: number;
  wdl?: [number, number, number];
}

const THREAT_CACHE_MAX = 128;
const threatCache = new Map<string, ThreatResult>();

function mapEngine(row: Record<string, unknown>): EngineConfig {
  const kind = String(row.kind) as EngineKind;
  let binaryPath = String(row.binary_path ?? '');
  let weightsPath = String(row.weights_path ?? '');

  if (kind === 'stockfish' && (!binaryPath || !fs.existsSync(binaryPath))) {
    binaryPath = findStockfishBinary() ?? binaryPath;
  }
  if (kind === 'lc0') {
    if (!binaryPath || !fs.existsSync(binaryPath)) binaryPath = findLc0Binary() ?? binaryPath;
    if (!weightsPath || !fs.existsSync(weightsPath)) weightsPath = findLc0Weights() ?? weightsPath;
  }

  const available =
    kind === 'maia3'
      ? true
      : kind === 'lc0'
        ? Boolean(binaryPath && fs.existsSync(binaryPath) && weightsPath && fs.existsSync(weightsPath))
        : Boolean(binaryPath && fs.existsSync(binaryPath));

  return {
    id: String(row.id),
    name: String(row.name),
    kind,
    binaryPath,
    weightsPath,
    backend: String(row.backend ?? 'cpu'),
    threads: Number(row.threads ?? 4),
    hashMb: Number(row.hash_mb ?? 512),
    multiPv: Number(row.multi_pv ?? 3),
    nodesLimit: Number(row.nodes_limit ?? 800),
    isDefault: Boolean(row.is_default),
    available,
    version: String(row.version ?? ''),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

export function getLc0Status(): Lc0Status {
  const binaryPath = findLc0Binary() ?? '';
  const weightsPath = findLc0Weights() ?? '';
  const db = getDb();
  const row = db
    .prepare("SELECT backend, nodes_limit, version FROM engines WHERE id = 'lc0-directml'")
    .get() as { backend?: string; nodes_limit?: number; version?: string } | undefined;

  return {
    available: Boolean(binaryPath && fs.existsSync(binaryPath) && weightsPath && fs.existsSync(weightsPath)),
    binaryPath,
    weightsPath,
    backend: row?.backend || 'onnx-dml',
    defaultNodes: Number(row?.nodes_limit ?? 800),
    version: row?.version || 'v0.32.1',
  };
}

export async function registerEngineRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/engines', async () => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM engines ORDER BY is_default DESC, created_at ASC').all();
    const cpus = os.cpus();
    return {
      engines: rows.map(mapEngine),
      maia: maiaService.getStatus(),
      lc0: getLc0Status(),
      hardware: {
        cpuModel: cpus[0]?.model?.trim() || 'CPU',
        logicalCores: Math.max(1, cpus.length),
        totalMemoryGb: Math.max(1, Math.round(os.totalmem() / 1024 ** 3)),
      },
    };
  });

  app.post('/api/engines', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as Partial<EngineConfig>;
    if (!body.name || !body.kind) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'name y kind son obligatorios.');
    }
    const kind = body.kind;
    if (!['stockfish', 'lc0', 'maia3', 'uci'].includes(kind)) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'kind inválido (usa stockfish, lc0, maia3 o uci).');
    }
    if (kind !== 'maia3' && (!body.binaryPath || !fs.existsSync(body.binaryPath))) {
      return sendApiError(
        reply,
        400,
        'BINARY_NOT_FOUND',
        `No se encontró el binario en la ruta: ${body.binaryPath ?? '(vacío)'}`
      );
    }

    const id = `eng-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    db.prepare(`
      INSERT INTO engines (id, name, kind, binary_path, weights_path, backend, threads, hash_mb, multi_pv, nodes_limit, is_default, version)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id,
      body.name.trim(),
      kind,
      body.binaryPath ?? '',
      body.weightsPath ?? '',
      body.backend ?? (kind === 'lc0' ? 'onnx-dml' : 'cpu'),
      Math.max(1, Math.min(8, Number(body.threads ?? 2))),
      kind === 'lc0' ? 0 : Math.max(16, Math.min(2048, Number(body.hashMb ?? 256))),
      Math.max(1, Math.min(5, Number(body.multiPv ?? 2))),
      Math.max(0, Math.min(5000, Number(body.nodesLimit ?? (kind === 'lc0' ? 800 : 0)))),
      body.version ?? ''
    );

    const row = db.prepare('SELECT * FROM engines WHERE id = ?').get(id)!;
    return mapEngine(row);
  });

  app.patch('/api/engines/:id', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const existing = db.prepare('SELECT * FROM engines WHERE id = ?').get(id);
    if (!existing) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Motor no encontrado.');
    }

    const body = (req.body ?? {}) as Partial<EngineConfig>;
    const sets: string[] = [];
    const vals: Array<string | number> = [];

    if (body.name !== undefined) {
      sets.push('name = ?');
      vals.push(body.name.trim());
    }
    if (body.binaryPath !== undefined) {
      sets.push('binary_path = ?');
      vals.push(body.binaryPath);
    }
    if (body.weightsPath !== undefined) {
      sets.push('weights_path = ?');
      vals.push(body.weightsPath);
    }
    if (body.backend !== undefined) {
      sets.push('backend = ?');
      vals.push(body.backend);
    }
    if (body.threads !== undefined) {
      sets.push('threads = ?');
      vals.push(Math.max(1, Math.min(8, Number(body.threads))));
    }
    if (body.hashMb !== undefined) {
      sets.push('hash_mb = ?');
      vals.push(Math.max(0, Math.min(2048, Number(body.hashMb))));
    }
    if (body.multiPv !== undefined) {
      sets.push('multi_pv = ?');
      vals.push(Math.max(1, Math.min(5, Number(body.multiPv))));
    }
    if (body.nodesLimit !== undefined) {
      sets.push('nodes_limit = ?');
      vals.push(Math.max(50, Math.min(5000, Number(body.nodesLimit))));
    }
    if (body.isDefault) {
      db.prepare('UPDATE engines SET is_default = 0').run();
      sets.push('is_default = 1');
    }

    if (sets.length > 0) {
      db.prepare(`UPDATE engines SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    }

    const updated = db.prepare('SELECT * FROM engines WHERE id = ?').get(id)!;
    const mapped = mapEngine(updated);
    if (mapped.kind === 'stockfish') {
      void stockfishWarmPool
        .invalidate()
        .then(() => stockfishWarmPool.warmUp(resolveDefaultStockfishConfig()));
    }
    return mapped;
  });

  app.delete('/api/engines/:id', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    if (BUILTIN_ENGINE_IDS.has(id)) {
      return sendApiError(
        reply,
        400,
        'PROTECTED_ENGINE',
        'Los motores integrados de DevandChess no se pueden eliminar.'
      );
    }
    db.prepare('DELETE FROM engines WHERE id = ?').run(id);
    return { deleted: true };
  });

  app.post('/api/engines/:id/benchmark', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { threads?: number; nodesLimit?: number };
    const row = db.prepare('SELECT * FROM engines WHERE id = ?').get(id);
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Motor no encontrado.');
    }

    const cfg = mapEngine(row);
    if (!cfg.available) {
      return sendApiError(
        reply,
        503,
        'ENGINE_UNAVAILABLE',
        `El motor ${cfg.name} no está disponible en disco.`
      );
    }

    if (cfg.kind === 'maia3') {
      return maiaService.benchmark(cfg.id);
    }

    const session = new UciSession({
      kind: cfg.kind,
      binaryPath: cfg.binaryPath,
      weightsPath: cfg.weightsPath,
      backend: cfg.backend,
      threads: body.threads ?? cfg.threads,
      hashMb: cfg.kind === 'lc0' ? 0 : Math.min(256, cfg.hashMb || 256),
      multiPv: 1,
      nodesLimit: body.nodesLimit ?? (cfg.kind === 'lc0' ? Math.min(cfg.nodesLimit || 400, 800) : 0),
      name: cfg.name,
    });
    try {
      return await session.benchmark(cfg.id, { nodesLimit: body.nodesLimit });
    } finally {
      await session.quit();
    }
  });

  app.post('/api/engines/evaluate', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as {
      fen?: string;
      engineId?: string;
      depth?: number;
      nodes?: number;
      multiPv?: number;
    };
    if (!body.fen) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'El campo fen es obligatorio.');
    }

    const row = body.engineId
      ? db.prepare('SELECT * FROM engines WHERE id = ?').get(body.engineId)
      : db.prepare("SELECT * FROM engines WHERE kind = 'stockfish' ORDER BY is_default DESC LIMIT 1").get();

    const cfg = row ? mapEngine(row) : null;
    if (cfg && cfg.kind === 'maia3') {
      return sendApiError(
        reply,
        400,
        'INVALID_ARGS',
        'Usa /api/engines/maia/predict para consultas de Maia-3.'
      );
    }

    const kind: 'stockfish' | 'lc0' | 'uci' = cfg && cfg.kind !== 'maia3' ? cfg.kind : 'stockfish';
    const session = new UciSession({
      kind,
      binaryPath: cfg?.binaryPath,
      weightsPath: cfg?.weightsPath,
      backend: cfg?.backend,
      threads: cfg?.threads ?? (kind === 'lc0' ? 2 : 4),
      hashMb: kind === 'lc0' ? 0 : Math.min(256, cfg?.hashMb ?? 256),
      multiPv: body.multiPv ?? cfg?.multiPv ?? (kind === 'lc0' ? 2 : 3),
      nodesLimit: body.nodes ?? cfg?.nodesLimit ?? 800,
      name: cfg?.name,
    });

    try {
      return await session.evaluate(body.fen, {
        depth: kind === 'lc0' ? undefined : (body.depth ?? 16),
        nodes: kind === 'lc0' ? (body.nodes ?? cfg?.nodesLimit ?? 800) : body.nodes,
        multiPv: body.multiPv ?? cfg?.multiPv ?? (kind === 'lc0' ? 2 : 3),
      });
    } catch (err) {
      return sendApiError(
        reply,
        500,
        'ENGINE_ERROR',
        err instanceof Error ? err.message : 'Error evaluando posición.'
      );
    } finally {
      await session.quit();
    }
  });

  app.post('/api/engines/threat', async (req, reply) => {
    const body = (req.body ?? {}) as { fen?: string; depth?: number };
    if (!body.fen) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'fen is required.');
    }

    const depth = Math.max(8, Math.min(16, Number(body.depth ?? 12)));
    const cacheKey = `${depth}|${body.fen.trim()}`;
    const cached = threatCache.get(cacheKey);
    if (cached) {
      threatCache.delete(cacheKey);
      threatCache.set(cacheKey, cached);
      return cached;
    }

    const nullFen = makeNullMoveFen(body.fen);
    if (!nullFen) {
      return {
        available: false,
        reason: 'in_check' as const,
        threatMoveUci: null,
        threatMoveSan: null,
        pvSan: [],
      };
    }

    const session = new UciSession({
      kind: 'stockfish',
      threads: 2,
      hashMb: 64,
      multiPv: 1,
    });
    try {
      const ev = await session.evaluate(nullFen, { depth, multiPv: 1 });
      const top = ev.lines[0];
      const uci = top?.pvUci[0] ?? ev.bestMoveUci ?? null;
      const san = top?.pvSan[0] ?? null;
      const result: ThreatResult = {
        available: Boolean(uci),
        ...(uci ? {} : { reason: 'no_threat' as const }),
        nullMoveFen: nullFen,
        threatMoveUci: uci,
        threatMoveSan: san,
        pvSan: (top?.pvSan ?? []).slice(0, 6),
        scoreCp: top?.scoreCp,
        scoreMate: top?.scoreMate,
        wdl: top?.wdl,
      };
      if (threatCache.size >= THREAT_CACHE_MAX) {
        const oldest = threatCache.keys().next().value;
        if (oldest !== undefined) threatCache.delete(oldest);
      }
      threatCache.set(cacheKey, result);
      return result;
    } catch (err) {
      return sendApiError(
        reply,
        500,
        'ENGINE_ERROR',
        err instanceof Error ? err.message : 'Could not compute opponent threat.'
      );
    } finally {
      await session.quit();
    }
  });

  app.post('/api/engines/maia/predict', async (req, reply) => {
    const body = (req.body ?? {}) as {
      fen?: string;
      elo?: number;
      variant?: MaiaVariant;
      priorMoves?: string[];
      topK?: number;
      temperature?: number;
    };
    if (!body.fen) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'El campo fen es obligatorio.');
    }
    try {
      return await maiaService.predict({
        fen: body.fen,
        elo: body.elo ?? 1400,
        variant: body.variant,
        priorMoves: body.priorMoves,
        topK: body.topK,
        temperature: body.temperature,
      });
    } catch (err) {
      return sendApiError(
        reply,
        500,
        'MAIA_ERROR',
        err instanceof Error ? err.message : 'Error ejecutando inferencia Maia-3.'
      );
    }
  });

  app.post('/api/engines/maia/variant', async (req, reply) => {
    const body = (req.body ?? {}) as { variant?: MaiaVariant };
    if (!body.variant || !['5m', '23m', '79m'].includes(body.variant)) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'Variante inválida. Usa 5m, 23m o 79m.');
    }
    try {
      const status = await maiaService.setVariant(body.variant);
      const db = getDb();
      db.prepare("UPDATE engines SET version = ? WHERE id = 'maia3-local'").run(body.variant);
      return status;
    } catch (err) {
      return sendApiError(
        reply,
        500,
        'MAIA_ERROR',
        err instanceof Error ? err.message : 'Error cargando variante de Maia-3.'
      );
    }
  });
}

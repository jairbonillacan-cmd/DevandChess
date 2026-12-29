import type {
  BloodInspectFenRequest,
  BloodMetricsRequest,
  BloodNotationRequest,
  BloodZobristRequest,
} from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { bloodBridge } from '../bridge/blood-bridge.js';
import { sendApiError } from '../utils/http.js';

export async function registerBloodRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/blood/status', async (req) => {
    const q = (req.query ?? {}) as { refresh?: string };
    return bloodBridge.getStatus(q.refresh === '1' || q.refresh === 'true');
  });

  app.post('/api/blood/inspect-fen', async (req, reply) => {
    const body = (req.body ?? {}) as Partial<BloodInspectFenRequest>;
    if (!body.fen || typeof body.fen !== 'string') {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'El campo fen es obligatorio.');
    }
    try {
      return await bloodBridge.inspectFen({ fen: body.fen });
    } catch (err) {
      return sendApiError(reply, 400, 'INVALID_FEN', err instanceof Error ? err.message : 'FEN inválido.');
    }
  });

  app.post('/api/blood/notation', async (req, reply) => {
    const body = (req.body ?? {}) as Partial<BloodNotationRequest>;
    const direction = body.direction === 'es_to_en' ? 'es_to_en' : 'en_to_es';
    if (!body.moves && !body.san) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'Debes enviar moves o san.');
    }
    return bloodBridge.notation({
      direction,
      moves: body.moves,
      san: body.san,
    });
  });

  app.post('/api/blood/zobrist', async (req, reply) => {
    const body = (req.body ?? {}) as Partial<BloodZobristRequest>;
    if (!body.fen || typeof body.fen !== 'string') {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'El campo fen es obligatorio.');
    }
    try {
      return await bloodBridge.zobrist({ fen: body.fen });
    } catch (err) {
      return sendApiError(reply, 400, 'INVALID_FEN', err instanceof Error ? err.message : 'FEN inválido.');
    }
  });

  app.post('/api/blood/metrics', async (req, reply) => {
    const body = (req.body ?? {}) as Partial<BloodMetricsRequest>;
    if (body.evalBeforeCp === undefined || body.evalAfterCp === undefined || !body.color) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'evalBeforeCp, evalAfterCp y color son obligatorios.');
    }
    return bloodBridge.metrics({
      evalBeforeCp: Number(body.evalBeforeCp),
      evalAfterCp: Number(body.evalAfterCp),
      mateBefore: body.mateBefore ?? null,
      mateAfter: body.mateAfter ?? null,
      color: body.color === 'b' ? 'b' : 'w',
      isBestMove: Boolean(body.isBestMove),
      isBook: Boolean(body.isBook),
      isSacrifice: Boolean(body.isSacrifice),
    });
  });
}

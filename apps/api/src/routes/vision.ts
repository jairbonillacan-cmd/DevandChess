import type { VisionDiagramRequest } from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/sqlite.js';
import { visionService } from '../engines/vision-service.js';
import { sendApiError } from '../utils/http.js';

export async function registerVisionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/vision/status', async () => {
    return visionService.getStatus();
  });

  app.post('/api/vision/diagram-to-fen', async (req, reply) => {
    const body = (req.body ?? {}) as Partial<VisionDiagramRequest>;
    if (!body.tilesGrayscaleBase64) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'tilesGrayscaleBase64 es obligatorio.');
    }

    try {
      const result = await visionService.diagramToFen(body as VisionDiagramRequest);
      if (body.bookId) {
        const db = getDb();
        db.prepare('UPDATE books SET diagram_scans_count = diagram_scans_count + 1 WHERE id = ?').run(
          body.bookId
        );
      }
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error ejecutando ChessTal ONNX.';
      const status = msg.startsWith('INVALID_ARGS:') ? 400 : 500;
      return sendApiError(reply, status, status === 400 ? 'INVALID_ARGS' : 'VISION_ERROR', msg);
    }
  });
}

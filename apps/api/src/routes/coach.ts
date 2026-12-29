import type { CoachExplainRequest, LlmProvider } from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { explainPositionWithCoach, getLlmStatus, updateLlmConfig } from '../engines/coach-service.js';
import { sendApiError } from '../utils/http.js';

export async function registerCoachRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/coach/llm-status', async () => {
    return getLlmStatus();
  });

  app.patch('/api/coach/llm-config', async (req, reply) => {
    const body = (req.body ?? {}) as {
      provider?: LlmProvider;
      baseUrl?: string;
      model?: string;
    };
    if (body.provider && !['none', 'ollama', 'llamacpp', 'custom'].includes(body.provider)) {
      return sendApiError(
        reply,
        400,
        'INVALID_ARGS',
        'Proveedor LLM inválido (none, ollama, llamacpp, custom).'
      );
    }
    updateLlmConfig(body);
    return getLlmStatus();
  });

  app.post('/api/coach/explain', async (req, reply) => {
    const body = (req.body ?? {}) as Partial<CoachExplainRequest>;
    if (!body.fenBefore) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'fenBefore es obligatorio para el Coach.');
    }
    try {
      return await explainPositionWithCoach(body as CoachExplainRequest);
    } catch (err) {
      return sendApiError(
        reply,
        400,
        'COACH_ERROR',
        err instanceof Error ? err.message : 'No se pudo generar la explicación.'
      );
    }
  });
}

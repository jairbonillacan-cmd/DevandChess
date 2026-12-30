import {
  type CoachExplainRequest,
  type CoachExplanation,
  type CoachLlmStatus,
  formatSan,
  type LlmProvider,
} from '@escaque/shared';
import { bloodBridge } from '../bridge/blood-bridge.js';
import { getDb } from '../db/sqlite.js';
import { invalidateProfileCache } from '../utils/cache.js';

interface LlmProfileConfig {
  provider: LlmProvider;
  baseUrl: string;
  model: string;
}

function getLlmConfig(): LlmProfileConfig {
  const db = getDb();
  const row = db
    .prepare('SELECT llm_provider, llm_base_url, llm_model FROM user_profile WHERE id = 1')
    .get() as { llm_provider?: string; llm_base_url?: string; llm_model?: string } | undefined;

  const provider = (row?.llm_provider ?? 'none') as LlmProvider;
  const defaultUrl = provider === 'llamacpp' ? 'http://127.0.0.1:8080' : 'http://127.0.0.1:11434';
  return {
    provider,
    baseUrl: (row?.llm_base_url || defaultUrl).replace(/\/+$/, ''),
    model: row?.llm_model || '',
  };
}

export function updateLlmConfig(patch: {
  provider?: LlmProvider;
  baseUrl?: string;
  model?: string;
}): LlmProfileConfig {
  const db = getDb();
  const sets: string[] = [];
  const vals: string[] = [];
  if (patch.provider !== undefined) {
    sets.push('llm_provider = ?');
    vals.push(patch.provider);
  }
  if (patch.baseUrl !== undefined) {
    sets.push('llm_base_url = ?');
    vals.push(patch.baseUrl.trim());
  }
  if (patch.model !== undefined) {
    sets.push('llm_model = ?');
    vals.push(patch.model.trim());
  }
  if (sets.length > 0) {
    db.prepare(`UPDATE user_profile SET ${sets.join(', ')} WHERE id = 1`).run(...vals);
    invalidateProfileCache();
  }
  return getLlmConfig();
}

export async function getLlmStatus(): Promise<CoachLlmStatus> {
  const cfg = getLlmConfig();
  if (cfg.provider === 'none') {
    return {
      configured: false,
      reachable: false,
      provider: 'none',
      baseUrl: cfg.baseUrl,
      model: cfg.model,
      availableModels: [],
    };
  }

  const availableModels: string[] = [];
  let reachable = false;

  try {
    if (cfg.provider === 'ollama') {
      const res = await fetch(`${cfg.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(1800),
      });
      if (res.ok) {
        reachable = true;
        const json = (await res.json()) as { models?: Array<{ name?: string }> };
        for (const m of json.models ?? []) {
          if (m.name) availableModels.push(m.name);
        }
      }
    } else {
      const res = await fetch(`${cfg.baseUrl}/v1/models`, {
        signal: AbortSignal.timeout(1800),
      });
      if (res.ok) {
        reachable = true;
        const json = (await res.json()) as { data?: Array<{ id?: string }> };
        for (const m of json.data ?? []) {
          if (m.id) availableModels.push(m.id);
        }
      }
    }
  } catch {
    reachable = false;
  }

  return {
    configured: true,
    reachable,
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model || availableModels[0] || '',
    availableModels,
  };
}

export async function explainPositionWithCoach(req: CoachExplainRequest): Promise<CoachExplanation> {
  const notation = req.notation ?? 'es';

  // Level 1: Always-on deterministic Spanish coach via Blood core
  const deterministic = await bloodBridge.coach({
    fenBefore: req.fenBefore,
    fenAfter: req.fenAfter,
    moveSan: req.moveSan,
    bestMoveSan: req.bestMoveSan,
    evalBeforeCp: req.evalBeforeCp,
    evalAfterCp: req.evalAfterCp,
    mateAfter: req.mateAfter,
    color: req.color,
    classification: req.classification,
    ply: req.ply,
    notation,
  });

  // Enrich deterministic text concisely with Maia-3 / Lc0 context when supplied
  const extraNotes: string[] = [];
  if (req.maiaTopMoves && req.maiaTopMoves.length > 0) {
    const top = req.maiaTopMoves[0];
    const pct = Math.round(top.probability * 100);
    const sanDisp = formatSan(top.san, notation);
    extraNotes.push(`Radar humano Maia-3: la respuesta humana más frecuente aquí es ${sanDisp} (${pct}%).`);
  }
  if (req.lc0TopMove) {
    const lc0Disp = formatSan(req.lc0TopMove, notation);
    extraNotes.push(`Evaluación posicional Lc0 GPU: sugiere ${lc0Disp}.`);
  }

  const enrichedDeterministic =
    extraNotes.length > 0
      ? {
          ...deterministic,
          explanation: `${deterministic.explanation} ${extraNotes.join(' ')}`.trim(),
        }
      : deterministic;

  if (!req.useLlm) {
    return { deterministic: enrichedDeterministic, llm: null };
  }

  // Level 2: Optional local LLM via OpenAI-compatible /v1/chat/completions
  const cfg = getLlmConfig();
  if (cfg.provider === 'none') {
    return {
      deterministic: enrichedDeterministic,
      llm: null,
      llmError: 'LLM local desactivado en Configuración. Se mostró el Coach determinista Blood.',
    };
  }

  const targetModel = cfg.model || (cfg.provider === 'ollama' ? 'qwen2.5:7b' : 'local-model');
  const systemPrompt =
    'Eres un entrenador profesional de ajedrez en español neutro (México). Explica de forma clara, directa y pedagógica en máximo 4 frases cortas. NUNCA inventes jugadas que contradigan los hechos tácticos del motor proporcionados.';

  const userPrompt = [
    `FEN antes: ${req.fenBefore}`,
    req.fenAfter ? `FEN después: ${req.fenAfter}` : '',
    req.moveSan ? `Jugada realizada: ${formatSan(req.moveSan, notation)}` : '',
    req.bestMoveSan ? `Mejor jugada del motor: ${formatSan(req.bestMoveSan, notation)}` : '',
    req.evalBeforeCp !== undefined ? `Evaluación antes (cp Blancas): ${req.evalBeforeCp}` : '',
    req.evalAfterCp !== undefined ? `Evaluación después (cp Blancas): ${req.evalAfterCp}` : '',
    `Diagnóstico determinista Blood: ${enrichedDeterministic.headline}. ${enrichedDeterministic.explanation}`,
    `Motivos detectados: ${enrichedDeterministic.motifs.join(', ')}`,
    'Redacta una explicación pedagógica clara sobre la idea estratégica y el hábito correcto para la próxima partida.',
  ]
    .filter(Boolean)
    .join('\n');

  const t0 = performance.now();
  try {
    const res = await fetch(`${cfg.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        temperature: 0.3,
        max_tokens: 260,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      return {
        deterministic: enrichedDeterministic,
        llm: null,
        llmError: `El servidor LLM local respondió HTTP ${res.status}.`,
      };
    }

    const payload = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = payload.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) {
      return {
        deterministic: enrichedDeterministic,
        llm: null,
        llmError: 'El servidor LLM local devolvió una respuesta vacía.',
      };
    }

    return {
      deterministic: enrichedDeterministic,
      llm: {
        model: payload.model || targetModel,
        text,
        latencyMs: Math.round(performance.now() - t0),
      },
    };
  } catch (err) {
    return {
      deterministic: enrichedDeterministic,
      llm: null,
      llmError: `LLM local no disponible en ${cfg.baseUrl} (${err instanceof Error ? err.message : 'offline'}).`,
    };
  }
}

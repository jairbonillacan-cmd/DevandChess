import {
  type EngineBenchmarkResult,
  type MaiaCandidate,
  type MaiaPrediction,
  type MaiaStatus,
  type MaiaVariant,
  uciToSan,
} from '@escaque/shared';
import { Maia3 } from 'maia3-js';
import { ensureDirectories, MODELS_DIR } from '../paths.js';

class MaiaService {
  private instance: Maia3 | null = null;
  private variant: MaiaVariant = '5m';
  private loadingPromise: Promise<void> | null = null;
  private lastError: string | null = null;

  getStatus(): MaiaStatus {
    return {
      variant: this.variant,
      loaded: this.instance?.isLoaded() ?? false,
      loading: this.loadingPromise !== null,
      available: true,
      error: this.lastError,
      availableVariants: ['5m', '23m', '79m'],
    };
  }

  async ensureLoaded(variant: MaiaVariant = this.variant): Promise<Maia3> {
    if (this.instance?.isLoaded() && this.variant === variant) {
      return this.instance;
    }

    if (this.loadingPromise && this.variant === variant) {
      await this.loadingPromise;
      if (this.instance) return this.instance;
    }

    if (this.instance && this.variant !== variant) {
      await this.instance.close();
      this.instance = null;
    }

    ensureDirectories();
    this.variant = variant;
    this.lastError = null;
    const next = new Maia3({ variant, modelDir: MODELS_DIR });

    this.loadingPromise = next
      .load()
      .then(() => {
        this.instance = next;
      })
      .catch((err) => {
        this.lastError = err instanceof Error ? err.message : String(err);
        throw err;
      })
      .finally(() => {
        this.loadingPromise = null;
      });

    await this.loadingPromise;
    return this.instance!;
  }

  async setVariant(variant: MaiaVariant): Promise<MaiaStatus> {
    await this.ensureLoaded(variant);
    return this.getStatus();
  }

  async predict(params: {
    fen: string;
    elo: number;
    priorMoves?: string[];
    topK?: number;
    temperature?: number;
    variant?: MaiaVariant;
  }): Promise<MaiaPrediction> {
    const t0 = performance.now();
    const maia = await this.ensureLoaded(params.variant ?? this.variant);
    const clampedElo = Math.max(600, Math.min(2600, Math.round(params.elo)));
    const topK = Math.max(1, Math.min(8, params.topK ?? 5));

    const result = await maia.predict({
      fen: params.fen,
      selfElo: clampedElo,
      oppoElo: clampedElo,
      topK,
      temperature: params.temperature ?? 0,
      ...(params.priorMoves && params.priorMoves.length > 0 ? { priorMoves: params.priorMoves } : {}),
    });

    const candidates: MaiaCandidate[] = result.candidates.map((c) => ({
      uci: c.uci,
      san: uciToSan(params.fen, c.uci) ?? c.uci,
      probability: c.probability,
      winProb: c.winProbability,
    }));

    // Normalize winProbability universally to White's perspective
    const isBlack = params.fen.split(' ')[1] === 'b';
    const whiteWinProb = isBlack ? 1 - result.winProbability : result.winProbability;

    return {
      fen: params.fen,
      elo: clampedElo,
      variant: this.variant,
      winProbability: whiteWinProb,
      bestMoveUci: result.bestMove,
      candidates,
      inferenceMs: Math.round(performance.now() - t0),
    };
  }

  async chooseBotMove(params: {
    fen: string;
    elo: number;
    priorMoves?: string[];
    temperature?: number;
    variant?: MaiaVariant;
  }): Promise<{ moveUci: string; moveSan: string; prediction: MaiaPrediction }> {
    const prediction = await this.predict({
      fen: params.fen,
      elo: params.elo,
      priorMoves: params.priorMoves,
      topK: 5,
      temperature: params.temperature ?? 0.65,
      variant: params.variant,
    });

    const moveUci = prediction.bestMoveUci;
    const moveSan = uciToSan(params.fen, moveUci) ?? moveUci;
    return { moveUci, moveSan, prediction };
  }

  async benchmark(engineId = 'maia3-local'): Promise<EngineBenchmarkResult> {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    await this.ensureLoaded(this.variant);
    const t0 = performance.now();
    const runs = 5;
    for (let i = 0; i < runs; i++) {
      await this.predict({ fen: startFen, elo: 1500, topK: 5 });
    }
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    return {
      engineId,
      engineName: `Maia-3 (${this.variant.toUpperCase()})`,
      kind: 'maia3',
      backend: 'onnx-cpu',
      depth: 1,
      nodes: runs,
      nps: Math.round((runs / elapsedMs) * 1000),
      elapsedMs,
    };
  }

  async shutdown(): Promise<void> {
    if (this.instance) {
      await this.instance.close();
      this.instance = null;
    }
  }
}

export const maiaService = new MaiaService();

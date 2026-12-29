import fs from 'node:fs';
import type {
  VisionDiagramRequest,
  VisionLowConfidenceSquare,
  VisionResult,
  VisionSquarePrediction,
  VisionStatus,
} from '@escaque/shared';
import * as ort from 'onnxruntime-node';
import { VISION_CLASSES_PATH, VISION_MODEL_PATH } from '../paths.js';

const EXPECTED_TILE_BYTES = 64 * 64 * 64; // 262,144 bytes (64 tiles of 64x64 uint8 grayscale)
const LOW_CONFIDENCE_THRESHOLD = 0.85;
const FILES = 'abcdefgh';

const CLASS_TO_FEN_CHAR: Record<string, string | null> = {
  bb: 'b',
  bk: 'k',
  bn: 'n',
  bp: 'p',
  bq: 'q',
  br: 'r',
  empty: null,
  wb: 'B',
  wk: 'K',
  wn: 'N',
  wp: 'P',
  wq: 'Q',
  wr: 'R',
};

function toProbabilities(row: Float32Array): Float32Array {
  let sum = 0;
  let allInUnit = true;
  for (let i = 0; i < row.length; i++) {
    const v = row[i];
    if (v < -1e-4 || v > 1 + 1e-4) allInUnit = false;
    sum += v;
  }
  if (allInUnit && Math.abs(sum - 1) < 0.02) {
    return row;
  }
  // Numerically stable softmax
  let maxVal = -Infinity;
  for (let i = 0; i < row.length; i++) {
    if (row[i] > maxVal) maxVal = row[i];
  }
  const exps = new Float32Array(row.length);
  let expSum = 0;
  for (let i = 0; i < row.length; i++) {
    const e = Math.exp(row[i] - maxVal);
    exps[i] = e;
    expSum += e;
  }
  if (expSum > 0) {
    for (let i = 0; i < row.length; i++) {
      exps[i] /= expSum;
    }
  }
  return exps;
}

class VisionService {
  private session: ort.InferenceSession | null = null;
  private loadingPromise: Promise<ort.InferenceSession> | null = null;
  private classes: string[] = [
    'bb',
    'bk',
    'bn',
    'bp',
    'bq',
    'br',
    'empty',
    'wb',
    'wk',
    'wn',
    'wp',
    'wq',
    'wr',
  ];
  private inputName = 'input';
  private outputName = 'Identity:0';
  private inputLayout: 'NHWC' | 'NCHW' = 'NHWC';

  private loadClasses(): void {
    if (fs.existsSync(VISION_CLASSES_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(VISION_CLASSES_PATH, 'utf8')) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        this.classes = parsed.map(String);
      }
    }
  }

  getStatus(): VisionStatus {
    this.loadClasses();
    return {
      available: fs.existsSync(VISION_MODEL_PATH),
      modelPath: VISION_MODEL_PATH,
      inputLayout: this.inputLayout,
      classesCount: this.classes.length,
      loaded: this.session !== null,
    };
  }

  async ensureLoaded(): Promise<ort.InferenceSession> {
    if (this.session) return this.session;
    if (this.loadingPromise) return this.loadingPromise;

    if (!fs.existsSync(VISION_MODEL_PATH)) {
      throw new Error(`Modelo ChessTal ONNX no encontrado en ${VISION_MODEL_PATH}`);
    }

    this.loadClasses();

    this.loadingPromise = ort.InferenceSession.create(VISION_MODEL_PATH, {
      executionProviders: ['cpu'],
    })
      .then((sess) => {
        this.session = sess;
        this.inputName = sess.inputNames[0] ?? 'input';
        this.outputName = sess.outputNames[0] ?? 'Identity:0';

        // Inspect inputMetadata once to detect NHWC vs NCHW automatically
        const metaList = (sess as unknown as { inputMetadata?: Array<{ name?: string; shape?: unknown[] }> })
          .inputMetadata;
        const firstMeta = Array.isArray(metaList) ? metaList[0] : undefined;
        const shape = Array.isArray(firstMeta?.shape) ? firstMeta.shape : null;
        if (shape && shape.length === 4) {
          if (shape[1] === 1 && shape[2] === 64 && shape[3] === 64) {
            this.inputLayout = 'NCHW';
          } else {
            this.inputLayout = 'NHWC';
          }
        }
        return sess;
      })
      .finally(() => {
        this.loadingPromise = null;
      });

    return this.loadingPromise;
  }

  async diagramToFen(req: VisionDiagramRequest): Promise<VisionResult> {
    if (!req.tilesGrayscaleBase64 || typeof req.tilesGrayscaleBase64 !== 'string') {
      throw new Error('INVALID_ARGS: tilesGrayscaleBase64 es obligatorio');
    }

    const rawBytes = Buffer.from(req.tilesGrayscaleBase64, 'base64');
    if (rawBytes.length !== EXPECTED_TILE_BYTES) {
      throw new Error(
        `INVALID_ARGS: se esperaban exactamente ${EXPECTED_TILE_BYTES} bytes (64x64x64), se recibieron ${rawBytes.length}`
      );
    }

    const t0 = performance.now();
    const session = await this.ensureLoaded();

    const floatData = new Float32Array(EXPECTED_TILE_BYTES);
    for (let i = 0; i < EXPECTED_TILE_BYTES; i++) {
      floatData[i] = rawBytes[i] / 255.0;
    }

    const dims = this.inputLayout === 'NCHW' ? [64, 1, 64, 64] : [64, 64, 64, 1];
    const inputTensor = new ort.Tensor('float32', floatData, dims);

    const outputs = await session.run({ [this.inputName]: inputTensor });
    const outputTensor = outputs[this.outputName] ?? Object.values(outputs)[0];
    const outData = outputTensor.data as Float32Array;
    const numClasses = this.classes.length;

    const isFlipped = req.flipped === true || req.perspective === 'black';
    const sideToMove = req.turn ?? req.sideToMove ?? 'w';
    const castling = req.castling && /^[KQkq-]+$/.test(req.castling) ? req.castling : '-';

    // Assemble 8x8 matrix (rank 8 at row 0 -> rank 1 at row 7; file a at col 0 -> h at col 7)
    const boardMatrix: string[][] = Array.from({ length: 8 }, () => Array<string>(8).fill('empty'));
    const squares: Record<string, VisionSquarePrediction> = {};
    const lowConfidenceSquares: VisionLowConfidenceSquare[] = [];
    let confidenceSum = 0;

    for (let tileIdx = 0; tileIdx < 64; tileIdx++) {
      const slice = outData.subarray(tileIdx * numClasses, (tileIdx + 1) * numClasses);
      const probs = toProbabilities(slice);

      let bestIdx = 0;
      let bestProb = probs[0] ?? 0;
      for (let c = 1; c < numClasses; c++) {
        if (probs[c] > bestProb) {
          bestProb = probs[c];
          bestIdx = c;
        }
      }

      const predicted = this.classes[bestIdx] ?? 'empty';
      const tileRow = Math.floor(tileIdx / 8);
      const tileCol = tileIdx % 8;

      const boardRow = isFlipped ? 7 - tileRow : tileRow;
      const boardCol = isFlipped ? 7 - tileCol : tileCol;
      const rankNum = 8 - boardRow;
      const sqName = `${FILES[boardCol]}${rankNum}`;
      const conf = Number(bestProb.toFixed(4));

      boardMatrix[boardRow][boardCol] = predicted;
      squares[sqName] = { piece: predicted, confidence: conf };
      confidenceSum += conf;

      if (conf < LOW_CONFIDENCE_THRESHOLD) {
        lowConfidenceSquares.push({
          square: sqName,
          predicted,
          confidence: conf,
        });
      }
    }

    // Build FEN piece placement & validate chess integrity
    const rankStrings: string[] = [];
    let whiteKings = 0;
    let blackKings = 0;
    let pawnsOnBackRank = 0;

    for (let r = 0; r < 8; r++) {
      let emptyRun = 0;
      let fenRow = '';
      for (let c = 0; c < 8; c++) {
        const cls = boardMatrix[r][c];
        const ch = CLASS_TO_FEN_CHAR[cls] ?? null;
        if (!ch) {
          emptyRun++;
        } else {
          if (emptyRun > 0) {
            fenRow += String(emptyRun);
            emptyRun = 0;
          }
          fenRow += ch;
          if (ch === 'K') whiteKings++;
          if (ch === 'k') blackKings++;
          if ((r === 0 || r === 7) && (ch === 'P' || ch === 'p')) {
            pawnsOnBackRank++;
          }
        }
      }
      if (emptyRun > 0) fenRow += String(emptyRun);
      rankStrings.push(fenRow);
    }

    const warnings: string[] = [];
    if (whiteKings !== 1) {
      warnings.push(`Se detectaron ${whiteKings} reyes blancos (debe haber exactamente 1).`);
    }
    if (blackKings !== 1) {
      warnings.push(`Se detectaron ${blackKings} reyes negros (debe haber exactamente 1).`);
    }
    if (pawnsOnBackRank > 0) {
      warnings.push(`Se detectaron ${pawnsOnBackRank} peones en la primera u octava fila.`);
    }
    if (lowConfidenceSquares.length > 0) {
      warnings.push(
        `${lowConfidenceSquares.length} casilla(s) con confianza menor al 85% (${lowConfidenceSquares
          .slice(0, 6)
          .map((s) => s.square)
          .join(', ')}). Revisa o edita manualmente.`
      );
    }

    const piecePlacement = rankStrings.join('/');
    const fen = `${piecePlacement} ${sideToMove} ${castling} - 0 1`;
    const valid = whiteKings === 1 && blackKings === 1 && pawnsOnBackRank === 0;

    return {
      fen,
      piecePlacement,
      valid,
      warnings,
      avgConfidence: Number((confidenceSum / 64).toFixed(4)),
      lowConfidenceSquares,
      squares,
      boardMatrix,
      inferenceMs: Math.round(performance.now() - t0),
    };
  }
}

export const visionService = new VisionService();

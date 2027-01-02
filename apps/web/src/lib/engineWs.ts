import type { EngineEvaluation, MaiaPrediction, MultiPVLine } from '@escaque/shared';

export type EngineLane = 'stockfish' | 'lc0';
export type EngineStatusState = 'starting' | 'running' | 'idle' | 'unavailable';

export const ENGINE_ANALYZE_DEBOUNCE_MS = 45;
export const ENGINE_RECONNECT_BASE_MS = 500;
export const ENGINE_RECONNECT_MAX_MS = 15_000;
export const ENGINE_RECONNECT_JITTER = 0.25;

export interface AnalyzeEnginesRequest {
  fen: string;
  stockfish?: { enabled: boolean; engineId?: string; depth?: number; multiPv?: number };
  lc0?: { enabled: boolean; engineId?: string; nodes?: number; multiPv?: number };
  maia?: {
    enabled: boolean;
    elo: number;
    variant?: '5m' | '23m' | '79m';
    priorMoves?: string[];
    topK?: number;
  };
}

export interface AnalyzeDispatchOptions {
  /** Send immediately without waiting for the rapid-scrubbing debounce window. */
  immediate?: boolean;
  /** Override debounce window in milliseconds (default: `ENGINE_ANALYZE_DEBOUNCE_MS` = 45ms). */
  debounceMs?: number;
}

export interface EngineEvalMessage {
  engine: EngineLane;
  requestId: string;
  done: boolean;
  data: EngineEvaluation;
}

export interface EngineStatusMessage {
  engine: 'stockfish' | 'lc0' | 'maia3';
  state: EngineStatusState;
  detail?: string;
}

export interface EngineErrorMessage {
  source: 'stockfish' | 'lc0' | 'maia3' | 'protocol';
  requestId?: string;
  message: string;
}

export interface EngineWsSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close?(): void;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}

export interface EngineWsClientOptions {
  debounceMs?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  reconnectJitter?: number;
  random?: () => number;
  createSocket?: (url: string) => EngineWsSocketLike;
}

type EvalListener = (msg: EngineEvalMessage) => void;
type MaiaListener = (pred: MaiaPrediction, requestId: string) => void;
type StatusListener = (msg: EngineStatusMessage) => void;
type ErrorListener = (msg: EngineErrorMessage) => void;

const WS_CONNECTING = 0;
const WS_OPEN = 1;

function scheduleRaf(cb: () => void): number | null {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    return globalThis.requestAnimationFrame(cb);
  }
  return null;
}

function cancelRaf(id: number): void {
  if (typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(id);
  }
}

function isSameWdl(a?: [number, number, number], b?: [number, number, number]): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function isSameStringArray(a: readonly string[], b: readonly string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isSameMultiPvLine(a: MultiPVLine, b: MultiPVLine): boolean {
  if (a === b) return true;
  if (
    a.multipv !== b.multipv ||
    a.depth !== b.depth ||
    a.scoreCp !== b.scoreCp ||
    a.scoreMate !== b.scoreMate ||
    a.nodes !== b.nodes ||
    Math.round((a.nps ?? 0) / 1000) !== Math.round((b.nps ?? 0) / 1000)
  ) {
    return false;
  }
  return (
    isSameWdl(a.wdl, b.wdl) && isSameStringArray(a.pvUci, b.pvUci) && isSameStringArray(a.pvSan, b.pvSan)
  );
}

function isSameEvalPayload(prev: EngineEvalMessage | undefined, next: EngineEvalMessage): boolean {
  if (!prev) return false;
  if (prev.engine !== next.engine || prev.requestId !== next.requestId || prev.done !== next.done) {
    return false;
  }
  const a = prev.data;
  const b = next.data;
  if (a === b) return true;
  if (
    a.fen !== b.fen ||
    a.depth !== b.depth ||
    a.bestMoveUci !== b.bestMoveUci ||
    a.engineName !== b.engineName ||
    a.nodes !== b.nodes ||
    Math.round((a.nps ?? 0) / 1000) !== Math.round((b.nps ?? 0) / 1000) ||
    a.lines.length !== b.lines.length
  ) {
    return false;
  }
  for (let i = 0; i < a.lines.length; i++) {
    if (!isSameMultiPvLine(a.lines[i], b.lines[i])) return false;
  }
  return true;
}

function isSameStatusMessage(prev: EngineStatusMessage | undefined, next: EngineStatusMessage): boolean {
  return Boolean(
    prev && prev.engine === next.engine && prev.state === next.state && prev.detail === next.detail
  );
}

function makeMaiaKey(reqId: string, pred: MaiaPrediction): string {
  const top = pred.candidates[0];
  return `${reqId}|${pred.fen}|${pred.elo}|${pred.variant}|${pred.bestMoveUci}|${pred.winProbability}|${pred.candidates.length}|${top?.uci ?? ''}:${top?.probability ?? 0}`;
}

export class TripleEngineWsClient {
  private ws: WebSocket | EngineWsSocketLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private analyzeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private rafId: number | null = null;
  private seq = 0;
  private activeRequestId = '';
  private pendingAnalyzePayload: string | null = null;
  private serverSearchActive = false;
  private stopped = false;
  private stoppedLanes = new Set<EngineLane>();
  private pendingEvalByLane = new Map<EngineLane, EngineEvalMessage>();
  private lastDispatchedEvalByLane = new Map<EngineLane, EngineEvalMessage>();
  private lastDispatchedStatusByEngine = new Map<EngineStatusMessage['engine'], EngineStatusMessage>();
  private lastDispatchedMaiaKey = '';

  private readonly defaultDebounceMs: number;
  private readonly reconnectBaseMs: number;
  private readonly reconnectMaxMs: number;
  private readonly reconnectJitter: number;
  private readonly randomFn: () => number;
  private readonly socketFactory?: (url: string) => EngineWsSocketLike;

  private evalListeners = new Set<EvalListener>();
  private maiaListeners = new Set<MaiaListener>();
  private statusListeners = new Set<StatusListener>();
  private errorListeners = new Set<ErrorListener>();

  constructor(opts?: EngineWsClientOptions) {
    this.defaultDebounceMs = opts?.debounceMs ?? ENGINE_ANALYZE_DEBOUNCE_MS;
    this.reconnectBaseMs = Math.max(50, opts?.reconnectBaseMs ?? ENGINE_RECONNECT_BASE_MS);
    this.reconnectMaxMs = Math.max(this.reconnectBaseMs, opts?.reconnectMaxMs ?? ENGINE_RECONNECT_MAX_MS);
    this.reconnectJitter = Math.max(0, Math.min(0.9, opts?.reconnectJitter ?? ENGINE_RECONNECT_JITTER));
    this.randomFn = opts?.random ?? Math.random;
    this.socketFactory = opts?.createSocket;
  }

  private hasActiveListeners(): boolean {
    return (
      this.evalListeners.size > 0 ||
      this.maiaListeners.size > 0 ||
      this.statusListeners.size > 0 ||
      this.errorListeners.size > 0
    );
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private nextReconnectDelayMs(): number {
    const exp = Math.min(this.reconnectMaxMs, this.reconnectBaseMs * 2 ** this.reconnectAttempt);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 10);
    const jitterFactor = 1 + (this.randomFn() * 2 - 1) * this.reconnectJitter;
    const jittered = Math.round(exp * jitterFactor);
    return Math.min(this.reconnectMaxMs, Math.max(100, jittered));
  }

  private clearAnalyzeDebounce(): void {
    if (this.analyzeDebounceTimer !== null) {
      clearTimeout(this.analyzeDebounceTimer);
      this.analyzeDebounceTimer = null;
    }
  }

  private dispatchEval(payload: EngineEvalMessage): void {
    if (this.stopped || this.stoppedLanes.has(payload.engine)) return;
    if (payload.requestId && this.activeRequestId && payload.requestId !== this.activeRequestId) {
      return;
    }
    const prev = this.lastDispatchedEvalByLane.get(payload.engine);
    if (isSameEvalPayload(prev, payload)) {
      return;
    }
    this.lastDispatchedEvalByLane.set(payload.engine, payload);
    for (const cb of this.evalListeners) cb(payload);
  }

  private cancelPendingFrames(lane?: EngineLane): void {
    if (lane) {
      this.pendingEvalByLane.delete(lane);
      if (this.pendingEvalByLane.size === 0 && this.rafId !== null) {
        cancelRaf(this.rafId);
        this.rafId = null;
      }
      return;
    }
    this.pendingEvalByLane.clear();
    if (this.rafId !== null) {
      cancelRaf(this.rafId);
      this.rafId = null;
    }
  }

  private scheduleEvalFrame(payload: EngineEvalMessage): void {
    if (this.stopped || this.stoppedLanes.has(payload.engine)) return;

    // Final depth / bestmove ALWAYS flushes immediately so status='idle' stays ordered
    // and the final line never lags behind or gets overwritten by an earlier pending frame.
    if (payload.done) {
      this.cancelPendingFrames(payload.engine);
      this.dispatchEval(payload);
      return;
    }

    // Skip scheduling a wasted rAF callback when this lane's payload is identical to last dispatch
    if (
      !this.pendingEvalByLane.has(payload.engine) &&
      isSameEvalPayload(this.lastDispatchedEvalByLane.get(payload.engine), payload)
    ) {
      return;
    }

    this.pendingEvalByLane.set(payload.engine, payload);
    if (this.rafId !== null) return;

    const scheduled = scheduleRaf(() => {
      this.rafId = null;
      if (this.pendingEvalByLane.size === 0) return;
      const batch = [...this.pendingEvalByLane.values()];
      this.pendingEvalByLane.clear();
      for (const item of batch) {
        this.dispatchEval(item);
      }
    });

    if (scheduled === null) {
      // Non-browser environment without rAF: flush synchronously
      const batch = [...this.pendingEvalByLane.values()];
      this.pendingEvalByLane.clear();
      for (const item of batch) {
        this.dispatchEval(item);
      }
      return;
    }
    this.rafId = scheduled;
  }

  private connect(): void {
    if (!this.socketFactory && typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WS_OPEN || this.ws.readyState === WS_CONNECTING)) {
      return;
    }

    this.clearReconnectTimer();

    const url =
      typeof window !== 'undefined'
        ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/engine`
        : 'ws://127.0.0.1:3141/ws/engine';
    const socket: WebSocket | EngineWsSocketLike = this.socketFactory
      ? this.socketFactory(url)
      : new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.reconnectAttempt = 0;
      this.clearReconnectTimer();
      if (this.pendingAnalyzePayload && this.analyzeDebounceTimer === null && !this.stopped) {
        this.serverSearchActive = true;
        socket.send(this.pendingAnalyzePayload);
      }
    };

    socket.onmessage = (event: { data: unknown }) => {
      if (this.ws !== socket) return;
      try {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        const type = msg.type;

        if (type === 'eval' && msg.data) {
          if (this.stopped) return;
          const reqId = typeof msg.requestId === 'string' ? msg.requestId : this.activeRequestId;
          if (reqId && this.activeRequestId && reqId !== this.activeRequestId) return;
          const lane: EngineLane = msg.engine === 'lc0' ? 'lc0' : 'stockfish';
          if (this.stoppedLanes.has(lane)) return;
          const payload: EngineEvalMessage = {
            engine: lane,
            requestId: reqId,
            done: Boolean(msg.done),
            data: msg.data as EngineEvaluation,
          };
          this.scheduleEvalFrame(payload);
          return;
        }

        if (type === 'maia' && msg.data) {
          if (this.stopped) return;
          const reqId = typeof msg.requestId === 'string' ? msg.requestId : this.activeRequestId;
          if (reqId && this.activeRequestId && reqId !== this.activeRequestId) return;
          const pred = msg.data as MaiaPrediction;
          const maiaKey = makeMaiaKey(reqId, pred);
          if (maiaKey === this.lastDispatchedMaiaKey) return;
          this.lastDispatchedMaiaKey = maiaKey;
          for (const cb of this.maiaListeners) cb(pred, reqId);
          return;
        }

        if (type === 'status') {
          const statusMsg: EngineStatusMessage = {
            engine: (msg.engine as EngineStatusMessage['engine']) ?? 'stockfish',
            state: (msg.state as EngineStatusState) ?? 'idle',
            detail: typeof msg.detail === 'string' ? msg.detail : undefined,
          };
          if (isSameStatusMessage(this.lastDispatchedStatusByEngine.get(statusMsg.engine), statusMsg)) {
            return;
          }
          this.lastDispatchedStatusByEngine.set(statusMsg.engine, statusMsg);
          for (const cb of this.statusListeners) cb(statusMsg);
          return;
        }

        if (type === 'error') {
          const errMsg: EngineErrorMessage = {
            source: (msg.source as EngineErrorMessage['source']) ?? 'protocol',
            requestId: typeof msg.requestId === 'string' ? msg.requestId : undefined,
            message: typeof msg.message === 'string' ? msg.message : 'Error del servidor de motores',
          };
          for (const cb of this.errorListeners) cb(errMsg);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.serverSearchActive = false;
      this.cancelPendingFrames();
      this.lastDispatchedEvalByLane.clear();
      this.lastDispatchedStatusByEngine.clear();
      this.lastDispatchedMaiaKey = '';

      if (this.hasActiveListeners()) {
        const delayMs = this.nextReconnectDelayMs();
        this.clearReconnectTimer();
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (this.hasActiveListeners()) {
            this.connect();
          }
        }, delayMs);
      }
    };

    socket.onerror = () => {
      // onclose handles jittered exponential reconnect
    };
  }

  private sendRaw(payload: string): boolean {
    this.connect();
    if (this.ws && this.ws.readyState === WS_OPEN) {
      this.ws.send(payload);
      return true;
    }
    return false;
  }

  /**
   * Schedules triple-engine analysis for `req.fen`.
   * Immediately cancels stale RAF frames & sends one `stop` to halt any superseded engine
   * search, then debounces rapid arrow-key stepping by 45ms so Stockfish/Lc0/Maia-3 never stall.
   */
  analyze(req: AnalyzeEnginesRequest, opts?: AnalyzeDispatchOptions): string {
    const requestId = `req-${++this.seq}`;
    this.activeRequestId = requestId;
    this.stopped = false;
    this.stoppedLanes.clear();
    this.cancelPendingFrames();
    this.lastDispatchedEvalByLane.clear();
    this.lastDispatchedMaiaKey = '';
    this.clearAnalyzeDebounce();

    const payload = JSON.stringify({
      type: 'analyze',
      requestId,
      fen: req.fen,
      engines: {
        stockfish: req.stockfish,
        lc0: req.lc0,
        maia: req.maia,
      },
    });
    this.pendingAnalyzePayload = payload;

    const delayMs = opts?.immediate ? 0 : Math.max(0, opts?.debounceMs ?? this.defaultDebounceMs);

    if (delayMs === 0) {
      if (this.sendRaw(payload)) {
        this.serverSearchActive = true;
      }
      return requestId;
    }

    // Halt active engine search immediately once when scrubbing starts
    if (this.serverSearchActive) {
      this.serverSearchActive = false;
      this.sendRaw(JSON.stringify({ type: 'stop', engine: 'all' }));
    } else {
      this.connect();
    }

    this.analyzeDebounceTimer = setTimeout(() => {
      this.analyzeDebounceTimer = null;
      if (this.stopped || this.activeRequestId !== requestId || !this.pendingAnalyzePayload) return;
      if (this.sendRaw(this.pendingAnalyzePayload)) {
        this.serverSearchActive = true;
      }
    }, delayMs);

    return requestId;
  }

  stop(engine: 'stockfish' | 'lc0' | 'all' = 'all'): void {
    if (engine === 'all') {
      this.stopped = true;
      this.stoppedLanes.clear();
      this.clearAnalyzeDebounce();
      this.pendingAnalyzePayload = null;
      this.serverSearchActive = false;
      this.cancelPendingFrames();
      this.lastDispatchedEvalByLane.clear();
      this.lastDispatchedMaiaKey = '';
    } else {
      this.stoppedLanes.add(engine);
      this.cancelPendingFrames(engine);
      this.lastDispatchedEvalByLane.delete(engine);
    }
    this.sendRaw(JSON.stringify({ type: 'stop', engine }));
  }

  onEval(cb: EvalListener): () => void {
    this.evalListeners.add(cb);
    this.connect();
    return () => {
      this.evalListeners.delete(cb);
      if (this.evalListeners.size === 0) {
        this.cancelPendingFrames();
      }
      if (!this.hasActiveListeners()) {
        this.clearReconnectTimer();
      }
    };
  }

  onMaia(cb: MaiaListener): () => void {
    this.maiaListeners.add(cb);
    this.connect();
    return () => {
      this.maiaListeners.delete(cb);
      if (!this.hasActiveListeners()) {
        this.clearReconnectTimer();
      }
    };
  }

  onStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    this.connect();
    return () => {
      this.statusListeners.delete(cb);
      if (!this.hasActiveListeners()) {
        this.clearReconnectTimer();
      }
    };
  }

  onError(cb: ErrorListener): () => void {
    this.errorListeners.add(cb);
    this.connect();
    return () => {
      this.errorListeners.delete(cb);
      if (!this.hasActiveListeners()) {
        this.clearReconnectTimer();
      }
    };
  }
}

export const engineWs = new TripleEngineWsClient();

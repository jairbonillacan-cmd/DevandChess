import type { EngineEvaluation, MaiaPrediction } from '@escaque/shared';

export type EngineLane = 'stockfish' | 'lc0';
export type EngineStatusState = 'starting' | 'running' | 'idle' | 'unavailable';

export const ENGINE_ANALYZE_DEBOUNCE_MS = 45;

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
  createSocket?: (url: string) => EngineWsSocketLike;
}

type EvalListener = (msg: EngineEvalMessage) => void;
type MaiaListener = (pred: MaiaPrediction, requestId: string) => void;
type StatusListener = (msg: EngineStatusMessage) => void;
type ErrorListener = (msg: EngineErrorMessage) => void;

const WS_CONNECTING = 0;
const WS_OPEN = 1;

export class TripleEngineWsClient {
  private ws: WebSocket | EngineWsSocketLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private analyzeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private rafId: number | null = null;
  private seq = 0;
  private activeRequestId = '';
  private pendingAnalyzePayload: string | null = null;
  private serverSearchActive = false;
  private pendingEvalByLane = new Map<EngineLane, EngineEvalMessage>();

  private readonly defaultDebounceMs: number;
  private readonly socketFactory?: (url: string) => EngineWsSocketLike;

  private evalListeners = new Set<EvalListener>();
  private maiaListeners = new Set<MaiaListener>();
  private statusListeners = new Set<StatusListener>();
  private errorListeners = new Set<ErrorListener>();

  constructor(opts?: EngineWsClientOptions) {
    this.defaultDebounceMs = opts?.debounceMs ?? ENGINE_ANALYZE_DEBOUNCE_MS;
    this.socketFactory = opts?.createSocket;
  }

  private clearAnalyzeDebounce(): void {
    if (this.analyzeDebounceTimer !== null) {
      clearTimeout(this.analyzeDebounceTimer);
      this.analyzeDebounceTimer = null;
    }
  }

  private dispatchEval(payload: EngineEvalMessage): void {
    if (payload.requestId && this.activeRequestId && payload.requestId !== this.activeRequestId) {
      return;
    }
    for (const cb of this.evalListeners) cb(payload);
  }

  private cancelPendingFrames(lane?: EngineLane): void {
    if (lane) {
      this.pendingEvalByLane.delete(lane);
      if (this.pendingEvalByLane.size === 0 && this.rafId !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      return;
    }
    this.pendingEvalByLane.clear();
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private scheduleEvalFrame(payload: EngineEvalMessage): void {
    // Final depth / bestmove ALWAYS flushes immediately so status='idle' stays ordered
    // and the final line never lags behind or gets overwritten by an earlier pending frame.
    if (payload.done) {
      this.cancelPendingFrames(payload.engine);
      this.dispatchEval(payload);
      return;
    }

    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      this.dispatchEval(payload);
      return;
    }

    this.pendingEvalByLane.set(payload.engine, payload);
    if (this.rafId !== null) return;

    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      if (this.pendingEvalByLane.size === 0) return;
      const batch = [...this.pendingEvalByLane.values()];
      this.pendingEvalByLane.clear();
      for (const item of batch) {
        this.dispatchEval(item);
      }
    });
  }

  private connect(): void {
    if (!this.socketFactory && typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WS_OPEN || this.ws.readyState === WS_CONNECTING)) {
      return;
    }

    const url =
      typeof window !== 'undefined'
        ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/engine`
        : 'ws://127.0.0.1:3141/ws/engine';
    const socket: WebSocket | EngineWsSocketLike = this.socketFactory
      ? this.socketFactory(url)
      : new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.pendingAnalyzePayload && this.analyzeDebounceTimer === null) {
        this.serverSearchActive = true;
        socket.send(this.pendingAnalyzePayload);
      }
    };

    socket.onmessage = (event: { data: unknown }) => {
      try {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        const type = msg.type;

        if (type === 'eval' && msg.data) {
          const reqId = typeof msg.requestId === 'string' ? msg.requestId : this.activeRequestId;
          if (reqId && this.activeRequestId && reqId !== this.activeRequestId) return;
          const lane: EngineLane = msg.engine === 'lc0' ? 'lc0' : 'stockfish';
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
          const reqId = typeof msg.requestId === 'string' ? msg.requestId : this.activeRequestId;
          if (reqId && this.activeRequestId && reqId !== this.activeRequestId) return;
          for (const cb of this.maiaListeners) cb(msg.data as MaiaPrediction, reqId);
          return;
        }

        if (type === 'status') {
          const statusMsg: EngineStatusMessage = {
            engine: (msg.engine as EngineStatusMessage['engine']) ?? 'stockfish',
            state: (msg.state as EngineStatusState) ?? 'idle',
            detail: typeof msg.detail === 'string' ? msg.detail : undefined,
          };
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
      this.ws = null;
      this.serverSearchActive = false;
      this.cancelPendingFrames();
      if (this.evalListeners.size > 0 || this.maiaListeners.size > 0) {
        if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, 1200);
      }
    };

    socket.onerror = () => {
      // onclose handles reconnect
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
    this.cancelPendingFrames();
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
      if (this.activeRequestId !== requestId || !this.pendingAnalyzePayload) return;
      if (this.sendRaw(this.pendingAnalyzePayload)) {
        this.serverSearchActive = true;
      }
    }, delayMs);

    return requestId;
  }

  stop(engine: 'stockfish' | 'lc0' | 'all' = 'all'): void {
    if (engine === 'all') {
      this.clearAnalyzeDebounce();
      this.pendingAnalyzePayload = null;
      this.serverSearchActive = false;
      this.cancelPendingFrames();
    } else {
      this.cancelPendingFrames(engine);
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
    };
  }

  onMaia(cb: MaiaListener): () => void {
    this.maiaListeners.add(cb);
    this.connect();
    return () => {
      this.maiaListeners.delete(cb);
    };
  }

  onStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    this.connect();
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  onError(cb: ErrorListener): () => void {
    this.errorListeners.add(cb);
    this.connect();
    return () => {
      this.errorListeners.delete(cb);
    };
  }
}

export const engineWs = new TripleEngineWsClient();

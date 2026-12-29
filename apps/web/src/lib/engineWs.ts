import type { EngineEvaluation, MaiaPrediction } from '@escaque/shared';

export type EngineLane = 'stockfish' | 'lc0';
export type EngineStatusState = 'starting' | 'running' | 'idle' | 'unavailable';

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

type EvalListener = (msg: EngineEvalMessage) => void;
type MaiaListener = (pred: MaiaPrediction, requestId: string) => void;
type StatusListener = (msg: EngineStatusMessage) => void;
type ErrorListener = (msg: EngineErrorMessage) => void;

class TripleEngineWsClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private seq = 0;
  private activeRequestId = '';
  private pendingAnalyzePayload: string | null = null;

  private evalListeners = new Set<EvalListener>();
  private maiaListeners = new Set<MaiaListener>();
  private statusListeners = new Set<StatusListener>();
  private errorListeners = new Set<ErrorListener>();

  private connect(): void {
    if (typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/engine`;
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.pendingAnalyzePayload) {
        socket.send(this.pendingAnalyzePayload);
      }
    };

    socket.onmessage = (event) => {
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
          for (const cb of this.evalListeners) cb(payload);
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
      if (this.evalListeners.size > 0 || this.maiaListeners.size > 0) {
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, 1200);
      }
    };

    socket.onerror = () => {
      // onclose handles reconnect
    };
  }

  private sendRaw(payload: string): void {
    this.connect();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
    }
  }

  analyze(req: AnalyzeEnginesRequest): string {
    const requestId = `req-${++this.seq}`;
    this.activeRequestId = requestId;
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
    this.sendRaw(payload);
    return requestId;
  }

  stop(engine: 'stockfish' | 'lc0' | 'all' = 'all'): void {
    if (engine === 'all') {
      this.pendingAnalyzePayload = null;
    }
    this.sendRaw(JSON.stringify({ type: 'stop', engine }));
  }

  onEval(cb: EvalListener): () => void {
    this.evalListeners.add(cb);
    this.connect();
    return () => {
      this.evalListeners.delete(cb);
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

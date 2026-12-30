import type { OpeningExplorerResult } from '@escaque/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearApiCache,
  createAbortableLane,
  fetchExplorerCached,
  getApiCacheStats,
  getCachedEco,
  getCachedExplorer,
  isAbortError,
  LruCache,
  lookupEcoCached,
} from '../../web/src/lib/api.js';
import {
  clearPreloadedPieceSets,
  getPreloadedPieceSets,
  PIECE_SVG_CODES,
  preloadPieceSet,
} from '../../web/src/lib/boardPrefs.js';
import {
  CHESS_CACHE_MAX,
  clearChessCache,
  computeLegalDests,
  getCachedPositionInfo,
  getChessCacheStats,
  isPromotionMoveCached,
} from '../../web/src/lib/chessCache.js';
import { stripShowcaseLayerBlocks } from '../../web/src/lib/cssStripShowcase.js';
import {
  getThemeSwatch,
  NAV_STYLE_IDS,
  THEME_META_LIST,
  THEME_SWATCH_MAP,
} from '../../web/src/lib/devandRuntime.js';
import {
  ENGINE_ANALYZE_DEBOUNCE_MS,
  type EngineWsSocketLike,
  TripleEngineWsClient,
} from '../../web/src/lib/engineWs.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ITALIAN_FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
const PROMO_FEN = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';

afterEach(() => {
  clearApiCache();
  clearChessCache();
  clearPreloadedPieceSets();
  vi.restoreAllMocks();
});

describe('Client Chess LRU Cache (chessCache.ts)', () => {
  it('memoiza dests legales, turnColor, inCheck y promociones en una sola pasada con protección ante mutaciones', () => {
    const info1 = getCachedPositionInfo(START_FEN);
    expect(info1.valid).toBe(true);
    expect(info1.turnColor).toBe('white');
    expect(info1.inCheck).toBe(false);
    expect(info1.dests.get('e2')).toEqual(expect.arrayContaining(['e3', 'e4']));

    const destsA = computeLegalDests(START_FEN);
    const destsB = computeLegalDests(START_FEN);
    expect(destsA.get('g1')).toEqual(expect.arrayContaining(['f3', 'h3']));

    // Mutating returned Map must NEVER corrupt the cached entry
    destsA.delete('e2');
    destsA.set('g1', []);
    expect(destsB.get('e2')).toEqual(expect.arrayContaining(['e3', 'e4']));
    expect(computeLegalDests(START_FEN).get('g1')).toEqual(expect.arrayContaining(['f3', 'h3']));

    const stats = getChessCacheStats();
    expect(stats.misses).toBe(1);
    expect(stats.hits).toBe(3);

    // Promotion detection via same cache
    expect(isPromotionMoveCached(PROMO_FEN, 'a7', 'a8')).toBe(true);
    expect(isPromotionMoveCached(PROMO_FEN, 'e1', 'e2')).toBe(false);

    // Partial/invalid FEN falls back safely without throwing
    const invalid = getCachedPositionInfo('invalid-partial-fen');
    expect(invalid.valid).toBe(false);
    expect(invalid.dests.size).toBe(0);
  });

  it('respeta estrictamente el límite LRU de 512 FENs', () => {
    for (let i = 0; i < CHESS_CACHE_MAX + 40; i++) {
      // Distinct move clock keeps each FEN key unique
      computeLegalDests(`rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 ${i + 1}`);
    }
    const stats = getChessCacheStats();
    expect(stats.size).toBe(CHESS_CACHE_MAX);
    expect(stats.maxSize).toBe(512);
  });
});

describe('Client API LRU Cache & AbortController Deduplication (api.ts)', () => {
  it('sirve /api/explorer y /api/openings/eco/lookup desde LRU en 0ms por EPD y cancela solicitudes obsoletas', async () => {
    const sampleExplorer: OpeningExplorerResult = {
      source: 'masters',
      white: 500,
      draws: 700,
      black: 300,
      moves: [{ uci: 'e2e4', san: 'e4', white: 250, draws: 350, black: 150 }],
      topGames: [],
      offlineFallback: false,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('/api/explorer')) {
        return new Response(JSON.stringify(sampleExplorer), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('/api/openings/eco/lookup')) {
        return new Response(
          JSON.stringify({
            opening: {
              eco: 'C50',
              name: 'Italian Game',
              nameEs: 'Apertura Italiana',
              pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4',
              uci: 'e2e4 e7e5 g1f3 b8c6 f1c4',
              epd: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq -',
            },
            queryMs: 0.1,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    // 1. Explorer caches by normalized EPD (different halfmove/fullmove clocks hit same cache entry!)
    const exp1 = await fetchExplorerCached(START_FEN, 'masters');
    expect(exp1.white).toBe(500);
    expect(getCachedExplorer(START_FEN, 'masters')?.white).toBe(500);

    const startFenDifferentClock = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 4 12';
    const exp2 = await fetchExplorerCached(startFenDifferentClock, 'masters');
    expect(exp2.white).toBe(500);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // 2. ECO lookup caches by EPD
    const eco1 = await lookupEcoCached(ITALIAN_FEN);
    expect(eco1.opening?.eco).toBe('C50');
    expect(getCachedEco(ITALIAN_FEN)?.opening?.eco).toBe('C50');
    const eco2 = await lookupEcoCached(ITALIAN_FEN);
    expect(eco2.opening?.eco).toBe('C50');
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    expect(getApiCacheStats().explorerEntries).toBe(1);
    expect(getApiCacheStats().ecoEntries).toBe(1);
  });

  it('aborta solicitudes previas en el mismo lane cuando el usuario avanza rápido con flechas', async () => {
    const abortedSignals: boolean[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const signal = init?.signal;
      return new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => {
          resolve(
            new Response(
              JSON.stringify({
                source: 'masters',
                white: url.includes('Bc4') || url.includes('2B1P3') ? 999 : 111,
                draws: 0,
                black: 0,
                moves: [],
                topGames: [],
                offlineFallback: false,
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            )
          );
        }, 35);

        signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          abortedSignals.push(true);
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    const p1 = fetchExplorerCached(START_FEN, 'masters', { laneKey: 'scrub' });
    const p2 = fetchExplorerCached(ITALIAN_FEN, 'masters', { laneKey: 'scrub' });

    await expect(p1).rejects.toSatisfy((err: unknown) => isAbortError(err));
    const res2 = await p2;
    expect(res2.white).toBe(999);
    expect(abortedSignals).toHaveLength(1);

    // Local abortable lane helper
    const lane = createAbortableLane();
    const s1 = lane.nextSignal();
    const s2 = lane.nextSignal();
    expect(s1.aborted).toBe(true);
    expect(s2.aborted).toBe(false);
    lane.abort();
    expect(s2.aborted).toBe(true);

    // Direct LRU cache eviction test
    const lru = new LruCache<string, number>(2);
    lru.set('a', 1);
    lru.set('b', 2);
    expect(lru.get('a')).toBe(1); // promotes 'a'
    lru.set('c', 3); // evicts 'b'
    expect(lru.has('b')).toBe(false);
    expect(lru.get('a')).toBe(1);
    expect(lru.get('c')).toBe(3);
  });
});

describe('Client Engine WebSocket Debounce & Stop Cancellation (engineWs.ts)', () => {
  it('coalesce ráfagas rápidas en 45ms, detiene búsqueda activa inmediatamente y descarta frames obsoletos', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const mockSocket: EngineWsSocketLike = {
      readyState: 1,
      send(raw: string) {
        sent.push(JSON.parse(raw) as Record<string, unknown>);
      },
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
    };

    const client = new TripleEngineWsClient({
      debounceMs: 30,
      createSocket: () => mockSocket,
    });
    expect(ENGINE_ANALYZE_DEBOUNCE_MS).toBe(45);

    const receivedEvals: string[] = [];
    client.onEval((msg) => receivedEvals.push(`${msg.requestId}:${msg.data.fen}`));

    // 1. Rapid 5-keystroke scrub -> ONLY the 5th resting FEN is sent once after debounce
    const req1 = client.analyze({ fen: START_FEN, stockfish: { enabled: true } });
    client.analyze({ fen: 'fen-2', stockfish: { enabled: true } });
    client.analyze({ fen: 'fen-3', stockfish: { enabled: true } });
    client.analyze({ fen: 'fen-4', stockfish: { enabled: true } });
    const req5 = client.analyze({ fen: ITALIAN_FEN, stockfish: { enabled: true } });

    expect(sent).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 55));

    expect(sent).toHaveLength(1);
    expect(sent[0].type).toBe('analyze');
    expect(sent[0].requestId).toBe(req5);
    expect(sent[0].fen).toBe(ITALIAN_FEN);

    // 2. Stale eval from req1 is dropped; active req5 eval is delivered
    mockSocket.onmessage?.({
      data: JSON.stringify({
        type: 'eval',
        engine: 'stockfish',
        requestId: req1,
        done: true,
        data: { fen: START_FEN, depth: 12, lines: [], engineName: 'SF', engineKind: 'stockfish' },
      }),
    });
    mockSocket.onmessage?.({
      data: JSON.stringify({
        type: 'eval',
        engine: 'stockfish',
        requestId: req5,
        done: true,
        data: { fen: ITALIAN_FEN, depth: 14, lines: [], engineName: 'SF', engineKind: 'stockfish' },
      }),
    });
    expect(receivedEvals).toEqual([`${req5}:${ITALIAN_FEN}`]);

    // 3. Starting a new scrub while server search is active sends ONE immediate `stop`, then debounces new `analyze`
    sent.length = 0;
    client.analyze({ fen: 'fen-next-1', stockfish: { enabled: true } });
    client.analyze({ fen: 'fen-next-2', stockfish: { enabled: true } });
    expect(sent).toEqual([{ type: 'stop', engine: 'all' }]);

    // 4. Calling stop() before debounce fires cancels the queued analyze completely
    client.stop('all');
    await new Promise((r) => setTimeout(r, 55));
    expect(sent.filter((m) => m.type === 'analyze')).toHaveLength(0);
  });
});

describe('Zero-Flash Active Piece SVG Preloader (boardPrefs.ts)', () => {
  it('precarga las 12 piezas SVG (wK..bP) una sola vez por set y al cambiar de set', async () => {
    const requestedSrcs: string[] = [];
    const originalImage = globalThis.Image;

    class MockImage {
      decoding = '';
      complete = false;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = '';

      get src() {
        return this._src;
      }

      set src(val: string) {
        this._src = val;
        requestedSrcs.push(val);
        this.complete = true;
        queueMicrotask(() => this.onload?.());
      }

      decode() {
        return Promise.resolve();
      }
    }

    Object.defineProperty(globalThis, 'Image', {
      configurable: true,
      writable: true,
      value: MockImage,
    });

    try {
      expect(PIECE_SVG_CODES).toHaveLength(12);
      await preloadPieceSet('cburnett');
      expect(requestedSrcs).toHaveLength(12);
      expect(requestedSrcs[0]).toBe('/pieces/cburnett/wK.svg');
      expect(requestedSrcs[11]).toBe('/pieces/cburnett/bP.svg');
      expect(getPreloadedPieceSets()).toEqual(['cburnett']);

      // Idempotent second call for same set performs 0 extra fetches
      await preloadPieceSet('cburnett');
      expect(requestedSrcs).toHaveLength(12);

      // Switching set preloads the new 12 SVGs cleanly
      await preloadPieceSet('cardinal');
      expect(requestedSrcs).toHaveLength(24);
      expect(requestedSrcs[12]).toBe('/pieces/cardinal/wK.svg');
      expect(getPreloadedPieceSets()).toEqual(['cburnett', 'cardinal']);
    } finally {
      Object.defineProperty(globalThis, 'Image', {
        configurable: true,
        writable: true,
        value: originalImage,
      });
    }
  });
});

describe('Lazy devand-ui Metadata & Showcase CSS Stripper', () => {
  it('expone mapa ligero de 19 temas y 7 estilos de navegación sin importar themes-data.js', () => {
    expect(THEME_META_LIST).toHaveLength(19);
    expect(Object.keys(THEME_SWATCH_MAP)).toHaveLength(19);
    expect(NAV_STYLE_IDS).toEqual([
      'style-1',
      'style-2',
      'style-3',
      'style-4',
      'style-5',
      'style-6',
      'style-7',
    ]);
    expect(getThemeSwatch('obsidian')).toBe('#000000');
    expect(getThemeSwatch('cobalt')).toBe('#005eeb');
    expect(THEME_META_LIST.map((t) => t.order)).toEqual(Array.from({ length: 19 }, (_, index) => index + 1));
  });

  it('elimina solo bloques @layer showcase { ... } preservando el orden determinístico de capas y resto del CSS', () => {
    const sampleCss = [
      '@layer theme, base, reset, tokens, themes, atomic, presets, motion, nav, components, showcase, utilities;',
      '@layer base { .cg-wrap { position: relative; } }',
      '@layer showcase { .demo-only { content: "}"; } @media (min-width: 600px) { .nested { color: red; } } }',
      '@layer showcase;',
      '@layer components { .modal-window { display: block; } }',
      '@layer utilities { .hidden { display: none; } }',
    ].join('\n');

    const stripped = stripShowcaseLayerBlocks(sampleCss);
    expect(stripped).toContain(
      '@layer theme, base, reset, tokens, themes, atomic, presets, motion, nav, components, showcase, utilities;'
    );
    expect(stripped).toContain('@layer base { .cg-wrap { position: relative; } }');
    expect(stripped).toContain('@layer showcase;');
    expect(stripped).toContain('@layer components { .modal-window { display: block; } }');
    expect(stripped).toContain('@layer utilities { .hidden { display: none; } }');
    expect(stripped).not.toContain('.demo-only');
    expect(stripped).not.toContain('.nested');
  });
});

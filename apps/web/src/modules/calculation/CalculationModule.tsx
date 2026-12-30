import {
  type BloodInspectFenData,
  type EngineEvaluation,
  findHangingPieces,
  formatEvalScore,
  formatSan,
  type PuzzleRecord,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { CheckCircle2, Cpu, Play, RefreshCw, ShieldAlert } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import {
  type BoardArrow,
  type BoardHighlight,
  ChessboardSolid,
} from '../../components/board/ChessboardSolid';
import {
  DuMatrixThinking,
  DuPrettyTabs,
  DuRollingNumber,
  DuSlotText,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, profile, showToast } from '../../store/appStore';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

function randomSquare(): string {
  return FILES[Math.floor(Math.random() * 8)] + RANKS[Math.floor(Math.random() * 8)];
}

function isLightSquare(sq: string): boolean {
  const f = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const r = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
  return (f + r) % 2 === 1;
}

export function CalculationModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;

  const [tab, setTab] = createSignal<'coordinates' | 'colors' | 'hanging' | 'candidates'>('coordinates');

  const [coordActive, setCoordActive] = createSignal(false);
  const [coordSeconds, setCoordSeconds] = createSignal(30);
  const [coordTarget, setCoordTarget] = createSignal('e4');
  const [coordScore, setCoordScore] = createSignal(0);
  const [coordTotal, setCoordTotal] = createSignal(0);
  const [hideCoords, setHideCoords] = createSignal(true);
  const [coordOrient, setCoordOrient] = createSignal<'white' | 'black'>('white');

  const [colorTarget, setColorTarget] = createSignal('d5');
  const [colorScore, setColorScore] = createSignal(0);
  const [colorTotal, setColorTotal] = createSignal(0);
  const [colorFeedback, setColorFeedback] = createSignal('');

  const [scanFen, setScanFen] = createSignal(
    'r1bqk2r/pppp1ppp/2n5/4n3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5'
  );
  const [targetHangingSquares, setTargetHangingSquares] = createSignal<string[]>([]);
  const [bloodInspection, setBloodInspection] = createSignal<BloodInspectFenData | null>(null);
  const [foundSquares, setFoundSquares] = createSignal<string[]>([]);
  const [scanDone, setScanDone] = createSignal(false);

  const [candFen, setCandFen] = createSignal(
    'r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 2 8'
  );
  const [candInput, setCandInput] = createSignal('');
  const [candPlan, setCandPlan] = createSignal('');
  const [candEval, setCandEval] = createSignal<EngineEvaluation | null>(null);
  const [candLoading, setCandLoading] = createSignal(false);

  const handleColorGuess = (guessLight: boolean) => {
    const target = colorTarget();
    const actualLight = isLightSquare(target);
    const ok = guessLight === actualLight;
    const nextTotal = colorTotal() + 1;
    const nextScore = colorScore() + (ok ? 1 : 0);
    setColorTotal(nextTotal);
    setColorScore(nextScore);

    if (ok) {
      setColorFeedback(
        tr(
          `${target}: ${actualLight ? 'light' : 'dark'} (correct)`,
          `${target}: ${actualLight ? 'clara' : 'oscura'} (acierto)`
        )
      );
      playChessSound('correct', soundOn());
    } else {
      setColorFeedback(
        tr(
          `${target} is ${actualLight ? 'light' : 'dark'}`,
          `${target} es ${actualLight ? 'clara' : 'oscura'}`
        )
      );
      playChessSound('wrong', soundOn());
    }
    setColorTarget(randomSquare());
    if (nextTotal % 10 === 0) {
      void api.post('/api/calculation/log', {
        drillType: 'square_color',
        score: nextScore,
        total: nextTotal,
        durationSec: 20,
      });
    }
  };

  onMount(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (tab() !== 'colors') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        handleColorGuess(true);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleColorGuess(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    onCleanup(() => {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown);
    });
  });

  createEffect(() => {
    if (!coordActive()) return;
    const id = window.setInterval(() => {
      setCoordSeconds((s) => {
        if (s <= 1) {
          setCoordActive(false);
          playChessSound('finish', soundOn());
          void api.post('/api/calculation/log', {
            drillType: 'coordinates',
            score: coordScore(),
            total: Math.max(1, coordTotal()),
            durationSec: 30,
          });
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    onCleanup(() => window.clearInterval(id));
  });

  const loadHangingPosition = async () => {
    try {
      const res = await api.get<{
        fen: string;
        inspection: BloodInspectFenData;
        undefendedSquares: string[];
      }>('/api/calculation/hanging-position?minRating=900&maxRating=1750');
      if (disposed) return;
      const undef =
        res.undefendedSquares?.length > 0
          ? res.undefendedSquares
          : res.inspection.hangingPieces.filter((h) => h.status === 'undefended').map((h) => h.square);
      setScanFen(res.fen);
      setBloodInspection(res.inspection);
      setTargetHangingSquares(undef);
      setFoundSquares([]);
      setScanDone(false);
      return;
    } catch {
      if (disposed) return;
      const fallback = 'r1bqk2r/pppp1ppp/2n5/4n3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5';
      const localFound = findHangingPieces(fallback).map((h) => h.square);
      setScanFen(fallback);
      setBloodInspection(null);
      setTargetHangingSquares(localFound);
      setFoundSquares([]);
      setScanDone(false);
    }
  };

  const loadCandidatePosition = async () => {
    try {
      const res = await api.get<{ puzzle?: PuzzleRecord | null; puzzles?: PuzzleRecord[] }>(
        '/api/puzzles/next?mode=theme&theme=middlegame&minRating=1200&maxRating=1850&limit=1'
      );
      if (disposed) return;
      const picked = res.puzzles?.[0] ?? res.puzzle;
      if (picked) {
        const c = new Chess(picked.fen);
        const first = picked.movesUci[0];
        if (first && first.length >= 4) {
          c.move({ from: first.slice(0, 2), to: first.slice(2, 4), promotion: first[4] });
        }
        setCandFen(c.fen());
      }
    } catch {
      // keep default
    }
    if (disposed) return;
    setCandInput('');
    setCandPlan('');
    setCandEval(null);
  };

  createEffect(() => {
    const current = tab();
    if (current === 'hanging') void loadHangingPosition();
    if (current === 'candidates') void loadCandidatePosition();
  });

  const handleCoordClick = (sq: string) => {
    if (!coordActive()) return;
    setCoordTotal((t) => t + 1);
    if (sq === coordTarget()) {
      setCoordScore((s) => s + 1);
      playChessSound('correct', soundOn());
      setCoordTarget(randomSquare());
    } else {
      playChessSound('wrong', soundOn());
    }
  };

  const handleHangingClick = (sq: string) => {
    if (scanDone()) return;
    const targets = targetHangingSquares();
    if (targets.includes(sq)) {
      if (!foundSquares().includes(sq)) {
        const next = [...foundSquares(), sq];
        setFoundSquares(next);
        playChessSound('correct', soundOn());
        if (next.length >= targets.length) {
          setScanDone(true);
          playChessSound('finish', soundOn());
          void api.post('/api/calculation/log', {
            drillType: 'hanging_scanner',
            score: next.length,
            total: targets.length,
            durationSec: 15,
          });
          showToast(tr('All undefended pieces found.', 'Todas las piezas indefensas detectadas.'), 'ok');
        }
      }
    } else {
      playChessSound('wrong', soundOn());
      showToast(
        tr(
          `${sq} is defended or empty. Look for attacked pieces with zero defenders.`,
          `${sq} está defendida o vacía. Busca piezas atacadas sin defensores.`
        ),
        'info'
      );
    }
  };

  const revealCandidates = async () => {
    setCandLoading(true);
    try {
      const ev = await api.post<EngineEvaluation>('/api/engines/evaluate', {
        fen: candFen(),
        depth: 16,
        multiPv: 3,
      });
      if (disposed) return;
      setCandEval(ev);
      await api.post('/api/calculation/log', {
        drillType: 'candidates',
        score: 1,
        total: 1,
        durationSec: 60,
      });
    } finally {
      if (!disposed) setCandLoading(false);
    }
  };

  const hangingHighlights = createMemo<BoardHighlight[]>(() =>
    foundSquares().map((sq) => ({ square: sq, brush: 'green' as const }))
  );

  const candArrows = createMemo<BoardArrow[]>(() => {
    const firstMove = candEval()?.lines[0]?.pvUci[0];
    if (!firstMove || firstMove.length < 4) return [];
    return [{ from: firstMove.slice(0, 2), to: firstMove.slice(2, 4), brush: 'green' }];
  });

  return (
    <div class="space-y-3.5">
      <DuPrettyTabs
        size="sm"
        ariaLabel={tr('Board vision and calculation drills', 'Ejercicios de visualización y cálculo')}
        value={tab()}
        onChange={setTab}
        options={[
          { id: 'coordinates', label: tr('30s Coordinates', 'Coordenadas 30s') },
          { id: 'colors', label: tr('Square Color', 'Color de casilla') },
          { id: 'hanging', label: tr('Loose Pieces', 'Piezas sueltas') },
          { id: 'candidates', label: tr('Candidate Moves', 'Candidatas') },
        ]}
      />

      <Show when={tab() === 'coordinates'}>
        <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <ChessboardSolid
              fen="8/8/8/8/8/8/8/8 w - - 0 1"
              orientation={coordOrient()}
              interactive={false}
              coordinates={!hideCoords()}
              onSquareClick={handleCoordClick}
              maxWidth={510}
            />
          </div>
          <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-5 gap-4 lg:col-span-6">
            <div class="simple-container justify-between align-center">
              <span class="title-small on-surface-text">{tr('Find the square', 'Encuentra la casilla')}</span>
              <span
                class="headline-small primary-text tabular-nums"
                style={{ 'font-family': 'var(--app-mono-font)' }}
              >
                <DuRollingNumber value={coordSeconds()} />s
              </span>
            </div>

            <div class="content-box background rounded-xl border border-[var(--border-hairline)] p-6 align-center justify-center gap-2">
              <div class="display-large on-surface-text">
                <DuSlotText text={coordTarget()} />
              </div>
              <div class="body-small on-surface-variant-text tabular-nums">
                {tr('Hits:', 'Aciertos:')}{' '}
                <strong class="on-surface-text">
                  <DuRollingNumber value={coordScore()} />
                </strong>{' '}
                / {coordTotal()}
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3">
              <DuSwitch
                checked={hideCoords()}
                onChange={setHideCoords}
                label={tr('Hide board coordinates', 'Ocultar coordenadas')}
              />
              <select
                value={coordOrient()}
                aria-label={tr('Board orientation', 'Orientación del tablero')}
                onChange={(e) => setCoordOrient(e.currentTarget.value as 'white' | 'black')}
                class="du-custom-select"
                style={{ 'min-inline-size': '145px' }}
              >
                <option value="white">{tr('White side', 'Vista Blancas')}</option>
                <option value="black">{tr('Black side', 'Vista Negras')}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setCoordScore(0);
                setCoordTotal(0);
                setCoordSeconds(30);
                setCoordTarget(randomSquare());
                setCoordActive(true);
              }}
              class="style-7 rounded primary-container on-primary-container-text variant-bright anim-ripple"
            >
              <Play class="h-4 w-4" aria-hidden="true" />
              <span>
                {coordActive()
                  ? tr('Restart 30s round', 'Reiniciar ronda 30s')
                  : tr('Start 30s round', 'Iniciar ronda 30s')}
              </span>
            </button>
          </div>
        </div>
      </Show>

      <Show when={tab() === 'colors'}>
        <div class="mx-auto max-w-md content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-5 align-center text-center gap-4">
          <div class="simple-container justify-between align-center full-width">
            <span class="title-small on-surface-text">{tr('Square color', 'Color de casilla')}</span>
            <span class="body-small on-surface-variant-text tabular-nums">
              <strong class="on-surface-text">
                <DuRollingNumber value={colorScore()} />
              </strong>{' '}
              / {colorTotal()}
            </span>
          </div>

          <div class="content-box background rounded-xl border border-[var(--border-hairline)] p-6 full-width align-center justify-center">
            <div class="display-large on-surface-text">
              <DuSlotText text={colorTarget()} />
            </div>
          </div>

          <div class="grid w-full grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleColorGuess(true)}
              class="style-3 rounded-xl border border-[var(--border-hairline)]"
              style={{ background: '#ede9e0', color: '#181a1e' }}
            >
              <span>{tr('Light', 'Clara')}</span>
              <kbd class="ml-2 text-xs opacity-60">L</kbd>
            </button>
            <button
              type="button"
              onClick={() => handleColorGuess(false)}
              class="style-3 rounded-xl border border-[var(--border-hairline)]"
              style={{ background: '#23262c', color: '#f4f1ea' }}
            >
              <span>{tr('Dark', 'Oscura')}</span>
              <kbd class="ml-2 text-xs opacity-60">D</kbd>
            </button>
          </div>

          <div class="min-h-[20px] body-small on-surface-variant-text" aria-live="polite">
            {colorFeedback() ||
              tr('Use L / D or arrow keys for instant drills.', 'Usa L / D o flechas para entrenar rápido.')}
          </div>
        </div>
      </Show>

      <Show when={tab() === 'hanging'}>
        <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <ChessboardSolid
              fen={scanFen()}
              interactive={false}
              highlightedSquares={hangingHighlights()}
              onSquareClick={handleHangingClick}
              maxWidth={510}
            />
          </div>
          <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3.5 lg:col-span-6">
            <div class="simple-container justify-between align-center gap-8">
              <div class="simple-container align-center gap-8 title-small on-surface-text">
                <ShieldAlert class="h-4 w-4 primary-text" aria-hidden="true" />
                <span>{tr('Undefended Pieces', 'Piezas sin defensa')}</span>
              </div>
              <span class="status-chip tabular-nums" data-tone="primary">
                <DuRollingNumber value={foundSquares().length} /> / {targetHangingSquares().length}
              </span>
            </div>

            <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
              {tr(
                'Click every attacked piece (White or Black) with zero defenders.',
                'Haz clic sobre cada pieza atacada (blanca o negra) con cero defensores.'
              )}
            </p>

            <Show when={bloodInspection()}>
              {(ins) => (
                <div class="content-box background rounded-xl border border-[var(--border-hairline)] p-3 body-small on-surface-variant-text tabular-nums">
                  {tr('Phase:', 'Fase:')} <strong class="on-surface-text">{ins().phase}</strong> ·{' '}
                  {tr('Material:', 'Material:')}{' '}
                  <strong class="on-surface-text">
                    {ins().material.white} vs {ins().material.black}
                  </strong>
                </div>
              )}
            </Show>

            <div aria-live="polite">
              <Show when={scanDone()}>
                <div class="du-banner">
                  <CheckCircle2
                    class="h-4 w-4 shrink-0"
                    style={{ color: 'var(--md-sys-color-success)' }}
                    aria-hidden="true"
                  />
                  <span class="body-small on-surface-text">
                    {tr('Scan complete', 'Escaneo completo')} ({targetHangingSquares().join(', ')}).
                  </span>
                </div>
              </Show>
            </div>

            <button
              type="button"
              onClick={() => void loadHangingPosition()}
              class="style-7 rounded primary-container on-primary-container-text variant-bright anim-ripple"
            >
              <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Next Position', 'Nueva posición')}</span>
            </button>
          </div>
        </div>
      </Show>

      <Show when={tab() === 'candidates'}>
        <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <ChessboardSolid
              fen={candFen()}
              orientation={candFen().split(' ')[1] === 'b' ? 'black' : 'white'}
              interactive={false}
              arrows={candArrows()}
              maxWidth={510}
            />
          </div>
          <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3.5 lg:col-span-6">
            <div class="simple-container justify-between align-center gap-8">
              <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                {tr('Candidate Moves', 'Jugadas candidatas')}
              </h3>
              <span class="status-chip" data-tone="primary">
                {candFen().split(' ')[1] === 'b'
                  ? tr('Black to move', 'Juegan Negras')
                  : tr('White to move', 'Juegan Blancas')}
              </span>
            </div>

            <div class="du-field-group">
              <label class="du-field-label" for="cand-moves">
                {tr('Your 2–3 candidate moves', 'Tus 2–3 jugadas candidatas')}
              </label>
              <input
                id="cand-moves"
                type="text"
                autocomplete="off"
                spellcheck={false}
                value={candInput()}
                onInput={(e) => setCandInput(e.currentTarget.value)}
                placeholder={tr('e.g. 1) Nd5  2) Bxf6  3) Re1…', 'Ej. 1) Cd5  2) Axf6  3) Te1…')}
                class="style-2 full-width"
              />
            </div>

            <div class="du-field-group">
              <label class="du-field-label" for="cand-plan">
                {tr('Calculated line & assessment', 'Línea calculada y valoración')}
              </label>
              <textarea
                id="cand-plan"
                rows={3}
                value={candPlan()}
                onInput={(e) => setCandPlan(e.currentTarget.value)}
                placeholder={tr('If I play…, opponent replies…', 'Si juego…, el rival responde…')}
                class="style-2 du-autogrow full-width"
              />
            </div>

            <div class="simple-container wrap gap-8">
              <button
                type="button"
                disabled={candLoading()}
                onClick={() => void revealCandidates()}
                class={`style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple ${
                  candLoading() ? 'anim-shimmer-sweep' : ''
                }`}
              >
                <Cpu class="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {candLoading()
                    ? tr('Evaluating with Stockfish 19…', 'Evaluando con Stockfish 19…')
                    : tr('Compare with Stockfish 19', 'Comparar con Stockfish 19')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void loadCandidatePosition()}
                class="style-7 slim rounded surface-container anim-ripple"
              >
                {tr('Another position', 'Otra posición')}
              </button>
            </div>

            <Show when={candLoading()}>
              <DuMatrixThinking label={tr('Calculating top 3 lines…', 'Calculando top 3…')} />
            </Show>

            <Show when={candEval()}>
              {(ev) => (
                <div
                  class="content-box background rounded-xl border border-[var(--border-hairline)] p-3.5 gap-2"
                  aria-live="polite"
                >
                  <div class="label-medium" style={{ color: 'var(--engine-sf)' }}>
                    {tr(
                      `Stockfish 19 Top 3 (Depth ${ev().depth})`,
                      `Top 3 Stockfish 19 (Prof. ${ev().depth})`
                    )}
                  </div>
                  <For each={ev().lines}>
                    {(line) => (
                      <div class="flex items-baseline gap-2.5">
                        <span
                          class="w-12 text-right label-medium primary-text tabular-nums shrink-0"
                          style={{ 'font-family': 'var(--app-mono-font)' }}
                        >
                          {formatEvalScore(line.scoreCp, line.scoreMate)}
                        </span>
                        <span class="body-small on-surface-text">
                          {line.pvSan
                            .slice(0, 6)
                            .map((s) => formatSan(s, notation()))
                            .join(' ')}
                        </span>
                      </div>
                    )}
                  </For>
                </div>
              )}
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}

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
  DuAsyncButton,
  DuBadge,
  DuMatrixThinking,
  DuPrettyChoice,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  DuSlotText,
  DuSwitch,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, profile, showToast } from '../../store/appStore';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';

function randomSquare(): string {
  return FILES[Math.floor(Math.random() * 8)] + RANKS[Math.floor(Math.random() * 8)];
}

function isLightSquare(sq: string): boolean {
  const f = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const r = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
  return (f + r) % 2 === 1;
}

const VISION_MODES = [
  { id: 'coordinates' as const, labelEn: '30s Coordinates', labelEs: 'Coordenadas 30s' },
  { id: 'colors' as const, labelEn: 'Square Color', labelEs: 'Color de casilla' },
  { id: 'hanging' as const, labelEn: 'Loose Pieces', labelEs: 'Piezas sueltas' },
  { id: 'candidates' as const, labelEn: 'Candidate Moves', labelEs: 'Candidatas' },
];

function formatGamePhase(phase: string): string {
  const p = phase.toLowerCase();
  if (p === 'opening') return tr('Opening', 'Apertura');
  if (p === 'middlegame') return tr('Middlegame', 'Medio juego');
  if (p === 'endgame') return tr('Endgame', 'Final');
  return phase;
}

export function CalculationModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let hangingAbort: AbortController | null = null;
  let candAbort: AbortController | null = null;
  let evalAbort: AbortController | null = null;
  let coordBoardEl: HTMLDivElement | undefined;
  let coordCardEl: HTMLDivElement | undefined;
  let colorCardEl: HTMLDivElement | undefined;
  let hangingBoardEl: HTMLDivElement | undefined;
  let hangingDoneEl: HTMLDivElement | undefined;
  let candEvalWrapEl: HTMLDivElement | undefined;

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

  const [loadingHanging, setLoadingHanging] = createSignal(false);
  const [scanFen, setScanFen] = createSignal(
    'r1bqk2r/pppp1ppp/2n5/4n3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5'
  );
  const [targetHangingSquares, setTargetHangingSquares] = createSignal<string[]>([]);
  const [bloodInspection, setBloodInspection] = createSignal<BloodInspectFenData | null>(null);
  const [foundSquares, setFoundSquares] = createSignal<string[]>([]);
  const [scanDone, setScanDone] = createSignal(false);

  const [loadingCandPos, setLoadingCandPos] = createSignal(false);
  const [candFen, setCandFen] = createSignal(
    'r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 2 8'
  );
  const [candInput, setCandInput] = createSignal('');
  const [candPlan, setCandPlan] = createSignal('');
  const [candEval, setCandEval] = createSignal<EngineEvaluation | null>(null);
  const [candLoading, setCandLoading] = createSignal(false);

  const orientOptions = createMemo(() => [
    {
      id: 'white' as const,
      label: tr('White', 'Blancas'),
      icon: () => (
        <span
          class="inline-block h-2 w-2 rounded-full shrink-0"
          style={{ background: '#f4f2ec', border: SIDE_DOT_BORDER }}
          aria-hidden="true"
        />
      ),
    },
    {
      id: 'black' as const,
      label: tr('Black', 'Negras'),
      icon: () => (
        <span
          class="inline-block h-2 w-2 rounded-full shrink-0"
          style={{ background: '#1e2127', border: SIDE_DOT_BORDER }}
          aria-hidden="true"
        />
      ),
    },
  ]);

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
      triggerSpringPop(colorCardEl);
    } else {
      setColorFeedback(
        tr(
          `${target} is ${actualLight ? 'light' : 'dark'}`,
          `${target} es ${actualLight ? 'clara' : 'oscura'}`
        )
      );
      playChessSound('wrong', soundOn());
      triggerErrorShake(colorCardEl);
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
      hangingAbort?.abort();
      candAbort?.abort();
      evalAbort?.abort();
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
    hangingAbort?.abort();
    const ac = new AbortController();
    hangingAbort = ac;
    setLoadingHanging(true);
    try {
      const res = await apiRequest<{
        fen: string;
        inspection: BloodInspectFenData;
        undefendedSquares: string[];
      }>('/api/calculation/hanging-position?minRating=900&maxRating=1750', { signal: ac.signal });
      if (disposed || ac.signal.aborted) return;
      const undef =
        res.undefendedSquares?.length > 0
          ? res.undefendedSquares
          : res.inspection.hangingPieces.filter((h) => h.status === 'undefended').map((h) => h.square);
      setScanFen(res.fen);
      setBloodInspection(res.inspection);
      setTargetHangingSquares(undef);
      setFoundSquares([]);
      setScanDone(false);
    } catch (err) {
      if (isAbortError(err) || disposed) return;
      const fallback = 'r1bqk2r/pppp1ppp/2n5/4n3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5';
      const localFound = findHangingPieces(fallback).map((h) => h.square);
      setScanFen(fallback);
      setBloodInspection(null);
      setTargetHangingSquares(localFound);
      setFoundSquares([]);
      setScanDone(false);
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingHanging(false);
    }
  };

  const loadCandidatePosition = async () => {
    candAbort?.abort();
    evalAbort?.abort();
    const ac = new AbortController();
    candAbort = ac;
    setCandLoading(false);
    setLoadingCandPos(true);
    try {
      const res = await apiRequest<{ puzzle?: PuzzleRecord | null; puzzles?: PuzzleRecord[] }>(
        '/api/puzzles/next?mode=theme&theme=middlegame&minRating=1200&maxRating=1850&limit=1',
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted) return;
      const picked = res.puzzles?.[0] ?? res.puzzle;
      if (picked) {
        const c = new Chess(picked.fen);
        const first = picked.movesUci[0];
        if (first && first.length >= 4) {
          c.move({ from: first.slice(0, 2), to: first.slice(2, 4), promotion: first[4] });
        }
        setCandFen(c.fen());
      }
    } catch (err) {
      if (isAbortError(err)) return;
      // keep default
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingCandPos(false);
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
      triggerSpringPop(coordCardEl);
      setCoordTarget(randomSquare());
    } else {
      playChessSound('wrong', soundOn());
      triggerErrorShake(coordBoardEl);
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
          queueMicrotask(() => triggerSpringPop(hangingDoneEl));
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
      triggerErrorShake(hangingBoardEl);
      showToast(
        tr(
          `${sq} is defended or empty. Look for attacked pieces with zero defenders.`,
          `${sq} está defendida o vacía. Busca piezas atacadas sin defensores.`
        ),
        'info'
      );
    }
  };

  const revealCandidates = async (): Promise<boolean> => {
    evalAbort?.abort();
    const ac = new AbortController();
    evalAbort = ac;
    setCandLoading(true);
    try {
      const ev = await apiRequest<EngineEvaluation>('/api/engines/evaluate', {
        method: 'POST',
        signal: ac.signal,
        body: JSON.stringify({
          fen: candFen(),
          depth: 16,
          multiPv: 3,
        }),
      });
      if (disposed || ac.signal.aborted) return false;
      setCandEval(ev);
      queueMicrotask(() => triggerSpringPop(candEvalWrapEl));
      await api.post('/api/calculation/log', {
        drillType: 'candidates',
        score: 1,
        total: 1,
        durationSec: 60,
      });
      return true;
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(tr('Engine evaluation failed.', 'Error al evaluar con el motor.'), 'err');
      }
      return false;
    } finally {
      if (!disposed && !ac.signal.aborted) setCandLoading(false);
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

  const startCoordRound = () => {
    setCoordScore(0);
    setCoordTotal(0);
    setCoordSeconds(30);
    setCoordTarget(randomSquare());
    setCoordActive(true);
  };

  return (
    <div class="space-y-3">
      {/* Sleek borderless underline sub-tabs */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={tr('Board vision and calculation drills', 'Ejercicios de visualización y cálculo')}
          class="dc-subtabs"
        >
          <For each={VISION_MODES}>
            {(mode) => {
              const active = () => tab() === mode.id;
              return (
                <button
                  type="button"
                  role="tab"
                  class="dc-subtab"
                  aria-selected={active() ? 'true' : 'false'}
                  onClick={() => setTab(mode.id)}
                >
                  {lang() === 'es' ? mode.labelEs : mode.labelEn}
                </button>
              );
            }}
          </For>
        </div>
      </div>

      <Show when={tab() === 'coordinates'}>
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <div ref={coordBoardEl} class="relative w-full" style={{ 'max-width': '540px' }}>
              <ChessboardSolid
                fen="8/8/8/8/8/8/8/8 w - - 0 1"
                orientation={coordOrient()}
                interactive={false}
                coordinates={!hideCoords()}
                onSquareClick={handleCoordClick}
                maxWidth={540}
              />
              <Show when={!coordActive()}>
                <div class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
                  <div
                    class="pointer-events-auto flex flex-col items-center gap-2 rounded-[13px] px-5 py-4 text-center"
                    style={{
                      background: 'color-mix(in oklab, var(--md-sys-color-background) 88%, transparent)',
                      'backdrop-filter': 'blur(10px)',
                      'box-shadow':
                        '0 0 0 1px var(--border-strong) inset, 0 14px 32px -12px rgba(0, 0, 0, 0.45)',
                    }}
                  >
                    <span class="text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {coordTotal() > 0
                        ? tr(
                            `Round complete · ${coordScore()}/${coordTotal()} hits`,
                            `Ronda terminada · ${coordScore()}/${coordTotal()} aciertos`
                          )
                        : tr('30-Second Coordinate Sprint', 'Sprint de coordenadas (30s)')}
                    </span>
                    <span class="text-[12px] text-[var(--text-secondary)]">
                      {tr(
                        'Click each called square as fast as you can.',
                        'Haz clic en cada casilla indicada lo más rápido posible.'
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={startCoordRound}
                      class="style-7 slim rounded primary-container on-primary-container-text mt-1 anim-ripple"
                    >
                      <Play class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {coordTotal() > 0
                          ? tr('Play again (30s)', 'Jugar otra vez (30s)')
                          : tr('Start 30s round', 'Iniciar ronda 30s')}
                      </span>
                    </button>
                  </div>
                </div>
              </Show>
            </div>
          </div>
          <section
            class="content-box surface-container-low lg:col-span-6"
            style={{ padding: '18px', gap: '16px' }}
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                {tr('Find the square', 'Encuentra la casilla')}
              </span>
              <span
                class="text-[20px] font-semibold text-[var(--accent)] tabular-nums"
                style={{ 'font-family': 'var(--app-mono-font)' }}
              >
                <DuRollingNumber value={coordSeconds()} suffix="s" />
              </span>
            </div>

            <div
              ref={coordCardEl}
              class="dc-row-card flex flex-col items-center justify-center gap-1.5"
              style={{ padding: '24px 16px' }}
            >
              <div class="display-large text-[var(--text-primary)] leading-none">
                <DuSlotText text={coordTarget()} />
              </div>
              <div class="text-[12.5px] text-[var(--text-secondary)] tabular-nums">
                {tr('Hits:', 'Aciertos:')}{' '}
                <strong class="text-[var(--text-primary)]">
                  <DuRollingNumber value={coordScore()} />
                </strong>{' '}
                / <DuRollingNumber value={coordTotal()} />
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3">
              <DuSwitch
                checked={hideCoords()}
                onChange={setHideCoords}
                label={tr('Hide board coordinates', 'Ocultar coordenadas')}
              />

              <DuPrettyChoice
                compact
                ariaLabel={tr('Board orientation', 'Orientación del tablero')}
                value={coordOrient()}
                onChange={setCoordOrient}
                options={orientOptions()}
              />
            </div>

            <Show when={coordActive()}>
              <button
                type="button"
                onClick={startCoordRound}
                class="dc-tool-btn dc-tool-btn--tonal full-width justify-center"
                style={{ 'block-size': '34px' }}
              >
                <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Restart 30s round', 'Reiniciar ronda 30s')}</span>
              </button>
            </Show>
          </section>
        </div>
      </Show>

      <Show when={tab() === 'colors'}>
        <section
          class="content-box surface-container-low mx-auto max-w-md text-center"
          style={{ padding: '20px', gap: '16px' }}
        >
          <div class="flex items-center justify-between">
            <span class="text-[14px] font-semibold text-[var(--text-primary)]">
              {tr('Square color', 'Color de casilla')}
            </span>
            <DuBadge tone="primary" size="sm" mono>
              <DuRollingNumber value={colorScore()} /> / <DuRollingNumber value={colorTotal()} />
            </DuBadge>
          </div>

          <div
            ref={colorCardEl}
            class="dc-row-card flex items-center justify-center"
            style={{ padding: '28px 16px' }}
          >
            <div class="display-large text-[var(--text-primary)] leading-none">
              <DuSlotText text={colorTarget()} />
            </div>
          </div>

          <div class="grid w-full grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleColorGuess(true)}
              class="flex h-11 items-center justify-center gap-2 rounded-[10px] text-[13.5px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-95 active:scale-[0.97]"
              style={{
                background: '#ece8df',
                color: '#181a1e',
                border: '1px solid rgba(0, 0, 0, 0.14)',
              }}
            >
              <span>{tr('Light', 'Clara')}</span>
              <kbd class="rounded bg-black/10 px-1.5 py-0.5 text-[11px] font-mono">L</kbd>
            </button>
            <button
              type="button"
              onClick={() => handleColorGuess(false)}
              class="flex h-11 items-center justify-center gap-2 rounded-[10px] text-[13.5px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-115 active:scale-[0.97]"
              style={{
                background: '#262930',
                color: '#f4f1ea',
                border: '1px solid rgba(255, 255, 255, 0.14)',
              }}
            >
              <span>{tr('Dark', 'Oscura')}</span>
              <kbd class="rounded bg-white/10 px-1.5 py-0.5 text-[11px] font-mono">D</kbd>
            </button>
          </div>

          <div class="min-h-[20px] text-[12px] text-[var(--text-secondary)]" aria-live="polite">
            <DuSlotText
              text={
                colorFeedback() ||
                tr('Use L / D or arrow keys for instant drills.', 'Usa L / D o flechas para entrenar rápido.')
              }
            />
          </div>
        </section>
      </Show>

      <Show when={tab() === 'hanging'}>
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <div ref={hangingBoardEl} class="w-full" style={{ 'max-width': '540px' }}>
              <DuSkeletonReveal loading={loadingHanging()} variant="board">
                <ChessboardSolid
                  fen={scanFen()}
                  interactive={false}
                  highlightedSquares={hangingHighlights()}
                  onSquareClick={handleHangingClick}
                  maxWidth={540}
                />
              </DuSkeletonReveal>
            </div>
          </div>
          <section
            class="content-box surface-container-low lg:col-span-6"
            style={{ padding: '16px', gap: '14px' }}
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                <ShieldAlert class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span>{tr('Undefended Pieces', 'Piezas sin defensa')}</span>
              </div>
              <DuBadge tone={scanDone() ? 'success' : 'primary'} size="sm" mono>
                <DuRollingNumber value={foundSquares().length} /> / {targetHangingSquares().length}
              </DuBadge>
            </div>

            <p class="text-[12.5px] text-[var(--text-secondary)] m-0 leading-relaxed">
              {tr(
                'Click every attacked piece (White or Black) with zero defenders.',
                'Haz clic sobre cada pieza atacada (blanca o negra) con cero defensores.'
              )}
            </p>

            <DuSkeletonReveal loading={loadingHanging()} variant="lines" rows={2}>
              <Show when={bloodInspection()}>
                {(ins) => (
                  <div class="flex flex-wrap items-center gap-2">
                    <DuBadge tone="neutral" size="sm">
                      {tr('Phase:', 'Fase:')} {formatGamePhase(ins().phase)}
                    </DuBadge>
                    <DuBadge tone="neutral" size="sm" mono>
                      {tr('Material:', 'Material:')} {ins().material.white} vs {ins().material.black}
                    </DuBadge>
                  </div>
                )}
              </Show>
            </DuSkeletonReveal>

            <div aria-live="polite">
              <Show when={scanDone()}>
                <div
                  ref={hangingDoneEl}
                  class="flex items-center gap-2 rounded-[10px] px-3 py-2.5 text-[12.5px] text-[var(--text-primary)]"
                  style={{ background: 'color-mix(in oklab, var(--state-good) 12%, var(--bg-elevated))' }}
                >
                  <CheckCircle2
                    class="h-4 w-4 shrink-0"
                    style={{ color: 'var(--state-good)' }}
                    aria-hidden="true"
                  />
                  <span>
                    {tr('Scan complete', 'Escaneo completo')} ({targetHangingSquares().join(', ')}).
                  </span>
                </div>
              </Show>
            </div>

            <div class="flex">
              <DuAsyncButton
                compact
                label={tr('Next Position', 'Nueva posición')}
                loadingLabel={tr('Loading…', 'Cargando…')}
                successLabel={tr('Loaded', 'Lista')}
                icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={loadHangingPosition}
                class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
              />
            </div>
          </section>
        </div>
      </Show>

      <Show when={tab() === 'candidates'}>
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <div class="w-full" style={{ 'max-width': '540px' }}>
              <DuSkeletonReveal loading={loadingCandPos()} variant="board">
                <ChessboardSolid
                  fen={candFen()}
                  orientation={candFen().split(' ')[1] === 'b' ? 'black' : 'white'}
                  interactive={false}
                  arrows={candArrows()}
                  maxWidth={540}
                />
              </DuSkeletonReveal>
            </div>
          </div>
          <section
            class="content-box surface-container-low lg:col-span-6"
            style={{ padding: '16px', gap: '14px' }}
          >
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
                {tr('Candidate Moves', 'Jugadas candidatas')}
              </h3>
              <DuBadge tone="primary" size="sm">
                <DuSlotText
                  text={
                    candFen().split(' ')[1] === 'b'
                      ? tr('Black to move', 'Juegan Negras')
                      : tr('White to move', 'Juegan Blancas')
                  }
                />
              </DuBadge>
            </div>

            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="cand-moves">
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

            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="cand-plan">
                {tr('Calculated line & assessment', 'Línea calculada y valoración')}
              </label>
              <textarea
                id="cand-plan"
                rows={3}
                value={candPlan()}
                onInput={(e) => setCandPlan(e.currentTarget.value)}
                placeholder={tr('If I play…, opponent replies…', 'Si juego…, el rival responde…')}
                class="style-2 full-width resize-y"
              />
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <DuAsyncButton
                compact
                label={tr('Compare with Stockfish 19', 'Comparar con Stockfish 19')}
                loadingLabel={tr('Evaluating…', 'Evaluando…')}
                successLabel={tr('Evaluated', 'Evaluado')}
                icon={() => <Cpu class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={revealCandidates}
                class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
              />
              <DuAsyncButton
                compact
                label={tr('Another position', 'Otra posición')}
                loadingLabel={tr('Loading…', 'Cargando…')}
                successLabel={tr('Ready', 'Lista')}
                icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={loadCandidatePosition}
                class="style-7 slim rounded surface-container anim-ripple"
              />
            </div>

            <Show when={candLoading()}>
              <DuMatrixThinking label={tr('Calculating top 3 lines…', 'Calculando top 3…')} />
            </Show>

            <Show when={candEval()}>
              {(ev) => (
                <div ref={candEvalWrapEl} aria-live="polite">
                  <DuPrettyDetails
                    open
                    icon={() => <Cpu class="h-3.5 w-3.5" style={{ color: 'var(--engine-sf)' }} />}
                    summary={tr('Stockfish 19 Top 3', 'Top 3 Stockfish 19')}
                    badge={`${tr('Depth', 'Prof.')} ${ev().depth}`}
                  >
                    <div class="space-y-2 pt-1.5">
                      <For each={ev().lines}>
                        {(line) => (
                          <div class="flex items-baseline gap-2.5">
                            <DuBadge tone="sf" size="xs" mono class="shrink-0">
                              {formatEvalScore(line.scoreCp, line.scoreMate)}
                            </DuBadge>
                            <span
                              class="text-[12.5px] text-[var(--text-primary)]"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {line.pvSan
                                .slice(0, 6)
                                .map((s) => formatSan(s, notation()))
                                .join(' ')}
                            </span>
                          </div>
                        )}
                      </For>
                    </div>
                  </DuPrettyDetails>
                </div>
              )}
            </Show>
          </section>
        </div>
      </Show>
    </div>
  );
}

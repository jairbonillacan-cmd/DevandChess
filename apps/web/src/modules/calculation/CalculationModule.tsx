import {
  type BloodInspectFenData,
  type EngineEvaluation,
  findHangingPieces,
  formatEvalScore,
  formatSan,
  type PuzzleRecord,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { CheckCircle2, Cpu, Eye, Play, RefreshCw, ShieldAlert } from 'lucide-solid';
import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuMatrixThinking,
  DuPrettyTabs,
  DuRollingNumber,
  DuSlotText,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, profile, showToast } from '../../store/appStore';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];

function randomSquare(): string {
  return FILES[Math.floor(Math.random() * 8)] + RANKS[Math.floor(Math.random() * 8)];
}

function isLightSquare(sq: string): boolean {
  const f = FILES.indexOf(sq[0]);
  const r = RANKS.indexOf(sq[1]);
  return (f + r) % 2 === 1;
}

export function CalculationModule() {
  const notation = () => profile()?.notation ?? 'es';
  const soundOn = () => boardPrefs().soundEnabled;

  const [tab, setTab] = createSignal<'coordinates' | 'colors' | 'hanging' | 'candidates'>('coordinates');

  // 1. Coordenadas 30s
  const [coordActive, setCoordActive] = createSignal(false);
  const [coordSeconds, setCoordSeconds] = createSignal(30);
  const [coordTarget, setCoordTarget] = createSignal('e4');
  const [coordScore, setCoordScore] = createSignal(0);
  const [coordTotal, setCoordTotal] = createSignal(0);
  const [hideCoords, setHideCoords] = createSignal(true);
  const [coordOrient, setCoordOrient] = createSignal<'white' | 'black'>('white');

  // 2. Color de casilla mental
  const [colorTarget, setColorTarget] = createSignal('d5');
  const [colorScore, setColorScore] = createSignal(0);
  const [colorTotal, setColorTotal] = createSignal(0);
  const [colorFeedback, setColorFeedback] = createSignal('');

  // 3. Escáner de piezas indefensas (impulsado por Blood inspect-fen)
  const [scanFen, setScanFen] = createSignal(
    'r1bqk2r/pppp1ppp/2n5/4n3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5'
  );
  const [targetHangingSquares, setTargetHangingSquares] = createSignal<string[]>([]);
  const [bloodInspection, setBloodInspection] = createSignal<BloodInspectFenData | null>(null);
  const [foundSquares, setFoundSquares] = createSignal<string[]>([]);
  const [scanDone, setScanDone] = createSignal(false);

  // 4. Jugadas candidatas (Kotov)
  const [candFen, setCandFen] = createSignal(
    'r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 2 8'
  );
  const [candInput, setCandInput] = createSignal('');
  const [candPlan, setCandPlan] = createSignal('');
  const [candEval, setCandEval] = createSignal<EngineEvaluation | null>(null);
  const [candLoading, setCandLoading] = createSignal(false);

  // Reloj 30s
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
      // keep default position
    }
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

  const handleColorGuess = (guessLight: boolean) => {
    const target = colorTarget();
    const actualLight = isLightSquare(target);
    const ok = guessLight === actualLight;
    const nextTotal = colorTotal() + 1;
    const nextScore = colorScore() + (ok ? 1 : 0);
    setColorTotal(nextTotal);
    setColorScore(nextScore);

    if (ok) {
      setColorFeedback(`Correcto: ${target} es casilla ${actualLight ? 'clara' : 'oscura'}.`);
      playChessSound('correct', soundOn());
    } else {
      setColorFeedback(`Fallaste: ${target} es casilla ${actualLight ? 'clara' : 'oscura'}.`);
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
          showToast('Todas las piezas indefensas detectadas.', 'ok');
        }
      }
    } else {
      playChessSound('wrong', soundOn());
      showToast(`${sq} está defendida o vacía. Busca piezas atacadas sin defensores.`, 'info');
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
      setCandEval(ev);
      await api.post('/api/calculation/log', {
        drillType: 'candidates',
        score: 1,
        total: 1,
        durationSec: 60,
      });
    } finally {
      setCandLoading(false);
    }
  };

  return (
    <div class="space-y-5">
      <DuPrettyTabs
        size="sm"
        ariaLabel="Ejercicios de visualización y cálculo"
        value={tab()}
        onChange={setTab}
        options={[
          { id: 'coordinates', label: 'Coordenadas 30s' },
          { id: 'colors', label: 'Color de casilla (A ciegas)' },
          { id: 'hanging', label: 'Escáner Blood' },
          { id: 'candidates', label: 'Candidatas (Kotov)' },
        ]}
      />

      {/* 1. COORDENADAS 30s */}
      <Show when={tab() === 'coordinates'}>
        <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <ChessboardSolid
              fen="8/8/8/8/8/8/8/8 w - - 0 1"
              orientation={coordOrient()}
              interactive={false}
              coordinates={!hideCoords()}
              onSquareClick={handleCoordClick}
              maxWidth={500}
            />
          </div>
          <div class="content-box surface-container-low border-radius-24 padding-24 gap-20 lg:col-span-6">
            <div class="simple-container justify-between align-center">
              <span class="title-medium on-surface-text">Encuentra la casilla</span>
              <span class="headline-small primary-text tabular-nums">
                <DuRollingNumber value={coordSeconds()} />s
              </span>
            </div>

            <div class="content-box background border-radius-24 padding-24 align-center justify-center gap-8">
              <div class="display-large on-surface-text">
                <DuSlotText text={coordTarget()} />
              </div>
              <div class="body-medium on-surface-variant-text tabular-nums">
                Aciertos:{' '}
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
                label="Ocultar coordenadas del borde"
              />
              <select
                value={coordOrient()}
                aria-label="Orientación del tablero"
                onChange={(e) => setCoordOrient(e.currentTarget.value as 'white' | 'black')}
                class="du-custom-select"
                style={{ 'min-inline-size': '145px' }}
              >
                <option value="white">Vista Blancas</option>
                <option value="black">Vista Negras</option>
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
              class="style-7 rounded primary-container on-primary-container-text variant-bright animation-spring-pop anim-ripple"
            >
              <Play class="h-4 w-4" />
              <span>{coordActive() ? 'Reiniciar ronda 30s' : 'Iniciar ronda de 30 segundos'}</span>
            </button>
          </div>
        </div>
      </Show>

      {/* 2. COLOR DE CASILLA */}
      <Show when={tab() === 'colors'}>
        <div class="mx-auto max-w-lg content-box surface-container-low border-radius-28 padding-24 align-center text-center gap-16">
          <Eye class="h-7 w-7 primary-text" />
          <h3 class="headline-small on-surface-text" style={{ margin: 0 }}>
            ¿De qué color es esta casilla?
          </h3>
          <p class="body-medium on-surface-variant-text" style={{ margin: 0 }}>
            Visualizar el color de cualquier casilla sin ver el tablero acelera el cálculo de diagonales de
            alfil y finales de peones.
          </p>
          <div class="content-box background border-radius-24 padding-24 full-width align-center justify-center">
            <div class="display-large on-surface-text">
              <DuSlotText text={colorTarget()} />
            </div>
          </div>
          <div class="grid w-full grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleColorGuess(true)}
              class="style-3"
              style={{ background: '#ede9e0', color: '#181a1e' }}
            >
              Casilla clara
            </button>
            <button
              type="button"
              onClick={() => handleColorGuess(false)}
              class="style-3"
              style={{ background: '#23262c', color: '#f4f1ea' }}
            >
              Casilla oscura
            </button>
          </div>
          <div class="body-small on-surface-variant-text tabular-nums">
            Marcador:{' '}
            <strong class="on-surface-text">
              <DuRollingNumber value={colorScore()} />
            </strong>{' '}
            / {colorTotal()}
            {colorFeedback() ? ` · ${colorFeedback()}` : ''}
          </div>
        </div>
      </Show>

      {/* 3. ESCÁNER DE PIEZAS INDEFENSAS (BLOOD inspect-fen) */}
      <Show when={tab() === 'hanging'}>
        <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <ChessboardSolid
              fen={scanFen()}
              interactive={false}
              highlightedSquares={foundSquares().map((sq) => ({ square: sq, brush: 'green' as const }))}
              onSquareClick={handleHangingClick}
              maxWidth={510}
            />
          </div>
          <div class="content-box surface-container-low border-radius-24 padding-20 gap-16 lg:col-span-6">
            <div class="simple-container align-center gap-8 title-medium on-surface-text">
              <ShieldAlert class="h-4 w-4 primary-text" />
              <span>Escáner de piezas atacadas sin defensa</span>
            </div>
            <p class="body-medium on-surface-variant-text" style={{ margin: 0 }}>
              Haz clic sobre cada pieza (blanca o negra) atacada con <strong>cero defensores</strong>.
              Posición auditada en tiempo real por el comando <code>inspect-fen</code> del núcleo Blood.
            </p>
            <div class="title-small on-surface-text tabular-nums">
              Encontradas:{' '}
              <span class="primary-text">
                <DuRollingNumber value={foundSquares().length} />
              </span>{' '}
              de {targetHangingSquares().length}
            </div>

            <Show when={bloodInspection()}>
              {(ins) => (
                <div class="content-box background border-radius-16 padding-12 body-small on-surface-variant-text tabular-nums">
                  Fase: <strong class="on-surface-text">{ins().phase}</strong> · Material:{' '}
                  <strong class="on-surface-text">
                    {ins().material.white} vs {ins().material.black}
                  </strong>{' '}
                  · Casillas controladas: {ins().attackedSquares.whiteCount} B /{' '}
                  {ins().attackedSquares.blackCount} N
                </div>
              )}
            </Show>

            <Show when={scanDone()}>
              <div class="du-banner animation-spring-pop">
                <CheckCircle2 class="h-4 w-4 shrink-0" style={{ color: 'var(--md-sys-color-success)' }} />
                <span class="body-small on-surface-text">
                  Escaneo completo ({targetHangingSquares().join(', ')}).
                </span>
              </div>
            </Show>

            <button
              type="button"
              onClick={() => void loadHangingPosition()}
              class="style-7 rounded primary-container on-primary-container-text variant-bright anim-ripple"
            >
              <RefreshCw class="h-3.5 w-3.5" />
              <span>Nueva posición real</span>
            </button>
          </div>
        </div>
      </Show>

      {/* 4. JUGADAS CANDIDATAS (KOTOV) */}
      <Show when={tab() === 'candidates'}>
        <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <ChessboardSolid
              fen={candFen()}
              orientation={candFen().split(' ')[1] === 'b' ? 'black' : 'white'}
              interactive={false}
              arrows={
                candEval()?.lines[0]?.pvUci[0]
                  ? [
                      {
                        from: candEval()!.lines[0].pvUci[0].slice(0, 2),
                        to: candEval()!.lines[0].pvUci[0].slice(2, 4),
                        brush: 'green',
                      },
                    ]
                  : []
              }
              maxWidth={510}
            />
          </div>
          <div class="content-box surface-container-low border-radius-24 padding-20 gap-16 lg:col-span-6">
            <div>
              <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
                Protocolo de jugadas candidatas (Kotov)
              </h3>
              <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                Juegan las <strong>{candFen().split(' ')[1] === 'b' ? 'Negras' : 'Blancas'}</strong>. Sin
                mover las piezas, lista tus 2 o 3 jugadas candidatas y el plan antes de comparar con Stockfish
                19.
              </p>
            </div>

            <div class="du-field-group">
              <label class="du-field-label" for="cand-moves">
                Tus jugadas candidatas
              </label>
              <input
                id="cand-moves"
                type="text"
                value={candInput()}
                onInput={(e) => setCandInput(e.currentTarget.value)}
                placeholder="Ej. 1) Cd5  2) Axf6  3) Te1"
                class="style-2 full-width"
              />
            </div>

            <div class="du-field-group">
              <label class="du-field-label" for="cand-plan">
                Línea principal calculada y valoración
              </label>
              <textarea
                id="cand-plan"
                rows={3}
                value={candPlan()}
                onInput={(e) => setCandPlan(e.currentTarget.value)}
                placeholder="Si juego ..., el rival responde ..., y entonces tengo ..."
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
                <Cpu class="h-3.5 w-3.5" />
                <span>{candLoading() ? 'Evaluando con Stockfish 19...' : 'Comparar con Stockfish 19'}</span>
              </button>
              <button
                type="button"
                onClick={() => void loadCandidatePosition()}
                class="style-7 slim rounded surface-container anim-ripple"
              >
                Otra posición
              </button>
            </div>

            <Show when={candLoading()}>
              <DuMatrixThinking label="Calculando top 3 con Stockfish 19..." />
            </Show>

            <Show when={candEval()}>
              {(ev) => (
                <div class="content-box background border-radius-16 padding-16 gap-8 animation-spring-pop">
                  <div class="label-large" style={{ color: 'var(--engine-sf)' }}>
                    Top 3 objetivas de Stockfish 19 (Prof. {ev().depth}):
                  </div>
                  <For each={ev().lines}>
                    {(line) => (
                      <div class="flex items-baseline gap-2.5">
                        <span
                          class="w-12 text-right label-medium primary-text tabular-nums"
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

import {
  analyzePositionInsights,
  type EcoOpening,
  fenToEpd,
  formatSan,
  type NotationStyle,
  type OpeningExplorerResult,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { Compass, Copy, Lightbulb, Microscope, RotateCcw, Search, Trophy, Undo2, X } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import { WdlBar } from '../../components/board/WdlBar';
import {
  DuBadge,
  DuIconSwapButton,
  DuPrettyChoice,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  DuTag,
} from '../../components/devand/DevandPrimitives';
import {
  api,
  fetchExplorerCached,
  getCachedEco,
  getCachedExplorer,
  isAbortError,
  lookupEcoCached,
} from '../../lib/api';
import { lang, localeTag, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, prefetchDestination, profile, showToast } from '../../store/appStore';

interface ExplorerCompat extends OpeningExplorerResult {
  offline?: boolean;
  opening?: { eco: string; name: string };
}

interface MoveStep {
  fen: string;
  san: string;
  from: string;
  to: string;
  ply: number;
}

type EcoVolume = '' | 'A' | 'B' | 'C' | 'D' | 'E';

const ECO_VOLUMES: ReadonlyArray<{
  id: EcoVolume;
  labelEn: string;
  labelEs: string;
  hintEn: string;
  hintEs: string;
}> = [
  {
    id: '',
    labelEn: 'All',
    labelEs: 'Todas',
    hintEn: 'All 3,865 ECO openings',
    hintEs: 'Las 3,865 aperturas ECO',
  },
  {
    id: 'A',
    labelEn: 'A',
    labelEs: 'A',
    hintEn: 'Flank & Irregular (c4, Nf3, f4)',
    hintEs: 'Flanco e irregulares (c4, Cf3, f4)',
  },
  {
    id: 'B',
    labelEn: 'B',
    labelEs: 'B',
    hintEn: 'Semi-Open (Sicilian, Caro-Kann, Pirc)',
    hintEs: 'Semiabiertas (Siciliana, Caro-Kann, Pirc)',
  },
  {
    id: 'C',
    labelEn: 'C',
    labelEs: 'C',
    hintEn: 'Open & French (1.e4 e5, 1.e4 e6)',
    hintEs: 'Abiertas y Francesa (1.e4 e5, 1.e4 e6)',
  },
  {
    id: 'D',
    labelEn: 'D',
    labelEs: 'D',
    hintEn: 'Closed & Semi-Closed (1.d4 d5, Grünfeld)',
    hintEs: 'Cerradas (1.d4 d5, Grünfeld)',
  },
  {
    id: 'E',
    labelEn: 'E',
    labelEs: 'E',
    hintEn: 'Indian Defenses (Nimzo, King’s Indian, Catalan)',
    hintEs: 'Defensas Indias (Nimzo, India de Rey, Catalana)',
  },
];

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ECO_SEARCH_DEBOUNCE_MS = 140;

function formatPgnPreview(pgn: string, style: NotationStyle): string {
  if (!pgn || style === 'en') return pgn;
  return pgn
    .split(/\s+/)
    .map((tok) => (/^\d+\.+$/.test(tok) ? tok : formatSan(tok, style)))
    .join(' ');
}

function buildPgnFromSteps(steps: readonly MoveStep[]): string {
  const out: string[] = [];
  for (const s of steps) {
    if (s.ply % 2 === 1) {
      out.push(`${Math.ceil(s.ply / 2)}. ${s.san}`);
    } else {
      out.push(s.san);
    }
  }
  return out.join(' ');
}

function parsePgnToSteps(pgn: string): MoveStep[] {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
  } catch {
    return [];
  }
  const verbose = chess.history({ verbose: true });
  const replay = new Chess();
  const steps: MoveStep[] = [];
  for (let i = 0; i < verbose.length; i++) {
    const m = replay.move(verbose[i].san);
    if (!m) break;
    steps.push({
      fen: replay.fen(),
      san: m.san,
      from: m.from,
      to: m.to,
      ply: i + 1,
    });
  }
  return steps;
}

function getEcoStrategicGuidance(
  eco: string | undefined,
  currentLang: 'en' | 'es'
): { summary: string; tags: string[] } {
  const code = (eco ?? '').trim().toUpperCase();
  const letter = code[0] ?? '';
  const num = Number.parseInt(code.slice(1), 10);

  if (!code || !Number.isFinite(num)) {
    return currentLang === 'es'
      ? {
          summary:
            'Explora cualquier jugada sobre el tablero o elige una apertura ECO abajo para ver estadísticas de maestros, planes típicos y estructura de peones en vivo.',
          tags: ['Control central', 'Desarrollo rápido', 'Seguridad del rey'],
        }
      : {
          summary:
            'Play moves on the board or pick any ECO opening below to inspect master statistics, typical plans, and live pawn-structure motifs.',
          tags: ['Central control', 'Rapid development', 'King safety'],
        };
  }

  if (letter === 'B' && num >= 20) {
    return currentLang === 'es'
      ? {
          summary:
            'Defensa Siciliana: asimetría desde la jugada 1. Las blancas buscan iniciativa rápida y ataque al rey aprovechando su ventaja de desarrollo; las negras contraatacan por la columna semiabierta c y buscan un final favorable.',
          tags: ['Columna semiabierta c', 'Lucha asimétrica', 'Ruptura ...d5 / e5'],
        }
      : {
          summary:
            'Sicilian Defense: immediate structural asymmetry. White plays for rapid development and kingside initiative, while Black counters along the half-open c-file and aims for superior endgame structure.',
          tags: ['Half-open c-file', 'Asymmetric counterplay', '…d5 / e5 breaks'],
        };
  }

  if (letter === 'B' && num >= 10 && num <= 19) {
    return currentLang === 'es'
      ? {
          summary:
            'Defensa Caro-Kann: estructura sólida que prepara ...d5 manteniendo libre la diagonal del alfil de c8. Las blancas buscan ventaja de espacio y presión sobre el centro; las negras apuntan a las rupturas ...c5 o ...e5 y finales sanos.',
          tags: ['Alfil activo de c8', 'Ruptura ...c5', 'Estructura sana'],
        }
      : {
          summary:
            'Caro-Kann Defense: resilient pawn structure supporting …d5 while keeping the light-squared c8-bishop active. White presses for central space while Black targets …c5 or …e5 breaks and favorable endgames.',
          tags: ['Active c8 bishop', '…c5 counter-break', 'Sound endgame structure'],
        };
  }

  if (letter === 'C' && num <= 19) {
    return currentLang === 'es'
      ? {
          summary:
            'Defensa Francesa: cadenas de peones cerradas o semicerradas. Las blancas ganan espacio en el flanco de rey; las negras golpean la base de la cadena blanca con ...c5 y ...f6 mientras buscan activar su alfil de casillas claras.',
          tags: ['Cadenas de peones', 'Golpe a la base ...c5', 'Espacio en flanco de rey'],
        }
      : {
          summary:
            'French Defense: classic pawn-chain battle. White claims kingside space and central clamp, while Black undermines the base of the white chain with …c5 and …f6 and seeks activity for the c8-bishop.',
          tags: ['Pawn chains', '…c5 chain break', 'Kingside space'],
        };
  }

  if (letter === 'C' && num >= 50 && num <= 59) {
    return currentLang === 'es'
      ? {
          summary:
            'Apertura Italiana: desarrollo armónico con presión inmediata sobre f7 y planes clásicos de c3–d4 o maniobras lentas (Cbd2–Cf1–Cg3). Las negras luchan por liberar el centro con ...d5 o contrajuego activo de piezas.',
          tags: ['Presión en f7', 'Centro c3–d4', 'Maniobra Cbd2–Cf1–Cg3'],
        }
      : {
          summary:
            'Italian Game: harmonious development pressuring f7 with classic c3–d4 central breaks or slow maneuvering (Nbd2–Nf1–Ng3). Black aims to equalize with …d5 or active piece counterplay.',
          tags: ['f7 pressure', 'c3–d4 center', 'Nbd2–Nf1–Ng3 plan'],
        };
  }

  if (letter === 'C' && num >= 60) {
    return currentLang === 'es'
      ? {
          summary:
            'Apertura Española (Ruy López): lucha estratégica profunda por el centro y la iniciativa a largo plazo. Las blancas presionan sobre e5 y preparan c3–d4; las negras defienden su centro con flexibilidad y buscan actividad en el flanco de dama.',
          tags: ['Presión sobre e5', 'Iniciativa posicional', 'Planes con c3–d4'],
        }
      : {
          summary:
            'Ruy Lopez (Spanish): deep strategic battle for lasting central pressure. White probes the e5 defender and prepares c3–d4, while Black balances solid central defense with queenside counterplay.',
          tags: ['Pressure on e5', 'Long-term initiative', 'c3–d4 central build'],
        };
  }

  if (letter === 'C') {
    return currentLang === 'es'
      ? {
          summary:
            'Apertura Abierta (1.e4 e5): diagonales y columnas abiertas donde cada tiempo importa. Prioriza desarrollo rápido, seguridad del rey y control de las casillas centrales d4/d5.',
          tags: ['Juego abierto', 'Iniciativa y tiempos', 'Seguridad del rey'],
        }
      : {
          summary:
            'Open Game (1.e4 e5): open lines and rapid tactics where every tempo counts. Prioritize swift development, king safety, and control over the central d4/d5 squares.',
          tags: ['Open lines', 'Tempo & initiative', 'King safety'],
        };
  }

  if (letter === 'D' && num >= 70) {
    return currentLang === 'es'
      ? {
          summary:
            'Defensa Grünfeld: estilo hipermoderno donde las negras ceden el centro de peones blanco para bombardearlo con ...c5, el alfil de g7 y presión coordinada sobre d4.',
          tags: ['Centro hipermoderno', 'Alfil en g7', 'Presión sobre d4'],
        }
      : {
          summary:
            'Grünfeld Defense: hypermodern clash where Black invites White to build a broad pawn center and immediately attacks d4 with …c5 and the fianchettoed g7-bishop.',
          tags: ['Hypermodern center', 'g7 fianchetto', 'd4 target'],
        };
  }

  if (letter === 'D' && num >= 10 && num <= 19) {
    return currentLang === 'es'
      ? {
          summary:
            'Defensa Eslava: sostiene d5 con ...c6 sin encerrar al alfil de c8. Combina solidez central con rupturas oportunas ...c5 o ...e5 y juego limpio de piezas menores.',
          tags: ['Sostén c6–d5', 'Alfil de c8 libre', 'Rupturas ...c5 / ...e5'],
        }
      : {
          summary:
            'Slav Defense: reinforces d5 with …c6 without blocking the c8-bishop. Blends central solidity with timely …c5 or …e5 breaks and smooth piece harmony.',
          tags: ['c6–d5 fortress', 'Free c8 bishop', '…c5 / …e5 breaks'],
        };
  }

  if (letter === 'D') {
    return currentLang === 'es'
      ? {
          summary:
            'Apertura Cerrada / Gambito de Dama: juego estratégico por el control de d5 y e4, ataque de minorías en el flanco de dama y mejora paciente de piezas antes de abrir el centro.',
          tags: ['Control de d5 y e4', 'Ataque de minorías', 'Juego estratégico'],
        }
      : {
          summary:
            'Closed Game / Queen’s Gambit: strategic tension over d5 and e4, queenside minority attacks, and careful piece coordination before liquidating the center.',
          tags: ['d5 & e4 control', 'Minority attack', 'Strategic tension'],
        };
  }

  if (letter === 'E' && num >= 60) {
    return currentLang === 'es'
      ? {
          summary:
            'Defensa India de Rey: combate dinámico en flancos opuestos. Las blancas avanzan en el flanco de dama (c4–c5) mientras las negras lanzan ...e5 y ...f5 buscando ataque directo sobre el rey blanco.',
          tags: ['Ataques en flancos opuestos', 'Ruptura ...f5', 'Alfil indio en g7'],
        }
      : {
          summary:
            'King’s Indian Defense: fierce opposite-wing battle. White expands on the queenside (c4–c5) while Black strikes with …e5 and …f5 for a direct kingside storm.',
          tags: ['Opposite-wing play', '…f5 kingside break', 'g7 bishop'],
        };
  }

  if (letter === 'E') {
    return currentLang === 'es'
      ? {
          summary:
            'Defensa India / Catalana: lucha flexible por las casillas centrales e4 y d5 con fianchettos, control de casillas oscuras/claras y juego dinámico de piezas menores.',
          tags: ['Control de e4', 'Fianchetto activo', 'Flexibilidad estructural'],
        }
      : {
          summary:
            'Indian / Catalan Complex: flexible fight over e4 and d5 featuring fianchetto pressure, color-complex control, and dynamic minor-piece imbalances.',
          tags: ['e4 control', 'Active fianchetto', 'Structural flexibility'],
        };
  }

  if (letter === 'B') {
    return currentLang === 'es'
      ? {
          summary:
            'Defensa Semiabierta: las negras evitan la simetría de 1...e5 para provocar estructuras desequilibradas, contragolpear el centro blanco y buscar contrajuego activo.',
          tags: ['Juego desequilibrado', 'Contragolpe central', 'Flexibilidad'],
        }
      : {
          summary:
            'Semi-Open Defense: Black avoids 1…e5 symmetry to create unbalanced structures, undermine White’s central pawns, and generate active counterplay.',
          tags: ['Unbalanced structure', 'Central counterstrike', 'Flexible plans'],
        };
  }

  return currentLang === 'es'
    ? {
        summary:
          'Apertura de Flanco / Hipermoderna: controla el centro a distancia (c4, Cf3, fianchetto) con amplias posibilidades de transposición y presión prolongada sobre las casillas centrales.',
        tags: ['Control a distancia', 'Transposiciones', 'Presión en d5'],
      }
    : {
        summary:
          'Flank / Hypermodern Opening: exerts pressure on the center from the wings (c4, Nf3, fianchetto) with rich transposition paths and lasting control of key central squares.',
        tags: ['Wing control', 'Transpositions', 'd5 pressure'],
      };
}

async function copyTextGuarded(text: string): Promise<void> {
  try {
    if (!navigator.clipboard?.writeText) {
      showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
      return;
    }
    await navigator.clipboard.writeText(text);
    showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
  } catch {
    showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
  }
}

export function EcoExplorerView() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let ecoReqSeq = 0;
  let hasLoadedEco = false;

  const [moveHistory, setMoveHistory] = createSignal<MoveStep[]>([]);
  const [plyIdx, setPlyIdx] = createSignal(0);
  const [expSource, setExpSource] = createSignal<'lichess' | 'masters'>('lichess');
  const [expData, setExpData] = createSignal<ExplorerCompat | null>(null);
  const [loadingExp, setLoadingExp] = createSignal(false);

  const [detectedEco, setDetectedEco] = createSignal<EcoOpening | null>(null);
  const [selectedEco, setSelectedEco] = createSignal<EcoOpening | null>(null);

  const [ecoSearch, setEcoSearch] = createSignal('');
  const [ecoVolume, setEcoVolume] = createSignal<EcoVolume>('');
  const [ecoResults, setEcoResults] = createSignal<EcoOpening[]>([]);
  const [ecoTotal, setEcoTotal] = createSignal(3865);
  const [loadingEco, setLoadingEco] = createSignal(true);
  const [searchingEco, setSearchingEco] = createSignal(false);

  const expFen = createMemo(() => {
    const idx = plyIdx();
    if (idx <= 0) return START_FEN;
    return moveHistory()[idx - 1]?.fen ?? START_FEN;
  });

  const expLastMove = createMemo<[string, string] | null>(() => {
    const idx = plyIdx();
    if (idx <= 0) return null;
    const step = moveHistory()[idx - 1];
    return step ? [step.from, step.to] : null;
  });

  const activeEco = createMemo<EcoOpening | null>(() => {
    const detected = detectedEco();
    if (detected) return detected;
    const picked = selectedEco();
    if (picked && fenToEpd(expFen()) === picked.epd) return picked;
    return null;
  });

  const activeEcoLabel = createMemo(() => {
    const op = activeEco();
    if (op) return lang() === 'es' ? op.nameEs || op.name : op.name;
    const fallback = expData()?.opening;
    if (fallback) return fallback.name;
    return '';
  });

  const activeEcoCode = createMemo(() => activeEco()?.eco ?? expData()?.opening?.eco ?? '');

  const strategicGuidance = createMemo(() => getEcoStrategicGuidance(activeEcoCode(), lang()));

  const positionCues = createMemo<string[]>(() => {
    const fen = expFen();
    if (fen === START_FEN) return [];
    const insights = analyzePositionInsights(fen);
    const cues: string[] = [];
    if (insights.openFiles.length > 0) {
      cues.push(
        tr(
          `Open files: ${insights.openFiles.join(', ')}`,
          `Columnas abiertas: ${insights.openFiles.join(', ')}`
        )
      );
    } else if (insights.halfOpenFiles.white.length > 0 || insights.halfOpenFiles.black.length > 0) {
      const files = [...new Set([...insights.halfOpenFiles.white, ...insights.halfOpenFiles.black])].slice(
        0,
        3
      );
      cues.push(tr(`Half-open files: ${files.join(', ')}`, `Columnas semiabiertas: ${files.join(', ')}`));
    }
    if (insights.contestedSquares.length > 0) {
      cues.push(
        tr(
          `Tension on: ${insights.contestedSquares.slice(0, 4).join(', ')}`,
          `Tensión en: ${insights.contestedSquares.slice(0, 4).join(', ')}`
        )
      );
    }
    if (insights.bishopPair.white && !insights.bishopPair.black) {
      cues.push(tr('White holds the bishop pair', 'Blancas conservan la pareja de alfiles'));
    } else if (insights.bishopPair.black && !insights.bishopPair.white) {
      cues.push(tr('Black holds the bishop pair', 'Negras conservan la pareja de alfiles'));
    }
    const topMove = expData()?.moves?.[0];
    if (topMove) {
      const tot = topMove.white + topMove.draws + topMove.black;
      if (tot > 0) {
        cues.push(
          tr(
            `Main reply: ${formatSan(topMove.san, notation())} (${tot.toLocaleString(localeTag())} games)`,
            `Respuesta principal: ${formatSan(topMove.san, notation())} (${tot.toLocaleString(localeTag())} partidas)`
          )
        );
      }
    }
    return cues.slice(0, 3);
  });

  const sourceOptions = createMemo(() => [
    { id: 'lichess' as const, label: 'Lichess' },
    { id: 'masters' as const, label: tr('Masters', 'Maestros') },
  ]);

  onMount(() => {
    onCleanup(() => {
      disposed = true;
    });
  });

  // Live Explorer stats fetch (0ms LRU cache hit + AbortController cancellation)
  createEffect(() => {
    const fen = expFen();
    const src = expSource();
    const cached = getCachedExplorer(fen, src);
    if (cached) {
      setExpData(cached as ExplorerCompat);
      setLoadingExp(false);
      return;
    }
    const ac = new AbortController();
    setLoadingExp(true);
    void fetchExplorerCached(fen, src, { signal: ac.signal, laneKey: 'openings-explorer' })
      .then((d) => {
        if (!ac.signal.aborted && !disposed) setExpData(d as ExplorerCompat);
      })
      .catch(() => {})
      .finally(() => {
        if (!ac.signal.aborted && !disposed) setLoadingExp(false);
      });
    onCleanup(() => {
      ac.abort();
    });
  });

  // Live ECO identification by current board EPD (0ms LRU cache hit + AbortController)
  createEffect(() => {
    const fen = expFen();
    if (fen === START_FEN) {
      setDetectedEco(null);
      return;
    }
    const cached = getCachedEco(fen);
    if (cached) {
      setDetectedEco(cached.opening);
      return;
    }
    const ac = new AbortController();
    void lookupEcoCached(fen, { signal: ac.signal, laneKey: 'openings-eco-lookup' })
      .then((res) => {
        if (!ac.signal.aborted && !disposed) setDetectedEco(res.opening);
      })
      .catch(() => {});
    onCleanup(() => {
      ac.abort();
    });
  });

  // Debounced ECO search (140ms, cleaned up in onCleanup) + AbortController + seq guard (zero stale flashes)
  createEffect(() => {
    const q = ecoSearch().trim();
    const vol = ecoVolume();
    const seq = ++ecoReqSeq;
    const ac = new AbortController();
    const isInitialEmpty = !hasLoadedEco && !q && !vol;
    const delayMs = isInitialEmpty ? 0 : ECO_SEARCH_DEBOUNCE_MS;

    if (!isInitialEmpty) setSearchingEco(true);

    const runSearch = async () => {
      try {
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (vol) params.set('eco', vol);
        params.set('limit', '36');

        const res = await api.get<{ openings: EcoOpening[]; totalCount: number; queryMs: number }>(
          `/api/openings/eco/search?${params.toString()}`,
          {
            signal: ac.signal,
            cache: true,
            dedupeKey: 'eco-directory-search',
            abortPrevious: true,
          }
        );
        if (disposed || ac.signal.aborted || seq !== ecoReqSeq) return;
        hasLoadedEco = true;
        setEcoResults(res.openings);
        setEcoTotal(res.totalCount ?? res.openings.length);
      } catch (err) {
        if (!isAbortError(err)) {
          // Keep current results visible on transient errors
        }
      } finally {
        if (!disposed && !ac.signal.aborted && seq === ecoReqSeq) {
          setLoadingEco(false);
          setSearchingEco(false);
        }
      }
    };

    const timer = delayMs === 0 ? undefined : window.setTimeout(() => void runSearch(), delayMs);
    if (delayMs === 0) void runSearch();

    onCleanup(() => {
      if (timer !== undefined) window.clearTimeout(timer);
      ac.abort();
    });
  });

  const pushBoardMove = (moveSpec: string | { from: string; to: string; promotion?: string }) => {
    const c = new Chess(expFen());
    const m = c.move(moveSpec);
    if (!m) return;
    const truncated = moveHistory().slice(0, plyIdx());
    const nextStep: MoveStep = {
      fen: c.fen(),
      san: m.san,
      from: m.from,
      to: m.to,
      ply: truncated.length + 1,
    };
    setMoveHistory([...truncated, nextStep]);
    setPlyIdx(truncated.length + 1);
    playChessSound('move', soundOn());
  };

  const selectEcoCard = (op: EcoOpening) => {
    const steps = parsePgnToSteps(op.pgn);
    if (steps.length === 0) return;
    setSelectedEco(op);
    setDetectedEco(op);
    setMoveHistory(steps);
    setPlyIdx(steps.length);
    playChessSound('move', soundOn());
  };

  const resetToStart = () => {
    setMoveHistory([]);
    setPlyIdx(0);
    setSelectedEco(null);
    setDetectedEco(null);
  };

  const handleOpenInAnalyze = () => {
    const activeSteps = moveHistory().slice(0, plyIdx());
    const pgn = buildPgnFromSteps(activeSteps);
    const title = activeEcoLabel()
      ? `${activeEcoCode() ? `${activeEcoCode()} · ` : ''}${activeEcoLabel()}`
      : tr('Opening Explorer', 'Explorador de aperturas');
    openInAnalysis({
      pgn: pgn || undefined,
      fen: pgn ? undefined : expFen(),
      title,
      newTab: true,
    });
  };

  return (
    <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
      <div class="space-y-2.5 xl:col-span-5">
        <div class="flex justify-center">
          <ChessboardSolid
            fen={expFen()}
            lastMove={expLastMove()}
            onMove={(from, to, promo) => pushBoardMove({ from, to, promotion: promo ?? 'q' })}
            maxWidth={500}
          />
        </div>

        <div class="mx-auto flex w-full max-w-[500px] flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={plyIdx() === 0}
              onClick={() => setPlyIdx((p) => Math.max(0, p - 1))}
              title={tr('Step back one move', 'Retroceder una jugada')}
              aria-label={tr('Step back one move', 'Retroceder una jugada')}
              class="dc-tool-btn dc-tool-btn--icon dc-tool-btn--tonal disabled:opacity-40"
            >
              <Undo2 class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={plyIdx() === 0}
              onClick={resetToStart}
              class="dc-tool-btn dc-tool-btn--tonal disabled:opacity-40"
            >
              <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Start', 'Inicio')}</span>
            </button>
            <DuIconSwapButton
              icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
              iconOnly
              title={tr('Copy FEN', 'Copiar FEN')}
              ariaLabel={tr('Copy explorer FEN', 'Copiar FEN del explorador')}
              class="dc-tool-btn dc-tool-btn--icon dc-tool-btn--tonal"
              onClick={() => void copyTextGuarded(expFen())}
            />
            <button
              type="button"
              onPointerEnter={() => prefetchDestination('analyze')}
              onClick={handleOpenInAnalyze}
              class="dc-tool-btn dc-tool-btn--tonal"
            >
              <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Analyze', 'Analizar')}</span>
            </button>
          </div>
          <DuPrettyChoice
            compact
            ariaLabel={tr('Explorer source', 'Fuente del explorador')}
            value={expSource()}
            onChange={setExpSource}
            options={sourceOptions()}
          />
        </div>

        {/* Clickable move line breadcrumb */}
        <Show when={moveHistory().length > 0}>
          <div class="mx-auto flex w-full max-w-[500px] flex-wrap items-center gap-1 pt-0.5">
            <button
              type="button"
              aria-pressed={plyIdx() === 0 ? 'true' : 'false'}
              onClick={() => setPlyIdx(0)}
              class="dc-filter-pill"
            >
              {tr('Start', 'Inicio')}
            </button>
            <For each={moveHistory()}>
              {(step) => (
                <button
                  type="button"
                  aria-pressed={plyIdx() === step.ply ? 'true' : 'false'}
                  onClick={() => setPlyIdx(step.ply)}
                  class="dc-filter-pill tabular-nums"
                  style={{ 'font-family': 'var(--app-mono-font)' }}
                >
                  {step.ply % 2 === 1 ? `${Math.ceil(step.ply / 2)}. ` : ''}
                  {formatSan(step.san, notation())}
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>

      <div class="space-y-3 xl:col-span-7">
        {/* Card 1: Opening Statistics, Move Explorer, Strategic Idea & Notable Games */}
        <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-[13px] font-semibold text-[var(--text-primary)] flex items-center gap-2 m-0">
              <Compass class="h-4 w-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span>{tr('Opening statistics', 'Estadísticas de apertura')}</span>
            </h3>
            <div class="flex flex-wrap items-center gap-1.5 min-w-0">
              <Show when={activeEcoCode() || activeEcoLabel()}>
                <div class="flex items-center gap-1.5 min-w-0 max-w-full">
                  <Show when={activeEcoCode()}>
                    <DuTag tone="primary" size="xs" mono>
                      {activeEcoCode()}
                    </DuTag>
                  </Show>
                  <Show when={activeEcoLabel()}>
                    <span
                      class="truncate text-[12px] font-semibold text-[var(--text-primary)] max-w-[260px]"
                      title={activeEcoLabel()}
                    >
                      {activeEcoLabel()}
                    </span>
                  </Show>
                </div>
              </Show>
              <Show when={expData()?.offlineFallback}>
                <DuBadge tone="neutral" size="xs">
                  {tr('Offline theory', 'Teoría offline')}
                </DuBadge>
              </Show>
            </div>
          </div>

          <DuSkeletonReveal loading={loadingExp() && !expData()} variant="lines" rows={5}>
            <Show
              when={(expData()?.moves?.length ?? 0) > 0}
              fallback={
                <p class="text-[12px] text-[var(--text-muted)] m-0">
                  {tr(
                    'No explorer games for this position. Offline ECO search remains available below.',
                    'Sin estadísticas para esta posición; el buscador ECO offline sigue disponible abajo.'
                  )}
                </p>
              }
            >
              <div
                class="space-y-0.5 transition-opacity"
                style={{
                  opacity: loadingExp() ? 0.65 : 1,
                  'transition-duration': '140ms',
                }}
              >
                <div class="flex items-center gap-2.5 px-2.5 pb-1 text-[10.5px] font-medium text-[var(--text-muted)]">
                  <span class="w-12">{tr('Move', 'Jugada')}</span>
                  <span class="w-16 sm:w-20 text-right">{tr('Games', 'Partidas')}</span>
                  <span class="flex-1">{tr('White / Draw / Black', 'Blancas / Tablas / Negras')}</span>
                  <span class="w-11 text-right">{tr('Elo', 'Elo')}</span>
                </div>
                <For each={(expData()?.moves ?? []).slice(0, 8)}>
                  {(m) => {
                    const tot = Math.max(1, m.white + m.draws + m.black);
                    return (
                      <button
                        type="button"
                        onClick={() => pushBoardMove(m.san)}
                        class="flex w-full items-center gap-2.5 rounded-[8px] bg-transparent hover:bg-[var(--dc-row-hover)] active:scale-[0.99] px-2.5 py-1.5 text-left transition-colors cursor-pointer border-0"
                      >
                        <span
                          class="w-12 text-[12.5px] font-semibold text-[var(--text-primary)] shrink-0"
                          style={{ 'font-family': 'var(--app-mono-font)' }}
                        >
                          {formatSan(m.san, notation())}
                        </span>
                        <span class="w-16 sm:w-20 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums shrink-0">
                          {tot.toLocaleString(localeTag())}
                        </span>
                        <div class="flex-1 min-w-[72px]">
                          <WdlBar white={m.white} draws={m.draws} black={m.black} />
                        </div>
                        <span class="w-11 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums shrink-0">
                          {m.averageRating ?? '—'}
                        </span>
                      </button>
                    );
                  }}
                </For>
              </div>
            </Show>
          </DuSkeletonReveal>

          {/* Collapsible Strategic Idea & Notable Games */}
          <div class="space-y-2 pt-1">
            <DuPrettyDetails
              open={Boolean(activeEcoCode())}
              icon={() => <Lightbulb class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />}
              summary={tr('Strategic idea', 'Idea estratégica')}
              meta={activeEcoCode() || undefined}
            >
              <div class="space-y-2 pt-1">
                <p class="text-[12.5px] text-[var(--text-primary)] m-0 leading-relaxed">
                  {strategicGuidance().summary}
                </p>
                <div class="flex flex-wrap gap-1">
                  <For each={strategicGuidance().tags}>
                    {(tag) => (
                      <DuTag tone="neutral" size="xs">
                        {tag}
                      </DuTag>
                    )}
                  </For>
                </div>
                <Show when={positionCues().length > 0}>
                  <ul class="m-0 pl-4 space-y-0.5 text-[11.5px] text-[var(--text-secondary)]">
                    <For each={positionCues()}>{(cue) => <li>{cue}</li>}</For>
                  </ul>
                </Show>
              </div>
            </DuPrettyDetails>

            <Show when={(expData()?.topGames?.length ?? 0) > 0}>
              <DuPrettyDetails
                icon={() => <Trophy class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />}
                summary={tr('Notable games', 'Partidas notables')}
                badge={expData()?.topGames.length}
              >
                <div class="divide-y divide-[var(--border-subtle)] pt-1">
                  <For each={(expData()?.topGames ?? []).slice(0, 5)}>
                    {(g) => {
                      const resultLabel = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½';
                      return (
                        <div class="flex items-center justify-between gap-2 px-1 py-1.5">
                          <div class="min-w-0 flex-1">
                            <div class="truncate text-[12px] text-[var(--text-primary)]">
                              <strong>{g.white.name}</strong>
                              <Show when={g.white.rating}>
                                <span class="text-[11px] text-[var(--text-muted)] tabular-nums">
                                  {' '}
                                  ({g.white.rating})
                                </span>
                              </Show>
                              <span class="text-[var(--text-muted)]"> vs </span>
                              <strong>{g.black.name}</strong>
                              <Show when={g.black.rating}>
                                <span class="text-[11px] text-[var(--text-muted)] tabular-nums">
                                  {' '}
                                  ({g.black.rating})
                                </span>
                              </Show>
                            </div>
                            <div class="flex items-center gap-1.5 mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                              <DuBadge
                                tone={
                                  g.winner === 'white'
                                    ? 'success'
                                    : g.winner === 'black'
                                      ? 'danger'
                                      : 'neutral'
                                }
                                size="xs"
                                mono
                              >
                                {resultLabel}
                              </DuBadge>
                              <Show when={g.year}>
                                <span>{g.year}</span>
                              </Show>
                            </div>
                          </div>
                          <button
                            type="button"
                            onPointerEnter={() => prefetchDestination('analyze')}
                            onClick={() =>
                              openInAnalysis({
                                pgn: g.pgn || undefined,
                                fen: g.pgn ? undefined : expFen(),
                                title: `${g.white.name} - ${g.black.name}`,
                                newTab: true,
                              })
                            }
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
                          >
                            <Microscope class="h-3 w-3" aria-hidden="true" />
                            <span>{tr('Analyze', 'Analizar')}</span>
                          </button>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </DuPrettyDetails>
            </Show>
          </div>
        </section>

        {/* Card 2: Offline 3,865 ECO Directory */}
        <section class="content-box surface-container-low" style={{ padding: '16px', gap: '10px' }}>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                {tr('Offline ECO catalog', 'Catálogo ECO offline')}
              </span>
              <DuBadge tone="neutral" size="xs" mono>
                <DuRollingNumber value={ecoTotal()} />
              </DuBadge>
            </div>
            <fieldset
              aria-label={tr('Filter by ECO volume', 'Filtrar por volumen ECO')}
              class="flex flex-wrap items-center gap-1"
              style={{ border: 'none', padding: 0, margin: 0 }}
            >
              <For each={ECO_VOLUMES}>
                {(v) => (
                  <button
                    type="button"
                    aria-pressed={ecoVolume() === v.id ? 'true' : 'false'}
                    title={lang() === 'es' ? v.hintEs : v.hintEn}
                    onClick={() => setEcoVolume(v.id)}
                    class="dc-filter-pill"
                    style={{
                      'block-size': '24px',
                      padding: v.id ? '0 8px' : '0 9px',
                      'font-size': '11.5px',
                      'font-family': v.id ? 'var(--app-mono-font)' : undefined,
                    }}
                  >
                    {lang() === 'es' ? v.labelEs : v.labelEn}
                  </button>
                )}
              </For>
            </fieldset>
          </div>

          <div class="relative">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              autocomplete="off"
              spellcheck={false}
              aria-label={tr('Search offline ECO openings', 'Buscar aperturas ECO offline')}
              value={ecoSearch()}
              onInput={(e) => setEcoSearch(e.currentTarget.value)}
              placeholder={tr(
                'Search 3,865 offline ECO openings (e.g. Sicilian, C50)…',
                'Buscar en 3,865 aperturas ECO offline (ej. Siciliana, C50)…'
              )}
              class="style-2 full-width"
              style={{
                'padding-inline-start': '34px',
                'padding-inline-end': ecoSearch() ? '32px' : undefined,
              }}
            />
            <Show when={ecoSearch().length > 0}>
              <button
                type="button"
                aria-label={tr('Clear ECO search', 'Limpiar búsqueda ECO')}
                onClick={() => setEcoSearch('')}
                class="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-[6px] border-0 bg-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X class="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </Show>
          </div>

          <DuSkeletonReveal loading={loadingEco()} variant="lines" rows={5}>
            <Show
              when={ecoResults().length > 0}
              fallback={
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3 py-3 text-[12px] text-[var(--text-muted)] bg-[var(--bg-elevated)]">
                  <span>
                    {tr(
                      'No ECO openings match that query.',
                      'Ninguna apertura ECO coincide con esa búsqueda.'
                    )}
                  </span>
                  <Show when={ecoSearch() || ecoVolume()}>
                    <button
                      type="button"
                      onClick={() => {
                        setEcoSearch('');
                        setEcoVolume('');
                      }}
                      class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                    >
                      {tr('Clear filters', 'Limpiar filtros')}
                    </button>
                  </Show>
                </div>
              }
            >
              <div
                class="max-h-64 overflow-y-auto space-y-1 pr-0.5 transition-opacity"
                style={{
                  opacity: searchingEco() ? 0.72 : 1,
                  'transition-duration': '120ms',
                }}
              >
                <For each={ecoResults()}>
                  {(op) => {
                    const isSelected = () => activeEco()?.epd === op.epd;
                    const displayName = () => (lang() === 'es' ? op.nameEs || op.name : op.name);
                    const formattedPgn = () => formatPgnPreview(op.pgn, notation());
                    return (
                      <button
                        type="button"
                        data-active={isSelected() ? 'true' : 'false'}
                        onClick={() => selectEcoCard(op)}
                        class="dc-row-card dc-cv-item flex w-full min-w-0 flex-col gap-1 text-left cursor-pointer"
                        style={{ padding: '8px 10px' }}
                      >
                        <div class="flex w-full min-w-0 items-center gap-2">
                          <DuTag tone="primary" size="xs" mono class="shrink-0">
                            {op.eco}
                          </DuTag>
                          <span
                            class="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--text-primary)]"
                            title={displayName()}
                          >
                            {displayName()}
                          </span>
                        </div>
                        <div
                          class="w-full truncate text-[11.5px] text-[var(--text-muted)] tabular-nums"
                          style={{ 'font-family': 'var(--app-mono-font)' }}
                          title={formattedPgn()}
                        >
                          {formattedPgn()}
                        </div>
                      </button>
                    );
                  }}
                </For>
              </div>
            </Show>
          </DuSkeletonReveal>
        </section>
      </div>
    </div>
  );
}

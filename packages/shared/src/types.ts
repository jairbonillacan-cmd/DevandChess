import type {
  AppLanguage,
  AppStage,
  BoardAnimMs,
  BoardCoords,
  BoardFrame,
  BoardHighlightStyle,
  BoardRadius,
  BoardTexture,
  BoardTheme,
  PieceOverridesMap,
  PieceSet,
  PieceShadow,
  PieceTint,
  SoundPack,
} from './customization.js';

export type NotationStyle = 'es' | 'en';
export type UiTheme = 'dark' | 'light';
export type PieceColor = 'white' | 'black';
export type LlmProvider = 'none' | 'ollama' | 'llamacpp' | 'custom';
export type EngineKind = 'stockfish' | 'lc0' | 'maia3' | 'uci';
export type MaiaVariant = '5m' | '23m' | '79m';

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
  };
}

export interface ApiHealthResponse {
  status: 'ok';
  app: string;
  brand: string;
  version: string;
  stage: AppStage;
  runtime: string;
  sqliteDriver: 'bun:sqlite' | 'node:sqlite';
  uptimeSec: number;
  bloodMode: 'blood-native' | 'ts-fallback';
  duckdbReady: boolean;
  engines: {
    stockfish: boolean;
    lc0: boolean;
    maia3: boolean;
    vision: boolean;
  };
}

export interface UserProfile {
  id: number;
  displayName: string;
  age: number;
  country: string;
  estimatedElo: number;
  tacticalRating: number;
  stage: 1 | 2 | 3 | 4;
  dailyGoalMinutes: 30 | 45 | 60;
  notation: NotationStyle;
  language: AppLanguage;
  pieceSet: PieceSet;
  boardTheme: BoardTheme;
  boardCoords: BoardCoords;
  boardAnimMs: BoardAnimMs;
  boardRadius: BoardRadius;
  showDestinations: boolean;
  showLastMove: boolean;
  customLightSquare: string | null;
  customDarkSquare: string | null;
  boardTexture: BoardTexture;
  boardFrame: BoardFrame;
  highlightStyle: BoardHighlightStyle;
  whitePieceSet: PieceSet | null;
  blackPieceSet: PieceSet | null;
  pieceScale: number;
  pieceShadow: PieceShadow;
  whitePieceTint: PieceTint;
  blackPieceTint: PieceTint;
  pieceOverrides: PieceOverridesMap;
  uiTheme: UiTheme;
  soundEnabled: boolean;
  soundPack: SoundPack;
  voiceAnnouncer: boolean;
  soundVolume: number;
  lichessUsername: string;
  chesscomUsername: string;
  llmProvider: LlmProvider;
  llmBaseUrl: string;
  llmModel: string;
  diagnosticCompleted: boolean;
  streakDays: number;
  lastActiveDate: string | null;
  createdAt: string;
}

export interface DailyLogRecord {
  date: string;
  puzzles_solved: number;
  puzzles_correct: number;
  fsrs_reviews: number;
  endgames_practiced: number;
  sparring_games: number;
  games_reviewed: number;
  calculation_drills: number;
  study_minutes: number;
}

export interface EngineConfig {
  id: string;
  name: string;
  kind: EngineKind;
  binaryPath: string;
  weightsPath: string;
  backend: string;
  threads: number;
  hashMb: number;
  multiPv: number;
  nodesLimit: number;
  isDefault: boolean;
  available: boolean;
  version: string;
  createdAt?: string;
}

export interface MultiPVLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  nodes?: number;
  nps?: number;
  scoreCp?: number;
  scoreMate?: number;
  wdl?: [number, number, number];
  pvUci: string[];
  pvSan: string[];
}

export interface EngineEvaluation {
  fen: string;
  depth: number;
  nodes?: number;
  nps?: number;
  lines: MultiPVLine[];
  bestMoveUci?: string;
  engineName: string;
  engineKind?: EngineKind;
  backend?: string;
}

export interface EngineBenchmarkResult {
  engineId: string;
  engineName: string;
  kind: EngineKind;
  backend: string;
  depth: number;
  nodes: number;
  nps: number;
  elapsedMs: number;
}

export interface MaiaCandidate {
  uci: string;
  san: string;
  probability: number;
  winProb: number;
}

export interface MaiaPrediction {
  fen: string;
  elo: number;
  variant: MaiaVariant;
  winProbability: number;
  bestMoveUci: string;
  candidates: MaiaCandidate[];
  inferenceMs: number;
}

export interface MaiaStatus {
  variant: MaiaVariant;
  loaded: boolean;
  loading: boolean;
  available: boolean;
  error: string | null;
  availableVariants: MaiaVariant[];
}

export interface Lc0Status {
  available: boolean;
  binaryPath: string;
  weightsPath: string;
  backend: string;
  defaultNodes: number;
  version: string;
}

export type EngineWsClientMsg =
  | {
      type: 'analyze';
      requestId: string;
      fen: string;
      engines: {
        stockfish?: { enabled: boolean; engineId?: string; depth?: number; multiPv?: number };
        lc0?: { enabled: boolean; engineId?: string; nodes?: number; multiPv?: number };
        maia?: {
          enabled: boolean;
          elo: number;
          variant?: MaiaVariant;
          priorMoves?: string[];
          topK?: number;
        };
      };
    }
  | { type: 'stop'; engine?: 'stockfish' | 'lc0' | 'all' }
  | { type: 'ping' };

export type EngineWsServerMsg =
  | {
      type: 'eval';
      engine: 'stockfish' | 'lc0';
      requestId: string;
      done: boolean;
      data: EngineEvaluation;
    }
  | { type: 'maia'; requestId: string; data: MaiaPrediction }
  | {
      type: 'status';
      engine: 'stockfish' | 'lc0' | 'maia3';
      state: 'starting' | 'running' | 'idle' | 'unavailable';
      detail?: string;
    }
  | {
      type: 'error';
      source: 'stockfish' | 'lc0' | 'maia3' | 'protocol';
      requestId?: string;
      message: string;
    }
  | { type: 'pong'; ts: number };

export type MoveClassification =
  'book' | 'brilliant' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface ReviewedMove {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  mateBefore?: number | null;
  mateAfter?: number | null;
  winProbBefore: number;
  winProbAfter: number;
  cpl: number;
  accuracy: number;
  classification: MoveClassification;
  bestMoveUci?: string;
  bestMoveSan?: string;
  isCritical: boolean;
  comment?: string;
  coachHeadline?: string;
  coachMotifs?: string[];
}

export type PgnShapeBrush = 'green' | 'red' | 'blue' | 'yellow';

export interface PgnUserShape {
  orig: string;
  dest?: string;
  brush: PgnShapeBrush;
}

export interface PhaseAccuracySummary {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
}

export interface GameReviewReport {
  gameId?: string;
  accuracyWhite: number;
  accuracyBlack: number;
  acplWhite: number;
  acplBlack: number;
  phaseAccuracyWhite?: PhaseAccuracySummary;
  phaseAccuracyBlack?: PhaseAccuracySummary;
  summaryWhite: Record<MoveClassification, number>;
  summaryBlack: Record<MoveClassification, number>;
  moves: ReviewedMove[];
  criticalMoments: ReviewedMove[];
  ecoCode?: string;
  openingName?: string;
}

export interface PuzzleRecord {
  id: string;
  fen: string;
  movesUci: string[];
  rating: number;
  ratingDeviation?: number;
  popularity: number;
  nbPlays?: number;
  themes: string[];
  openingTags: string[];
  gameUrl?: string;
}

export interface PuzzleStats {
  totalInParquet: number;
  minRating: number;
  maxRating: number;
  solvedToday: number;
  accuracy7d: number;
  tacticalRating: number;
  ratingBuckets: Array<{ band: string; min: number; max: number; count: number }>;
}

export interface WoodpeckerSet {
  id: string;
  name: string;
  description: string;
  minRating: number;
  maxRating: number;
  themes: string[];
  puzzleIds: string[];
  createdAt: string;
  cycles: WoodpeckerCycle[];
}

export interface WoodpeckerCycle {
  id: string;
  setId: string;
  cycleNumber: number;
  solvedCount: number;
  correctCount: number;
  totalPuzzles: number;
  elapsedSeconds: number;
  status: 'active' | 'completed';
  currentIndex: number;
  startedAt: string;
  completedAt?: string | null;
}

export type FsrsCardType = 'puzzle' | 'repertoire' | 'endgame' | 'blunder';
export type FsrsGrade = 1 | 2 | 3 | 4; // Again, Hard, Good, Easy

export interface FsrsCardRecord {
  id: string;
  cardType: FsrsCardType;
  refId: string;
  title: string;
  fen: string;
  solutionUci: string[];
  promptNote?: string;
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: number;
  lastReview: string | null;
}

export interface EcoOpening {
  eco: string;
  name: string;
  nameEs: string;
  pgn: string;
  uci: string;
  epd: string;
}

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating?: number;
}

export interface ExplorerTopGamePlayer {
  name: string;
  rating: number | null;
}

export interface ExplorerTopGame {
  id: string;
  white: ExplorerTopGamePlayer;
  black: ExplorerTopGamePlayer;
  winner: 'white' | 'black' | null;
  year: number | null;
  month: string | null;
  pgn?: string;
}

export interface OpeningExplorerResult {
  source: 'lichess' | 'masters';
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  topGames: ExplorerTopGame[];
  offlineFallback?: boolean;
}

export interface LocalPositionGameHit {
  gameId: string;
  white: string;
  black: string;
  result: string;
  date: string;
  eco: string;
  opening: string;
  ply: number;
  moveSan: string;
}

export interface LocalPositionMoveStat {
  san: string;
  games: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
}

export interface LocalPositionExplorerResponse {
  epd: string;
  totalGames: number;
  moves: LocalPositionMoveStat[];
  games: LocalPositionGameHit[];
}

export interface BroadcastRoundSummary {
  id: string;
  name: string;
  slug: string;
  ongoing: boolean;
  finished: boolean;
  startsAt: number | null;
  url?: string;
}

export interface BroadcastSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  group?: string | null;
  tier?: number | null;
  image?: string | null;
  url?: string;
  format?: string | null;
  timeControl?: string | null;
  location?: string | null;
  defaultRoundId: string;
  ongoing: boolean;
  rounds: BroadcastRoundSummary[];
}

export interface BroadcastListResponse {
  live: boolean;
  source: 'lichess' | 'offline-cache';
  cachedAt: string;
  broadcasts: BroadcastSummary[];
}

export interface BroadcastGame {
  id: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  eco: string | null;
  opening: string | null;
  pgn: string;
  lastFen: string;
  moveCount: number;
  status?: 'ongoing' | 'finished';
  gameUrl?: string | null;
}

export interface BroadcastRoundResponse {
  roundId: string;
  live: boolean;
  source: 'lichess' | 'offline-cache';
  cachedAt: string;
  games: BroadcastGame[];
}

export interface RepertoireRecord {
  id: string;
  name: string;
  color: PieceColor;
  description: string;
  stageMin: number;
  createdAt: string;
  nodeCount?: number;
  dueCount?: number;
}

export interface RepertoireNode {
  id: string;
  repertoireId: string;
  parentId: string | null;
  fen: string;
  moveUci: string | null;
  moveSan: string | null;
  ply: number;
  comment: string;
  planTags: string[];
  isMainline: boolean;
}

export interface EndgameLesson {
  id: string;
  category: 'mates' | 'peones' | 'torres' | 'menores' | 'dama';
  title: string;
  difficulty: 1 | 2 | 3 | 4;
  fen: string;
  playerColor: PieceColor;
  goal: 'win' | 'draw';
  summary: string;
  keyIdea: string;
  hints: string[];
  completed?: boolean;
  attempts?: number;
  bestMoves?: number | null;
}

export interface SyzygyMove {
  uci: string;
  san: string;
  category: string;
  dtm: number | null;
  dtz: number | null;
  checkmate: boolean;
  stalemate: boolean;
}

export interface SyzygyResult {
  category: string;
  dtm: number | null;
  dtz: number | null;
  checkmate: boolean;
  stalemate: boolean;
  moves: SyzygyMove[];
}

export interface SyzygyMoveEntry {
  uci: string;
  san: string;
  category: 'win' | 'cursed-win' | 'draw' | 'blessed-loss' | 'loss' | 'unknown';
  dtz: number | null;
  dtm: number | null;
  zeroing?: boolean;
}

export interface SyzygyTablebaseResponse {
  available: boolean;
  pieceCount: number;
  category: 'win' | 'cursed-win' | 'draw' | 'blessed-loss' | 'loss' | 'unknown';
  dtz: number | null;
  dtm: number | null;
  checkmate?: boolean;
  stalemate?: boolean;
  moves: SyzygyMoveEntry[];
}

export interface GameRecord {
  id: string;
  source: 'local' | 'lichess' | 'chesscom' | 'pgn' | 'sparring' | 'tournament';
  externalId?: string | null;
  white: string;
  black: string;
  whiteElo?: number | null;
  blackElo?: number | null;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  date: string;
  event: string;
  timeControl: string;
  eco?: string | null;
  openingName?: string | null;
  pgn: string;
  accuracyWhite?: number | null;
  accuracyBlack?: number | null;
  reviewJson?: string | null;
  tags: string[];
  createdAt: string;
}

export interface OpeningStat {
  eco: string;
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  winPct?: number;
  drawPct?: number;
  lossPct?: number;
  averageElo?: number | null;
  firstMove?: string | null;
}

export interface OpponentMoveNode {
  san: string;
  uci: string;
  ply: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  drawPct: number;
  lossPct: number;
  scorePct: number;
  averageElo: number | null;
  eco?: string | null;
  openingName?: string | null;
  children: OpponentMoveNode[];
}

export interface OpponentOpeningBreakdownItem {
  eco: string;
  name: string;
  firstMove: string | null;
  games: number;
  sharePct: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  drawPct: number;
  lossPct: number;
  scorePct: number;
  averageElo: number | null;
}

export interface OpponentPrepReport {
  username: string;
  platform: 'lichess' | 'chesscom';
  gamesAnalyzed: number;
  asWhite: OpeningStat[];
  asBlack: OpeningStat[];
  openingBreakdown: {
    asWhite: OpponentOpeningBreakdownItem[];
    asBlack: OpponentOpeningBreakdownItem[];
  };
  moveTree: {
    asWhite: OpponentMoveNode[];
    asBlack: OpponentMoveNode[];
  };
  recommendations: string[];
  source?: 'lichess' | 'chesscom' | 'local-db';
}

export interface StudyRecord {
  id: string;
  title: string;
  description: string;
  category: 'personal' | 'classics' | 'book' | 'prep';
  createdAt: string;
  chapterCount?: number;
}

export interface StudyChapter {
  id: string;
  studyId: string;
  chapterOrder: number;
  title: string;
  initialFen: string;
  pgn: string;
  notes: string;
  guessMode: boolean;
  playerColor: PieceColor;
}

export interface ClassicGameSummary {
  id: string;
  title: string;
  white: string;
  black: string;
  year: number;
  event: string;
  eco: string;
  theme: string;
  playerColor: PieceColor;
  intro: string;
  moveCount: number;
  keyMovesCount: number;
}

export interface ClassicGame {
  id: string;
  title: string;
  white: string;
  black: string;
  year: number;
  event: string;
  eco: string;
  theme: string;
  playerColor: PieceColor;
  intro: string;
  moves: Array<{
    san: string;
    comment?: string;
    isKeyMove?: boolean;
    hint?: string;
  }>;
}

export interface TournamentParticipant {
  id: string;
  name: string;
  isHuman: boolean;
  engineKind: 'human' | 'maia3' | 'stockfish' | 'lc0';
  elo: number;
  style: string;
  points: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface TournamentMatch {
  id: string;
  tournamentId: string;
  round: number;
  whiteId: string;
  blackId: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  gameId?: string | null;
}

export interface TournamentRecord {
  id: string;
  name: string;
  format: 'round_robin' | 'swiss';
  timeControl: string;
  status: 'active' | 'completed';
  currentRound: number;
  totalRounds: number;
  participants: TournamentParticipant[];
  matches: TournamentMatch[];
  createdAt: string;
}

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  filename: string;
  url: string;
  fileSize: number;
  totalPages: number;
  currentPage: number;
  diagramScansCount: number;
  createdAt: string;
}

export interface BookBookmark {
  id: string;
  bookId: string;
  page: number;
  label: string;
  fen?: string | null;
  pgn?: string | null;
  note: string;
  createdAt: string;
}

export interface CurriculumLesson {
  id: string;
  stage: 1 | 2 | 3 | 4;
  title: string;
  category: string;
  summary: string;
  actionModule: string;
  actionLabel: string;
  estimatedMinutes: number;
  checklist: string[];
  completed?: boolean;
  completedAt?: string | null;
}

export interface CurriculumStageMeta {
  stage: 1 | 2 | 3 | 4;
  title: string;
  eloRange: string;
  mexicanContext: string;
  focus: string;
  weeklySplit: {
    tacticsPct: number;
    sparringAndReviewPct: number;
    endgamesPct: number;
    openingsAndStrategyPct: number;
  };
}

export interface DiagnosticQuestion {
  id: string;
  difficultyElo: number;
  category: 'tactica' | 'mate' | 'finales' | 'estrategia';
  title: string;
  prompt: string;
  fen: string;
  acceptedUci: string[];
  explanation: string;
}

export interface VisionSquarePrediction {
  piece: string;
  confidence: number;
}

export interface VisionLowConfidenceSquare {
  square: string;
  predicted: string;
  confidence: number;
}

export interface VisionDiagramRequest {
  tilesGrayscaleBase64: string;
  perspective?: PieceColor;
  flipped?: boolean;
  sideToMove?: 'w' | 'b';
  turn?: 'w' | 'b';
  castling?: string;
  bookId?: string;
}

export interface VisionResult {
  fen: string;
  piecePlacement: string;
  valid: boolean;
  warnings: string[];
  avgConfidence: number;
  lowConfidenceSquares: VisionLowConfidenceSquare[];
  squares: Record<string, VisionSquarePrediction>;
  boardMatrix: string[][];
  inferenceMs: number;
}

export interface VisionStatus {
  available: boolean;
  modelPath: string;
  inputLayout: 'NHWC' | 'NCHW';
  classesCount: number;
  loaded: boolean;
}

export interface CoachLlmStatus {
  configured: boolean;
  reachable: boolean;
  provider: LlmProvider;
  baseUrl: string;
  model: string;
  availableModels: string[];
}

export interface CoachExplainRequest {
  fenBefore: string;
  fenAfter?: string;
  moveSan?: string;
  bestMoveSan?: string;
  evalBeforeCp?: number;
  evalAfterCp?: number;
  mateAfter?: number | null;
  color?: 'w' | 'b';
  classification?: MoveClassification;
  ply?: number;
  notation?: NotationStyle;
  maiaTopMoves?: Array<{ san: string; probability: number }>;
  lc0TopMove?: string;
  useLlm?: boolean;
}

export interface CoachExplanation {
  deterministic: {
    severity: 'info' | 'caution' | 'warning' | 'critical';
    headline: string;
    explanation: string;
    motifs: string[];
    actionTip: string;
    hangingAfter: string[];
  };
  llm?: {
    model: string;
    text: string;
    latencyMs: number;
  } | null;
  llmError?: string;
}

export interface BloodStatus {
  mode: 'blood-native' | 'ts-fallback';
  binaryPath: string | null;
  version: string;
  bloodVersion: string;
  pingMs: number;
  requestsServed: number;
  commands: string[];
  lastError?: string | null;
}

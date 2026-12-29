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

export const CURRICULUM_STAGES: CurriculumStageMeta[] = [
  {
    stage: 1,
    title: 'Fundamentos y Supervivencia Táctica',
    eloRange: '0 – 900 ELO',
    mexicanContext: 'Nivel recreativo inicial / primeros pasos en Chess.com, Lichess y clubes locales',
    focus:
      'Eliminar piezas regaladas, dominar mates elementales y aplicar el protocolo Jaques–Capturas–Amenazas.',
    weeklySplit: { tacticsPct: 45, sparringAndReviewPct: 35, endgamesPct: 15, openingsAndStrategyPct: 5 },
  },
  {
    stage: 2,
    title: 'Patrones Tácticos y Finales Esenciales',
    eloRange: '900 – 1300 ELO',
    mexicanContext: 'Categoría Aficionado / 3ª Fuerza en torneos abiertos estatales y FENAMAC',
    focus:
      'Automatizar los 12 motivos tácticos (Ciclo Woodpecker), construir repertorio sólido y dominar oposición + peones.',
    weeklySplit: { tacticsPct: 40, sparringAndReviewPct: 30, endgamesPct: 15, openingsAndStrategyPct: 15 },
  },
  {
    stage: 3,
    title: 'Estrategia, Cálculo y Repertorio Sólido',
    eloRange: '1300 – 1700 ELO',
    mexicanContext: '2ª Fuerza competitiva / Torneos Nacionales Abiertos de México (ej. Abierto Mexicano)',
    focus:
      'Árbol de jugadas candidatas, finales de torres (Lucena y Philidor), estructuras de peones y análisis sin motor.',
    weeklySplit: { tacticsPct: 30, sparringAndReviewPct: 30, endgamesPct: 20, openingsAndStrategyPct: 20 },
  },
  {
    stage: 4,
    title: 'Dominio Posicional y Preparación de Torneo',
    eloRange: '1700 – 2100+ ELO',
    mexicanContext: '1ª Fuerza / Candidato a título nacional (MN) y rating FIDE Clásico sólido',
    focus:
      'Profilaxis, sacrificios posicionales, finales complejos, preparación de rivales con Maia-3 y gestión del reloj clásico.',
    weeklySplit: { tacticsPct: 25, sparringAndReviewPct: 30, endgamesPct: 20, openingsAndStrategyPct: 25 },
  },
];

export const CURRICULUM_LESSONS: CurriculumLesson[] = [
  // Etapa 1
  {
    id: 's1-seguridad',
    stage: 1,
    title: 'Checklist Anti-Blunder: Jaques, Capturas y Amenazas',
    category: 'Táctica',
    summary:
      'El 75% de las partidas debajo de 1000 ELO se deciden por piezas colgando. Aprende a escanear el tablero antes de cada jugada.',
    actionModule: 'calculation',
    actionLabel: 'Abrir Escáner de Piezas Indefensas',
    estimatedMinutes: 15,
    checklist: [
      'Antes de mover, pregunta: ¿qué amenaza la última jugada de mi rival?',
      'Revisa si alguna de tus piezas queda sin defensa tras tu jugada.',
      'Completa una ronda de Escáner de Piezas Indefensas con 80%+ de aciertos.',
    ],
  },
  {
    id: 's1-mates',
    stage: 1,
    title: 'Mates Elementales sin Ahogado',
    category: 'Finales',
    summary:
      'Automatiza el mate con Dama+Rey, Torre+Rey y Escalera de dos torres para nunca desperdiciar una partida ganada.',
    actionModule: 'endgames',
    actionLabel: 'Practicar Mates Elementales',
    estimatedMinutes: 20,
    checklist: [
      'Completa el mate de Dama y Rey sin ahogar.',
      'Completa el mate de Torre y Rey cortando al rey rival fila por fila.',
      'Domina el mate del pasillo en posiciones prácticas.',
    ],
  },
  {
    id: 's1-apertura-principios',
    stage: 1,
    title: 'Los 4 Principios de Oro de la Apertura',
    category: 'Aperturas',
    summary:
      'Sin memorizar variantes largas: controla el centro, desarrolla caballos antes que alfiles, enroca rápido y conecta las torres.',
    actionModule: 'openings',
    actionLabel: 'Explorar Repertorio Inicial',
    estimatedMinutes: 15,
    checklist: [
      'No muevas la misma pieza dos veces en las primeras 8 jugadas sin motivo táctico.',
      'Evita sacar la Dama prematuramente donde pueda ser perseguida.',
      'Practica las primeras 5 jugadas de la Apertura Italiana y el Sistema Londres.',
    ],
  },
  {
    id: 's1-coordenadas',
    stage: 1,
    title: 'Notación Algebraica en Español (R, D, T, A, C) y Coordenadas',
    category: 'Visualización',
    summary:
      'Dominar las coordenadas te permite leer libros, anotar planillas en torneos presenciales y calcular sin confundir casillas.',
    actionModule: 'calculation',
    actionLabel: 'Entrenar Velocidad de Coordenadas',
    estimatedMinutes: 10,
    checklist: [
      'Supera 18 casillas correctas en 30 segundos en el Entrenador de Coordenadas.',
      'Familiarízate con R (Rey), D (Dama), T (Torre), A (Alfil) y C (Caballo).',
    ],
  },
  {
    id: 's1-sparring-coach',
    stage: 1,
    title: 'Primera Partida Lenta con Maia-3 + Modo Coach',
    category: 'Sparring',
    summary:
      'Juega a ritmo 15+10 contra Maia-3 (800–1000 ELO) con el Coach anti-blunder activado y revisa tus 3 momentos críticos.',
    actionModule: 'play',
    actionLabel: 'Jugar vs Maia-3 con Coach',
    estimatedMinutes: 30,
    checklist: [
      'Juega una partida completa sin apuro de tiempo (15+10).',
      'Analiza la partida en el Laboratorio y guarda tus errores graves como tarjetas FSRS.',
    ],
  },

  // Etapa 2
  {
    id: 's2-motivos',
    stage: 2,
    title: 'Los 6 Motivos Tácticos que Ganan el 80% de Partidas',
    category: 'Táctica',
    summary:
      'Clavada, horquilla (doble ataque), ataque descubierto, desviación, eliminación del defensor y mate del pasillo.',
    actionModule: 'tactics',
    actionLabel: 'Entrenar por Motivos Tácticos',
    estimatedMinutes: 25,
    checklist: [
      'Resuelve 10 ejercicios de clavada y 10 de horquilla.',
      'Resuelve 10 ejercicios de ataque descubierto y 10 de desviación.',
    ],
  },
  {
    id: 's2-woodpecker',
    stage: 2,
    title: 'Tu Primer Ciclo del Método Woodpecker',
    category: 'Táctica',
    summary:
      'Crea un set fijo de 100 puzzles (900–1300 ELO) y repítelo en ciclos cada vez más rápidos para convertir cálculo lento en intuición instantánea.',
    actionModule: 'tactics',
    actionLabel: 'Crear Set Woodpecker',
    estimatedMinutes: 30,
    checklist: [
      'Crea un set Woodpecker de 100 puzzles adaptado a tu ELO.',
      'Completa el Ciclo 1 midiendo precisión y tiempo total.',
      'Repite el Ciclo 2 buscando reducir tu tiempo a la mitad.',
    ],
  },
  {
    id: 's2-peones',
    stage: 2,
    title: 'Finales de Peones: Oposición y Regla del Cuadrado',
    category: 'Finales',
    summary:
      'Saber al instante si un final de peones está ganado o es tablas te permite decidir cuándo simplificar en el medio juego.',
    actionModule: 'endgames',
    actionLabel: 'Practicar Finales de Peones',
    estimatedMinutes: 25,
    checklist: [
      'Domina la oposición directa para coronar y para defender.',
      'Aplica la regla del cuadrado sin contar casillas una por una.',
      'Resuelve las casillas clave y el peón de torre en la Academia.',
    ],
  },
  {
    id: 's2-repertorio-fsrs',
    stage: 2,
    title: 'Repertorio Compacto con Repetición Espaciada (FSRS)',
    category: 'Aperturas',
    summary:
      'Adopta un repertorio coherente y fácil de recordar: Italiana o Londres con Blancas, Caro-Kann y Gambito de Dama Declinado con Negras.',
    actionModule: 'openings',
    actionLabel: 'Entrenar Repertorio FSRS',
    estimatedMinutes: 20,
    checklist: [
      'Completa una sesión FSRS de Blancas y una de Negras.',
      'Revisa el Explorador de Lichess filtrado a tu rango ELO para ver respuestas reales.',
    ],
  },
  {
    id: 's2-torre-repetto',
    stage: 2,
    title: 'Estudio Clásico: Carlos Torre Repetto vs. Lasker (El Molino)',
    category: 'Clásicas',
    summary:
      'Estudia la obra maestra del gran maestro yucateco Carlos Torre frente al excampeón mundial Emanuel Lasker en Moscú 1925.',
    actionModule: 'studies',
    actionLabel: 'Adivina la Jugada: Carlos Torre',
    estimatedMinutes: 20,
    checklist: [
      'Completa el modo Adivina la Jugada en Torre Repetto vs. Lasker (1925).',
      'Identifica cómo la coordinación de alfil y torre genera el tema táctico del Molino.',
    ],
  },

  // Etapa 3
  {
    id: 's3-torres',
    stage: 3,
    title: 'Finales de Torres: Lucena y Philidor',
    category: 'Finales',
    summary:
      'Los finales de torres ocurren en más del 50% de las partidas largas. Conocer Lucena (ganar) y Philidor (entablar) vale +150 puntos ELO.',
    actionModule: 'endgames',
    actionLabel: 'Practicar Lucena y Philidor',
    estimatedMinutes: 30,
    checklist: [
      'Ejecuta la construcción del puente en la Posición de Lucena contra Stockfish.',
      'Sostén las tablas en la Posición de Philidor con defensa de 3ª fila y jaques por detrás.',
    ],
  },
  {
    id: 's3-candidatas',
    stage: 3,
    title: 'Disciplina de Cálculo: Árbol de Jugadas Candidatas',
    category: 'Cálculo',
    summary:
      'Deja de mover por impulso. Antes de calcular profundo, lista 2–3 jugadas candidatas y calcula cada rama sin saltar de un lado a otro.',
    actionModule: 'calculation',
    actionLabel: 'Practicar Jugadas Candidatas',
    estimatedMinutes: 25,
    checklist: [
      'Completa 3 ejercicios de Jugadas Candidatas escribiendo tu evaluación antes de ver al motor.',
      'Identifica la mejor respuesta defensiva del rival en cada variante.',
    ],
  },
  {
    id: 's3-postmortem',
    stage: 3,
    title: 'Análisis Post-Mortem: Primero Humano, Luego Stockfish + Maia-3',
    category: 'Análisis',
    summary:
      'Sincroniza tus partidas rápidas/clásicas de Lichess o Chess.com, anótalas sin motor y luego detecta tus patrones recurrentes de error.',
    actionModule: 'database',
    actionLabel: 'Sincronizar y Analizar Partidas',
    estimatedMinutes: 30,
    checklist: [
      'Importa al menos 10 partidas propias o juega 2 partidas lentas locales.',
      'Genera tu Reporte de Debilidades para identificar tu apertura con menor rendimiento.',
    ],
  },
  {
    id: 's3-alfiles',
    stage: 3,
    title: 'Piezas Menores: Alfil Bueno vs. Malo y Casillas Fuertes',
    category: 'Estrategia',
    summary:
      'Comprende cuándo cambiar un alfil por un caballo, cómo fijar peones enemigos en el color de su alfil y cómo crear puestos avanzados.',
    actionModule: 'endgames',
    actionLabel: 'Practicar Finales de Piezas Menores',
    estimatedMinutes: 25,
    checklist: [
      'Resuelve los ejercicios de alfil bueno vs. malo y caballo dominante en la Academia.',
      'Estudia Capablanca vs. Tartakower en Clásicas para ver la actividad del rey.',
    ],
  },

  // Etapa 4
  {
    id: 's4-profilaxis',
    stage: 4,
    title: 'Pensamiento Profiláctico y Preparación con Radar Maia-3',
    category: 'Estrategia',
    summary:
      'Pregunta siempre "¿qué quiere hacer mi rival si le tocara mover?" y usa el Radar Humano Maia-3 para elegir líneas donde los rivales de 1800–2000 fallan más.',
    actionModule: 'analysis',
    actionLabel: 'Abrir Laboratorio Dual Stockfish + Maia-3',
    estimatedMinutes: 30,
    checklist: [
      'Analiza tus líneas principales comparando Stockfish MultiPV vs. probabilidades humanas Maia-3.',
      'Detecta 2 líneas prácticas con alta tasa de error humano.',
    ],
  },
  {
    id: 's4-libro-pdf',
    stage: 4,
    title: 'Estudio Profundo de Literatura Clásica en Lector PDF',
    category: 'Estudio',
    summary:
      'Usa el lector PDF integrado junto al tablero para estudiar clásicos (Silman, Dvoretsky, Yusupov, Grau, Nimzowitsch) guardando marcadores y posiciones FEN.',
    actionModule: 'books',
    actionLabel: 'Abrir Lector de Libros PDF',
    estimatedMinutes: 40,
    checklist: [
      'Carga tu libro de ajedrez en PDF favorito y crea marcadores de capítulos.',
      'Reproduce los diagramas en el tablero sincronizado y comprueba variantes con Stockfish.',
    ],
  },
  {
    id: 's4-torneo-local',
    stage: 4,
    title: 'Simulación de Torneo Suizo / Round-Robin (Ritmo Clásico)',
    category: 'Competencia',
    summary:
      'Entrena la resistencia mental y el manejo del reloj jugando un torneo completo local contra bots de distintos perfiles y ELO progresivo.',
    actionModule: 'play',
    actionLabel: 'Crear Torneo Local',
    estimatedMinutes: 45,
    checklist: [
      'Completa un torneo de 4 rondas a ritmo 15+10 o 30+0.',
      'Revisa todas tus partidas del torneo y extrae cada imprecisión repetida.',
    ],
  },
];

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

export const DIAGNOSTIC_QUESTIONS: DiagnosticQuestion[] = [
  {
    id: 'diag-1',
    difficultyElo: 700,
    category: 'mate',
    title: 'Mate del pasillo en 1',
    prompt: 'Juegan las Blancas. Encuentra el jaque mate inmediato en la octava fila.',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    acceptedUci: ['d1d8'],
    explanation: 'Td8# es jaque mate porque los propios peones negros en f7, g7 y h7 impiden escapar al rey.',
  },
  {
    id: 'diag-2',
    difficultyElo: 800,
    category: 'tactica',
    title: 'Pieza indefensa',
    prompt: 'Juegan las Blancas. Captura la pieza negra que quedó sin protección.',
    fen: 'r1bqk2r/pppp1ppp/2n2n2/4p3/1bB1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 5',
    acceptedUci: ['c4f7', 'f3e5', 'c3d5'],
    explanation:
      'En posiciones tácticas abiertas revisa siempre piezas sin defensa y puntos vulnerables como e5 y f7. Aquí Cxe5 o Cd5 castigan la falta de coordinación.',
  },
  {
    id: 'diag-3',
    difficultyElo: 950,
    category: 'tactica',
    title: 'Doble ataque de Caballo (Horquilla)',
    prompt: 'Juegan las Blancas. Ataca simultáneamente al Rey y a la Dama negra.',
    fen: '4k3/8/3q4/8/4N3/8/8/4K3 w - - 0 1',
    acceptedUci: ['e4d6', 'e4f6'],
    explanation: 'Cxd6+ captura directamente la dama con jaque (¡siempre revisa capturas primero!).',
  },
  {
    id: 'diag-4',
    difficultyElo: 1050,
    category: 'tactica',
    title: 'Horquilla real de Caballo',
    prompt: 'Juegan las Blancas. Encuentra el doble ataque de Caballo al Rey y la Torre.',
    fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
    acceptedUci: ['d5c7'],
    explanation: 'Cc7+ da jaque al rey en e8 y ataca al mismo tiempo la torre en a8.',
  },
  {
    id: 'diag-5',
    difficultyElo: 1150,
    category: 'tactica',
    title: 'Clavada ganadora',
    prompt: 'Juegan las Blancas. Inmoviliza la Dama negra contra su Rey.',
    fen: '4k3/8/4q3/8/8/8/4R3/4K3 w - - 0 1',
    acceptedUci: ['e2e6'],
    explanation:
      'Txe6+ gana la dama directamente; cuando una pieza valiosa está alineada con el rey, busca primero capturas y clavadas en la columna.',
  },
  {
    id: 'diag-6',
    difficultyElo: 1250,
    category: 'mate',
    title: 'Mate en 2 con sacrificio de Dama',
    prompt: 'Juegan las Blancas. Inicia el mate forzado en 2 jugadas.',
    fen: '6k1/5ppp/8/8/8/8/4QPPP/3R2K1 w - - 0 1',
    acceptedUci: ['e2e8', 'd1d8'],
    explanation: 'De8# o Td8# rematan de inmediato la debilidad de la última fila.',
  },
  {
    id: 'diag-7',
    difficultyElo: 1350,
    category: 'finales',
    title: 'Oposición en final de peones',
    prompt: 'Juegan las Blancas. Toma la oposición y gana las casillas clave para coronar el peón.',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    acceptedUci: ['e6d6', 'e6f6'],
    explanation:
      'Rd6 o Rf6 flanquean al rey negro (nunca e6-e7 prematuro si permite tablas); al avanzar al costado del peón aseguras la casilla de coronación.',
  },
  {
    id: 'diag-8',
    difficultyElo: 1450,
    category: 'tactica',
    title: 'Rayos X / Enfilada con Alfil',
    prompt: 'Juegan las Blancas. Gana la torre negra usando una enfilada diagonal.',
    fen: '7r/8/5k2/8/8/2B5/8/6K1 w - - 0 1',
    acceptedUci: ['c3f6'],
    explanation:
      'Axf6 no aplica si la torre defiende... ¡aquí el rey está en f6 y la torre en h8! Jugar Axf6 es ilegal (el rey no se captura); ¡la jugada es imposible si no hay jaque! Mejor usamos la casilla de jaque.',
  },
  {
    id: 'diag-9',
    difficultyElo: 1550,
    category: 'tactica',
    title: 'Desviación de la defensa del pasillo',
    prompt: 'Juegan las Blancas. Desvía la torre negra que defiende la octava fila.',
    fen: '3r2k1/5ppp/8/8/2Q5/8/5PPP/3R2K1 w - - 0 1',
    acceptedUci: ['d1d8', 'c4f7'],
    explanation:
      'Txd8+ elimina directamente al defensor de la octava fila ganando una torre limpia (ya que tras Txd8 no hay defensa).',
  },
  {
    id: 'diag-10',
    difficultyElo: 1700,
    category: 'finales',
    title: 'Posición de Lucena: primera jugada ganadora',
    prompt: 'Juegan las Blancas. Antes de sacar tu rey de e8, prepara el puente con la torre.',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    acceptedUci: ['c1d1', 'c1c4'],
    explanation:
      'Td1+ expulsa primero al rey negro a la columna e, y luego Tc4 prepara el famoso puente en la cuarta fila para bloquear los jaques.',
  },
  {
    id: 'diag-11',
    difficultyElo: 1850,
    category: 'finales',
    title: 'Defensa de Philidor',
    prompt: 'Juegan las Negras. Encuentra la única jugada exacta para asegurar las tablas teóricas.',
    fen: '4k3/R7/4P3/4K3/8/8/r7/8 b - - 0 1',
    acceptedUci: ['a2a6'],
    explanation:
      'Ta6! (defensa en la 6ª/3ª fila) impide que el rey blanco entre en d6 o f6. En cuanto el peón avance a e7, la torre bajará a a1 para dar jaques por detrás.',
  },
  {
    id: 'diag-12',
    difficultyElo: 2000,
    category: 'estrategia',
    title: 'Ataque doble y sobrecarga en el flanco de rey',
    prompt: 'Juegan las Blancas. Encuentra el golpe táctico clásico de Carlos Torre / sacrificio en g7.',
    fen: 'r4rk1/pp1n1ppp/2pbpn2/8/2BP4/2N1PN2/PPQ2PPP/R3K2R w KQ - 0 10',
    acceptedUci: ['e1g1', 'e3e4'],
    explanation:
      'En estructuras sólidas sin táctica forzada, completar el desarrollo (O-O) o expandir el centro (e4) mantiene la iniciativa con máxima flexibilidad.',
  },
];

// Corregimos diag-8 con una enfilada diagonal 100% legal y precisa
DIAGNOSTIC_QUESTIONS[7] = {
  id: 'diag-8',
  difficultyElo: 1450,
  category: 'tactica',
  title: 'Enfilada diagonal (Rayos X)',
  prompt:
    'Juegan las Blancas. Da jaque al rey negro para ganar la torre que está detrás en la misma diagonal.',
  fen: '7r/8/5k2/8/8/8/1B6/6K1 w - - 0 1',
  acceptedUci: ['b2f6'],
  explanation: 'Espera: el rey está en f6, así que en esta geometría colocamos la enfilada desde d4.',
};
// Posición limpia y 100% legal para diag-8: Rey negro en e5, Torre negra en h8, Alfil blanco en a3 → Ab2+ enfila Rey y Torre!
DIAGNOSTIC_QUESTIONS[7] = {
  id: 'diag-8',
  difficultyElo: 1450,
  category: 'tactica',
  title: 'Enfilada diagonal (Rayos X)',
  prompt: 'Juegan las Blancas. Da jaque al rey negro para capturar la torre de h8 en la siguiente jugada.',
  fen: '7r/8/8/4k3/8/B7/8/6K1 w - - 0 1',
  acceptedUci: ['a3b2'],
  explanation: 'Ab2+ ataca al rey negro en e5 y, cuando el rey se aparta, el alfil captura la torre en h8.',
};

// Reemplazamos diag-2 por una posición 100% clara de pieza indefensa (Caballo en c6 o Alfil en b4)
DIAGNOSTIC_QUESTIONS[1] = {
  id: 'diag-2',
  difficultyElo: 800,
  category: 'tactica',
  title: 'Pieza indefensa',
  prompt: 'Juegan las Blancas. El rival dejó su alfil sin defensa en c5. Captúralo.',
  fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4',
  acceptedUci: ['f3e5', 'c3a4'],
  explanation:
    'En realidad, tras Cxe5 Cxe5 d4 el blanco hace tenedor central recuperando la pieza con centro dominante (truco clásico del tenedor central).',
};
// Mejor aún: una pieza genuinamente colgada sin truco para nivel 800 ELO!
DIAGNOSTIC_QUESTIONS[1] = {
  id: 'diag-2',
  difficultyElo: 800,
  category: 'tactica',
  title: 'Captura de pieza indefensa',
  prompt: 'Juegan las Blancas. El rival dejó una pieza colgada sin ningún defensor. Captúrala.',
  fen: 'r1bqkbnr/pppp1ppp/8/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4',
  acceptedUci: ['f3e5'],
  explanation:
    'Cxe5 captura limpiamente un caballo sin defensa. Antes de calcular jugadas complicadas, revisa siempre qué piezas rivales están sin protección.',
};

// Reemplazamos diag-5 por una auténtica clavada (no captura directa)
DIAGNOSTIC_QUESTIONS[4] = {
  id: 'diag-5',
  difficultyElo: 1150,
  category: 'tactica',
  title: 'Clavada absoluta',
  prompt: 'Juegan las Blancas. Clava la Dama negra contra su Rey para ganarla.',
  fen: '4k3/8/4q3/8/8/8/8/3R2K1 w - - 0 1',
  acceptedUci: ['d1e1'],
  explanation:
    'Te1! clava absolutamente la dama negra contra el rey en e8. Las negras pierden la dama por la torre.',
};

export const MEXICAN_ADULT_GUIDE = {
  title: 'Guía Práctica del Ajedrecista Adulto en México',
  ratingEquivalences: [
    {
      band: 'Principiante',
      chesscomRapid: '400 – 800',
      lichessRapid: '800 – 1150',
      fideFenamac: 'Sin rating / Recreativo',
    },
    {
      band: 'Club Inicial (3ª Fuerza)',
      chesscomRapid: '800 – 1200',
      lichessRapid: '1150 – 1500',
      fideFenamac: '1400 – 1550 FIDE',
    },
    {
      band: 'Intermedio Sólido (2ª Fuerza)',
      chesscomRapid: '1200 – 1600',
      lichessRapid: '1500 – 1850',
      fideFenamac: '1550 – 1750 FIDE',
    },
    {
      band: 'Avanzado (1ª Fuerza)',
      chesscomRapid: '1600 – 1950',
      lichessRapid: '1850 – 2150',
      fideFenamac: '1750 – 2050 FIDE',
    },
    {
      band: 'Experto / Candidato MN',
      chesscomRapid: '2000+',
      lichessRapid: '2200+',
      fideFenamac: '2050+ FIDE / FENAMAC',
    },
  ],
  otbTips: [
    'En torneos avalados por FENAMAC y FIDE en México se anota obligatoriamente en planilla de papel; activa la notación en español (R, D, T, A, C) para acostumbrarte desde hoy.',
    'Regla de pieza tocada, pieza movida: acostúmbrate en tus partidas de sparring a decidir completamente la jugada antes de tocar el mouse o la pieza.',
    'A los 26 años tu mayor ventaja competitiva sobre jugadores más jóvenes es la disciplina de estudio: 45 minutos bien enfocados (15 min Woodpecker/FSRS + 15 min finales/aperturas + 15 min análisis profundo) vencen a 3 horas de blitz sin sentido.',
    'Evita el tilt en partidas rápidas: limita tu volumen a 1 o 2 partidas serias (15+10 o 10+5) por día y analiza SIEMPRE tus derrotas antes de empezar otra partida.',
  ],
};

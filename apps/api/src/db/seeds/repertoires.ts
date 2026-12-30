import type { PieceColor } from '@escaque/shared';

export interface SeedRepertoireLine {
  movesSan: string[];
  comments?: Record<number, string>; // 1-indexed ply comment
  planTags?: string[];
  isMainline?: boolean;
}

export interface SeedRepertoire {
  id: string;
  name: string;
  color: PieceColor;
  description: string;
  stageMin: number;
  lines: SeedRepertoireLine[];
}

export const INITIAL_REPERTOIRES: SeedRepertoire[] = [
  {
    id: 'rep-italiana-blancas',
    name: 'Apertura Italiana (Giuoco Piano / Pianissimo)',
    color: 'white',
    description:
      'Repertorio clásico, natural y formativo con Blancas tras 1.e4. Enseña control central, desarrollo armónico y ataque sobre f7.',
    stageMin: 1,
    lines: [
      {
        movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O', 'O-O', 'Bb3'],
        comments: {
          1: 'Control directo del centro (d5 y f5) abriendo diagonales para Dama y Alfil.',
          3: 'Desarrolla el caballo atacando e5 inmediatamente.',
          5: 'El alfil apunta al punto más débil de las negras: f7.',
          7: 'Prepara d4 en el momento oportuno y crea la casilla de escape b3 para el alfil.',
          9: 'Giuoco Pianissimo: sólido y flexible. Luego maniobrarás Cbd2–Cf1–Cg3.',
          13: 'Retira preventivamente el alfil ante ...Ca5 y mantiene presión diagonal.',
        },
        planTags: ['Desarrollo armónico', 'Maniobra Cbd2-Cf1-Cg3', 'Presión en f7'],
        isMainline: true,
      },
      {
        movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Be7', 'O-O', 'O-O', 'Re1', 'd6', 'c3'],
        comments: {
          7: 'Contra la Defensa de los Dos Caballos, d3 evita complicaciones tácticas prematuras y garantiza juego posicional claro.',
          11: 'Defiende e4 y prepara Cbd2–Cf1–Cg3 más a4 para ganar espacio.',
        },
        planTags: ['Contra Dos Caballos', 'Centro sólido'],
        isMainline: true,
      },
      {
        movesSan: ['e4', 'c5', 'Nf3', 'd6', 'Bb5+', 'Bd7', 'Bxd7+', 'Qxd7', 'O-O', 'Nc6', 'c3', 'Nf6', 'Re1'],
        comments: {
          5: 'Ataque Moscú (Ab5+): solución práctica y limpia contra la Siciliana para evitar memorizar 20 jugadas de la Najdorf.',
          11: 'Prepara d4 con un centro fuerte y juego cómodo de piezas.',
        },
        planTags: ['Anti-Siciliana práctica', 'Control d4'],
        isMainline: false,
      },
      {
        movesSan: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e5', 'Nfd7', 'Bxe7', 'Qxe7', 'f4'],
        comments: {
          9: 'Gana espacio central y expulsa al caballo de f6; luego refuerzas e5 con f4 y Cf3.',
        },
        planTags: ['Contra Francesa', 'Cadena e5-d4'],
        isMainline: false,
      },
      {
        movesSan: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'Bd3', 'Nc6', 'c3', 'Nf6', 'Bf4'],
        comments: {
          5: 'Variante del Cambio contra la Caro-Kann: estructura clara, desarrollo rápido y planes sencillos de ataque en el flanco de rey.',
        },
        planTags: ['Contra Caro-Kann', 'Estructura Carlsbad'],
        isMainline: false,
      },
    ],
  },
  {
    id: 'rep-londres-blancas',
    name: 'Sistema Londres Sólido (1.d4)',
    color: 'white',
    description:
      'Esquema universal y confiable con Blancas. Ideal para adultos con poco tiempo porque tus primeras 5–6 jugadas mantienen ideas coherentes contra casi cualquier respuesta.',
    stageMin: 1,
    lines: [
      {
        movesSan: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nd2', 'c5', 'c3', 'Nc6', 'Ngf3', 'Bd6', 'Bg3'],
        comments: {
          3: 'Saca el alfil de casillas oscuras fuera de la cadena de peones ANTES de jugar e3.',
          5: 'Construye la pirámide sólida c3–d4–e3.',
          13: 'Si el rival cambia en g3, hxg3 abre la columna h para tu torre.',
        },
        planTags: ['Pirámide c3-d4-e3', 'Columna h', 'Puesto e5'],
        isMainline: true,
      },
      {
        movesSan: ['d4', 'Nf6', 'Bf4', 'g6', 'Nc3', 'd5', 'e3', 'Bg7', 'h4', 'O-O', 'Be2'],
        comments: {
          5: 'Sistema Jobava / ataque directo contra el fianchetto de rey: flexible y dinámico.',
          9: 'Fija el flanco de rey negro y prepara ataques directos si el rival juega pasivo.',
        },
        planTags: ['Contra India de Rey', 'Ataque en flanco de rey'],
        isMainline: false,
      },
    ],
  },
  {
    id: 'rep-carokann-negras',
    name: 'Defensa Caro-Kann (Contra 1.e4)',
    color: 'black',
    description:
      'Defensa sólida, lógica y muy respetada desde 1000 hasta 2700 Elo. Protege el rey, saca el alfil bueno de c8 y logra excelentes finales.',
    stageMin: 1,
    lines: [
      {
        movesSan: [
          'e4',
          'c6',
          'd4',
          'd5',
          'Nc3',
          'dxe4',
          'Nxe4',
          'Bf5',
          'Ng3',
          'Bg6',
          'h4',
          'h6',
          'Nf3',
          'Nd7',
        ],
        comments: {
          2: 'Prepara ...d5 manteniendo la diagonal abierta para el alfil de c8.',
          8: 'Variante Clásica: saca el alfil activo antes de cerrar con ...e6.',
          12: 'Crea una casilla de escape en h7 ante el avance h4-h5.',
          14: 'Desarrolla el caballo controlando f6 y preparando ...e6, ...Cgf6 y ...Ae7.',
        },
        planTags: ['Variante Clásica', 'Alfil activo en g6/h7', 'Estructura sólida'],
        isMainline: true,
      },
      {
        movesSan: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'Nf3', 'e6', 'Be2', 'c5', 'O-O', 'Nc6'],
        comments: {
          6: 'Contra el Avance (3.e5), el alfil sale felizmente a f5 antes de jugar ...e6.',
          10: 'Ruptura temática esencial contra la cadena blanca d4–e5.',
        },
        planTags: ['Contra Variante del Avance', 'Ruptura ...c5'],
        isMainline: true,
      },
      {
        movesSan: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'Bd3', 'Nc6', 'c3', 'Nf6', 'Bf4', 'Bg4'],
        comments: {
          12: 'Desarrolla activamente el alfil clavando o molestando al desarrollo blanco antes de ...e6.',
        },
        planTags: ['Contra Variante del Cambio', 'Ataque de minorías ...b5'],
        isMainline: false,
      },
    ],
  },
  {
    id: 'rep-gdd-negras',
    name: 'Gambito de Dama Declinado / Eslava (Contra 1.d4)',
    color: 'black',
    description:
      'La piedra angular del ajedrez clásico contra 1.d4. Sin debilidades estructurales y con planes claros de contrajuego central (...c5 o ...e5).',
    stageMin: 1,
    lines: [
      {
        movesSan: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3', 'h6', 'Bh4', 'b6'],
        comments: {
          4: 'Sostiene firmemente d5 y evita caer en trampas tempranas.',
          8: 'Rompe la clavada sobre el caballo de f6 y prepara el enroque.',
          14: 'Variante Tartakower: resuelve el problema del alfil de c8 desarrollándolo a b7 y preparando ...c5.',
        },
        planTags: ['Sólido en d5', 'Fianchetto ...b6-...Ab7', 'Ruptura ...c5'],
        isMainline: true,
      },
      {
        movesSan: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'c5', 'c3', 'Nc6', 'Nd2', 'Bf5'],
        comments: {
          6: 'Contra el Sistema Londres, golpea de inmediato el centro con ...c5.',
          10: 'Iguala el desarrollo sacando tu propio alfil de casillas claras antes de ...e6.',
        },
        planTags: ['Contra Sistema Londres', 'Contrajuego ...c5'],
        isMainline: true,
      },
    ],
  },
];

export interface RepertoireLocale {
  name: string;
  description: string;
  commentMap: Record<string, string>;
  tagMap: Record<string, string>;
}

export const REPERTOIRES_EN: Record<string, RepertoireLocale> = {
  'rep-italiana-blancas': {
    name: 'Italian Game (Giuoco Piano / Pianissimo)',
    description:
      'Classical, natural, and instructive White repertoire after 1.e4. Teaches central control, harmonious development, and pressure on f7.',
    commentMap: {
      'Control directo del centro (d5 y f5) abriendo diagonales para Dama y Alfil.':
        'Direct control of the center (d5 and f5), opening diagonals for the Queen and Bishop.',
      'Desarrolla el caballo atacando e5 inmediatamente.':
        'Develops the knight while immediately attacking e5.',
      'El alfil apunta al punto más débil de las negras: f7.':
        "The bishop targets Black's weakest square: f7.",
      'Prepara d4 en el momento oportuno y crea la casilla de escape b3 para el alfil.':
        'Prepares d4 at the right moment and creates the b3 retreat square for the bishop.',
      'Giuoco Pianissimo: sólido y flexible. Luego maniobrarás Cbd2–Cf1–Cg3.':
        'Giuoco Pianissimo: solid and flexible. Next comes the classic Nbd2–Nf1–Ng3 maneuver.',
      'Retira preventivamente el alfil ante ...Ca5 y mantiene presión diagonal.':
        'Preemptively tucks the bishop away from …Na5 while keeping diagonal pressure.',
      'Contra la Defensa de los Dos Caballos, d3 evita complicaciones tácticas prematuras y garantiza juego posicional claro.':
        'Against the Two Knights Defense, d3 sidesteps sharp tactical complications and secures clear positional play.',
      'Defiende e4 y prepara Cbd2–Cf1–Cg3 más a4 para ganar espacio.':
        'Defends e4 and prepares Nbd2–Nf1–Ng3 plus a4 to claim queenside space.',
      'Ataque Moscú (Ab5+): solución práctica y limpia contra la Siciliana para evitar memorizar 20 jugadas de la Najdorf.':
        'Moscow Attack (Bb5+): a clean, practical anti-Sicilian that avoids memorizing 20 moves of Najdorf theory.',
      'Prepara d4 con un centro fuerte y juego cómodo de piezas.':
        'Prepares d4 with a strong center and comfortable piece activity.',
      'Gana espacio central y expulsa al caballo de f6; luego refuerzas e5 con f4 y Cf3.':
        'Gains central space and drives the f6 knight away; reinforce e5 next with f4 and Nf3.',
      'Variante del Cambio contra la Caro-Kann: estructura clara, desarrollo rápido y planes sencillos de ataque en el flanco de rey.':
        'Exchange Variation against the Caro-Kann: clear structure, rapid development, and straightforward kingside plans.',
    },
    tagMap: {
      'Desarrollo armónico': 'Harmonious development',
      'Maniobra Cbd2-Cf1-Cg3': 'Nbd2–Nf1–Ng3 maneuver',
      'Presión en f7': 'Pressure on f7',
      'Contra Dos Caballos': 'Vs Two Knights',
      'Centro sólido': 'Solid center',
      'Anti-Siciliana práctica': 'Practical anti-Sicilian',
      'Control d4': 'd4 control',
      'Contra Francesa': 'Vs French',
      'Cadena e5-d4': 'e5–d4 chain',
      'Contra Caro-Kann': 'Vs Caro-Kann',
      'Estructura Carlsbad': 'Carlsbad structure',
    },
  },
  'rep-londres-blancas': {
    name: 'Solid London System (1.d4)',
    description:
      'Universal, reliable White setup. Ideal for busy players because your first 5–6 moves keep coherent plans against almost any reply.',
    commentMap: {
      'Saca el alfil de casillas oscuras fuera de la cadena de peones ANTES de jugar e3.':
        'Develops the dark-squared bishop outside the pawn chain BEFORE playing e3.',
      'Construye la pirámide sólida c3–d4–e3.': 'Builds the sturdy c3–d4–e3 pawn pyramid.',
      'Si el rival cambia en g3, hxg3 abre la columna h para tu torre.':
        'If Black trades on g3, hxg3 opens the h-file for your rook.',
      'Sistema Jobava / ataque directo contra el fianchetto de rey: flexible y dinámico.':
        'Jobava-style direct setup against a kingside fianchetto: flexible and dynamic.',
      'Fija el flanco de rey negro y prepara ataques directos si el rival juega pasivo.':
        "Fixes Black's kingside and prepares a direct attack against passive play.",
    },
    tagMap: {
      'Pirámide c3-d4-e3': 'c3–d4–e3 pyramid',
      'Columna h': 'Open h-file',
      'Puesto e5': 'e5 outpost',
      'Contra India de Rey': "Vs King's Indian",
      'Ataque en flanco de rey': 'Kingside attack',
    },
  },
  'rep-carokann-negras': {
    name: 'Caro-Kann Defense (Against 1.e4)',
    description:
      'Solid, logical defense respected from 1000 to 2700 Elo. Keeps the king safe, activates the light-squared c8 bishop, and reaches strong endgames.',
    commentMap: {
      'Prepara ...d5 manteniendo la diagonal abierta para el alfil de c8.':
        'Prepares …d5 while keeping the diagonal open for the c8 bishop.',
      'Variante Clásica: saca el alfil activo antes de cerrar con ...e6.':
        'Classical Variation: activates the light-squared bishop before closing with …e6.',
      'Crea una casilla de escape en h7 ante el avance h4-h5.':
        'Creates a safe retreat on h7 against White’s h4–h5 push.',
      'Desarrolla el caballo controlando f6 y preparando ...e6, ...Cgf6 y ...Ae7.':
        'Develops the knight covering f6 and prepares …e6, …Ngf6, and …Be7.',
      'Contra el Avance (3.e5), el alfil sale felizmente a f5 antes de jugar ...e6.':
        'Against the Advance (3.e5), the bishop steps cleanly out to f5 before …e6.',
      'Ruptura temática esencial contra la cadena blanca d4–e5.':
        "Essential thematic break against White's d4–e5 pawn chain.",
      'Desarrolla activamente el alfil clavando o molestando al desarrollo blanco antes de ...e6.':
        'Actively develops the bishop to pin and pressure White’s setup before …e6.',
    },
    tagMap: {
      'Variante Clásica': 'Classical Variation',
      'Alfil activo en g6/h7': 'Active bishop on g6/h7',
      'Estructura sólida': 'Solid structure',
      'Contra Variante del Avance': 'Vs Advance Variation',
      'Ruptura ...c5': '…c5 pawn break',
      'Contra Variante del Cambio': 'Vs Exchange Variation',
      'Ataque de minorías ...b5': '…b5 minority attack',
    },
  },
  'rep-gdd-negras': {
    name: "Queen's Gambit Declined / Slav (Against 1.d4)",
    description:
      'The cornerstone of classical chess against 1.d4. Zero structural weaknesses and clear central counterplay plans (…c5 or …e5).',
    commentMap: {
      'Sostiene firmemente d5 y evita caer en trampas tempranas.':
        'Firmly reinforces d5 and avoids early tactical traps.',
      'Rompe la clavada sobre el caballo de f6 y prepara el enroque.':
        'Breaks the pin on the f6 knight and prepares castling.',
      'Variante Tartakower: resuelve el problema del alfil de c8 desarrollándolo a b7 y preparando ...c5.':
        'Tartakower Variation: solves the c8 bishop by fianchettoing to b7 and preparing …c5.',
      'Contra el Sistema Londres, golpea de inmediato el centro con ...c5.':
        'Against the London System, strike immediately at the center with …c5.',
      'Iguala el desarrollo sacando tu propio alfil de casillas claras antes de ...e6.':
        'Matches development by activating your own light-squared bishop before …e6.',
    },
    tagMap: {
      'Sólido en d5': 'Solid on d5',
      'Fianchetto ...b6-...Ab7': '…b6–…Bb7 fianchetto',
      'Ruptura ...c5': '…c5 break',
      'Contra Sistema Londres': 'Vs London System',
      'Contrajuego ...c5': '…c5 counterplay',
    },
  },
};

export function localizeRepertoireMeta(
  id: string,
  name: string,
  description: string,
  lang: 'en' | 'es'
): { name: string; description: string } {
  if (lang !== 'en') return { name, description };
  const en = REPERTOIRES_EN[id];
  if (!en) return { name, description };
  return { name: en.name, description: en.description };
}

export function localizeRepertoireNodeText(
  repertoireId: string,
  comment: string,
  planTags: string[],
  lang: 'en' | 'es'
): { comment: string; planTags: string[] } {
  if (lang !== 'en') return { comment, planTags };
  const en = REPERTOIRES_EN[repertoireId];
  if (!en) return { comment, planTags };
  const seedEs = INITIAL_REPERTOIRES.find((r) => r.id === repertoireId);
  let nextComment = comment;
  if (comment === seedEs?.description || comment === seedEs?.description.replace('Elo', 'ELO')) {
    nextComment = en.description;
  } else if (en.commentMap[comment]) {
    nextComment = en.commentMap[comment];
  }
  const nextTags = planTags.map((tag) => en.tagMap[tag] ?? tag);
  return { comment: nextComment, planTags: nextTags };
}

export function localizeRepertoireFsrsCard(
  repertoireId: string,
  title: string,
  promptNote: string,
  lang: 'en' | 'es'
): { title: string; promptNote: string } {
  if (lang !== 'en') return { title, promptNote };
  const en = REPERTOIRES_EN[repertoireId];
  if (!en) return { title, promptNote };
  const seedEs = INITIAL_REPERTOIRES.find((r) => r.id === repertoireId);
  const moveMatch = title.match(/Jugada\s+(\d+)/i);
  const nextTitle = moveMatch
    ? `${en.name} · Move ${moveMatch[1]}`
    : title.replace(seedEs?.name ?? '', en.name);
  let nextPrompt = promptNote;
  if (en.commentMap[promptNote]) {
    nextPrompt = en.commentMap[promptNote];
  } else if (promptNote.startsWith('Recuerda la respuesta principal en ')) {
    nextPrompt = `Recall the main response in ${en.name}.`;
  } else if (promptNote.startsWith('Línea de ')) {
    nextPrompt = `Line from ${en.name}.`;
  }
  return { title: nextTitle, promptNote: nextPrompt };
}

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
      'Defensa sólida, lógica y muy respetada desde 1000 hasta 2700 ELO. Protege el rey, saca el alfil bueno de c8 y logra excelentes finales.',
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

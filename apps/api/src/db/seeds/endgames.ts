import type { EndgameLesson } from '@escaque/shared';

export const ENDGAME_LESSONS: EndgameLesson[] = [
  // ==================== MATES ELEMENTALES ====================
  {
    id: 'mate-dama',
    category: 'mates',
    title: 'Mate con Dama y Rey',
    difficulty: 1,
    fen: '8/8/8/4k3/8/8/2Q5/4K3 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Encierra al rey rival en el borde a distancia de salto de caballo con la Dama y acerca tu rey para rematar sin ahogar.',
    keyIdea:
      'Coloca la Dama a salto de caballo del rey enemigo hasta arrinconarlo en una banda, deja siempre dos casillas de respiro al acercar tu rey y da el beso de la muerte.',
    hints: [
      'Juega Dc4 o Df2 para restringir inmediatamente las filas y columnas del rey negro.',
      'Cuando el rey negro llegue al borde, detén la Dama en la fila/columna contigua dejando al menos 2 casillas libres para evitar ahogado.',
      'Acerca tu Rey frente al rey rival y remata con la Dama protegida por tu Rey.',
    ],
  },
  {
    id: 'mate-torre',
    category: 'mates',
    title: 'Mate con Torre y Rey',
    difficulty: 1,
    fen: '8/8/8/4k3/8/8/1R6/4K3 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Usa el método de la caja: corta al rey con la torre, acerca tu rey en oposición y empuja al borde fila por fila.',
    keyIdea:
      'Corta al rey con la torre y busca que los reyes queden frente a frente cuando te toque mover para dar jaque en la fila y hacerlo retroceder.',
    hints: [
      'Juega Tb4 o Td2 para reducir el rectángulo disponible del rey negro.',
      'Usa jugadas de espera con la torre (un paso en la misma fila) para forzar que el rey negro entre en oposición frente al tuyo.',
      'Cuando los reyes queden enfrentados, da jaque lateral con la torre para empujarlo hacia el borde.',
    ],
  },
  {
    id: 'mate-escalera',
    category: 'mates',
    title: 'Mate de la Escalera (Dos Torres)',
    difficulty: 1,
    fen: '8/8/4k3/8/8/8/R7/1R4K1 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary: 'Alterna jaques con las dos torres en filas consecutivas sin necesidad de usar tu rey.',
    keyIdea:
      'Una torre controla la fila actual y la otra da jaque en la fila siguiente; si el rey se acerca a atacar una torre, crúzala al extremo opuesto del tablero.',
    hints: [
      'Comienza con Ta5 o Tb6+ cortando filas hacia arriba.',
      'Si el rey negro amenaza capturar una torre, trasládala hasta la columna g o h manteniendo el control de su fila.',
    ],
  },
  {
    id: 'mate-dos-alfiles',
    category: 'mates',
    title: 'Mate con Dos Alfiles',
    difficulty: 2,
    fen: '8/8/4k3/8/8/8/2BB4/4K3 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Coloca ambos alfiles en diagonales adyacentes formando una barrera impenetrable y empuja al rey hacia una esquina.',
    keyIdea:
      'Los alfiles juntos lado a lado cortan una pared diagonal completa; el rey propio ayuda a empujar al rey enemigo al rincón.',
    hints: [
      'Acerca tu rey al centro (Re2–Re3) mientras mantienes los alfiles en diagonales paralelas.',
      'Una vez en el borde, usa tu rey a salto de caballo de la esquina para quitar la casilla de escape y da jaque consecutivo con ambos alfiles.',
    ],
  },
  {
    id: 'mate-pasillo-final',
    category: 'mates',
    title: 'Remate de Mate del Pasillo en Final',
    difficulty: 1,
    fen: '5rk1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary: 'Calcula cuándo el cambio de torres es forzado y cuándo una amenaza de pasillo gana material.',
    keyIdea:
      'Con Td8 el cambio es obligado y el rey blanco queda más cerca del centro si hubiera peones desequilibrados; aquí practicamos una variante con ventaja ganadora.',
    hints: ['Observa si la torre negra está clavada o atada a la defensa de la octava fila.'],
  },
  {
    id: 'mate-alfil-caballo',
    category: 'mates',
    title: 'Mate de Alfil y Caballo (Rincón Correcto)',
    difficulty: 4,
    fen: '7k/5K2/8/6B1/5N2/8/8/8 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'El mate más técnico del ajedrez: solo se puede dar mate en la esquina del mismo color que tu alfil (aquí h8 es casilla clara, mismo color que el alfil en g5).',
    keyIdea:
      'Encierra al rey en la esquina del color de tu alfil (h8/a1 para alfil de casillas claras), controla g8/h7 con caballo y alfil y da el mate final en h8.',
    hints: [
      'Mantén al rey blanco en f7/f6 para impedir que el rey negro escape por g7.',
      'Coordina el caballo hacia g6 o f6 para cubrir g8 y permitir Af6# o Ag7#.',
    ],
  },

  // ==================== FINALES DE PEONES ====================
  {
    id: 'peon-oposicion-ganar',
    category: 'peones',
    title: 'Oposición Directa: Ganar con Rey delante del Peón',
    difficulty: 1,
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Cuando tu rey está delante de tu peón en la 6ª fila, ganas sin importar a quién le toque mover.',
    keyIdea:
      'No avances el peón prematuramente a e6; mueve el rey a d6 o f6 para rodear al rey rival y controlar e7 y e8.',
    hints: [
      'Juega Rd6 o Rf6 (nunca e6 todavía si el rival pudiera tomar oposición).',
      'Una vez que tu rey alcance d7 o f7, el peón corona imparablemente.',
    ],
  },
  {
    id: 'peon-oposicion-defender',
    category: 'peones',
    title: 'Oposición Defensiva: Sostener las Tablas',
    difficulty: 1,
    fen: '8/8/8/4k3/4p3/8/4K3/8 w - - 0 1',
    playerColor: 'white',
    goal: 'draw',
    summary:
      'Aprende a defender un final con peón de menos manteniéndote siempre delante del peón y tomando la oposición.',
    keyIdea:
      'Retrocede en línea recta (Re2–Re1) y cuando el rey negro avance a d4 o f4, responde poniéndote justo enfrente (Rd2 o Rf2).',
    hints: [
      'Juega Re3 o Rd2 manteniendo el control frontal del peón.',
      'Si el peón avanza dando jaque, muévete justo delante de él; si el rey negro se pone a un lado, toma la oposición directa.',
    ],
  },
  {
    id: 'peon-regla-cuadrado',
    category: 'peones',
    title: 'La Regla del Cuadrado',
    difficulty: 1,
    fen: '7k/8/8/8/p7/8/8/4K3 w - - 0 1',
    playerColor: 'white',
    goal: 'draw',
    summary:
      'Comprueba visualmente si tu rey puede entrar en el cuadrado del peón pasado para alcanzarlo antes de que corone.',
    keyIdea:
      'Traza un cuadrado imaginario desde el peón hasta su casilla de coronación (a4-a1-d1-d4). Si tu rey logra entrar en su turno, alcanza al peón.',
    hints: [
      'Juega Rd2! entrando inmediatamente dentro del cuadrado del peón de a4.',
      'Sigue acercándote en diagonal hacia c3/b4 para capturar el peón.',
    ],
  },
  {
    id: 'peon-casillas-clave',
    category: 'peones',
    title: 'Casillas Clave con Peón en 4ª Fila',
    difficulty: 2,
    fen: '4k3/8/8/8/4P3/4K3/8/8 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Para ganar con un peón en 4ª fila, tu rey debe conquistar una de las tres casillas clave dos filas por delante (d6, e6 o f6).',
    keyIdea:
      'Avanza primero el rey (Rf4–Re5) sin empujar el peón hasta que tu rey haya ganado la oposición en la 5ª o 6ª fila.',
    hints: [
      'Juega Rf4 o Rd4 para ganar espacio y buscar la oposición en e5/d5/f5.',
      'Si el negro juega Re7, toma la oposición con Re5.',
    ],
  },
  {
    id: 'peon-torre-tablas',
    category: 'peones',
    title: 'Peón de Torre: La Fortaleza del Rincón',
    difficulty: 2,
    fen: '8/8/1k6/p7/8/8/1K6/8 w - - 0 1',
    playerColor: 'white',
    goal: 'draw',
    summary:
      'Con un peón de columna a o h, basta con llegar a la esquina (a1/b1 o h1/g1) para entablar por ahogado.',
    keyIdea:
      'No intentes ganar la oposición en el centro: corre directo a la esquina a1/b1 y oscila entre a1 y b1.',
    hints: [
      'Juega Ra2 o Ra1 y mantente pegado a la esquina.',
      'Si el negro encierra tu rey en a1 con Rb3 y a3, simplemente juega Rb1 y prepárate para ahogado.',
    ],
  },
  {
    id: 'peon-triangulacion',
    category: 'peones',
    title: 'Triangulación para Ganar el Tiempo (Zugzwang)',
    difficulty: 3,
    fen: '8/8/3k4/3p4/3P4/2K5/8/8 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Cede el turno al rival describiendo un triángulo con tu rey para colocarlo en zugzwang y capturar su peón.',
    keyIdea:
      'No vayas directo a donde el rival puede imitarte; usa tres casillas (ej. Rd3–Rc3–Rd2–Rc2) para volver a la misma posición tocándole mover al negro.',
    hints: [
      'Observa qué casillas defienden ambos peones y busca entrar por c5 o e5.',
      'Usa el triángulo con el rey blanco para obligar al rey negro a abandonar la defensa de d5.',
    ],
  },
  {
    id: 'peon-pasado-alejado',
    category: 'peones',
    title: 'El Peón Pasado Alejado como Señuelo',
    difficulty: 2,
    fen: '8/5pp1/8/6k1/P7/8/5PP1/6K1 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Usa tu peón alejado en la columna a para distraer al rey enemigo mientras tu rey devora los peones del flanco de rey.',
    keyIdea:
      'Empuja el peón de a para forzar al rey negro a cruzar todo el tablero, luego invade con tu rey en el flanco de rey.',
    hints: [
      'Avanza a5–a6 obligando al rey negro a correr hacia el flanco de dama.',
      'En cuanto el rey negro abandone sus peones de f7 y g7, marcha con tu rey hacia f5/g6.',
    ],
  },
  {
    id: 'peon-ruptura-3v3',
    category: 'peones',
    title: 'Ruptura Clásica de 3 contra 3',
    difficulty: 3,
    fen: '8/5ppp/8/5PPP/8/8/1k6/6K1 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Sacrifica dos peones para que el tercero corone imparablemente fuera del cuadrado del rey enemigo.',
    keyIdea:
      'La jugada g6! rompe la cadena; si fxg6 sigue f6! y si hxg6 sigue h6!, garantizando un peón imparable.',
    hints: [
      'El peón central de los tres (g5) es la llave: juega g6!.',
      'Tras la captura negra, sacrifica el peón del lado opuesto al que capturó el negro para abrir paso al tercero.',
    ],
  },

  // ==================== FINALES DE TORRES ====================
  {
    id: 'torre-lucena',
    category: 'torres',
    title: 'Posición de Lucena (Construir el Puente)',
    difficulty: 2,
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'El final de torres ganador más importante de la historia. Saca tu rey y bloquea los jaques verticales con la torre en la 4ª fila.',
    keyIdea:
      '1. Td1+ (aleja al rey negro) 2. Tc4! (la cuarta fila para el puente) y cuando tu rey salga y reciba jaques, cruza la torre a b4.',
    hints: [
      'Primero corta al rey negro una columna más lejos jugando Td1+ o Tc4 directamente si ya está cortado.',
      'Lleva tu torre a la 4ª fila (Tc4) para preparar el escudo cuando el rey salga por a7–a6–b5.',
    ],
  },
  {
    id: 'torre-philidor',
    category: 'torres',
    title: 'Posición de Philidor (Defensa en 3ª Fila)',
    difficulty: 2,
    fen: '4k3/R7/4P3/4K3/8/8/r7/8 b - - 0 1',
    playerColor: 'black',
    goal: 'draw',
    summary: 'La técnica defensiva esencial que te salvará incontables partidas con peón de menos.',
    keyIdea:
      'Mantén tu torre en la 6ª fila (3ª del negro: Ta6!) hasta que el peón avance a e7; en ese instante baja la torre a a1 para dar jaques por la espalda.',
    hints: [
      'Juega Ta6! cortando al rey blanco para que no entre en d6 ni f6.',
      'Espera tranquilamente en la 6ª fila (Tb6, Tc6) hasta que el blanco empuje e7, momento en que bajas a Ta1! para jaques continuos.',
    ],
  },
  {
    id: 'torre-detras-peon',
    category: 'torres',
    title: 'Regla de Tarrasch: Torre Detrás del Peón Pasado',
    difficulty: 2,
    fen: '8/8/1k6/1P6/8/8/1K6/r4R2 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Las torres siempre pertenecen detrás de los peones pasados (propios o ajenos) para ganar movilidad con cada avance.',
    keyIdea: 'Coloca tu torre detrás del peón o corta al rey enemigo mientras activas tu propio rey.',
    hints: ['No dejes tu torre pasiva delante del peón; busca actividad inmediata y apoya con el rey.'],
  },
  {
    id: 'torre-corte-columna',
    category: 'torres',
    title: 'Cortar al Rey Enemigo por Columna',
    difficulty: 2,
    fen: '8/2k5/8/4P3/4K3/8/8/R6r w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Mantén al rey rival alejado del peón pasado cortándolo con la torre a dos columnas de distancia.',
    keyIdea:
      'Con Td1 o Tc1 impides que el rey negro se coloque delante del peón de e5, facilitando llegar a la posición de Lucena.',
    hints: ['Mantén al rey negro aislado en el flanco de dama antes de empujar el peón.'],
  },
  {
    id: 'torre-vancura',
    category: 'torres',
    title: 'Defensa de Vancura (Peón de Torre en 6ª)',
    difficulty: 4,
    fen: '8/R7/P5k1/8/8/8/r7/6K1 b - - 0 1',
    playerColor: 'black',
    goal: 'draw',
    summary:
      'Cuando el peón enemigo es de torre (a6) y tu rey está lejos, ataca lateralmente el peón desde la 6ª fila con tu torre.',
    keyIdea:
      'Coloca tu torre en f6 (ataque lateral constante a a6) con tu rey en g7/h7. Si el rey blanco intenta acercarse al peón, da jaques laterales.',
    hints: [
      'Lleva la torre negra a f6 vía Ta5–Tf5–Tf6 o Ta3–Tf3–Tf6 para atacar lateralmente a6.',
      'Mantén tu rey seguro en g7/h7 sin obstruir la 6ª fila.',
    ],
  },
  {
    id: 'torre-activa-peones',
    category: 'torres',
    title: 'Actividad de Torre y Rey en Final Equilibrado',
    difficulty: 3,
    fen: '6k1/5ppp/8/8/1r6/5P2/1R3PPP/6K1 w - - 0 1',
    playerColor: 'white',
    goal: 'draw',
    summary:
      'Aprende a mantener la iniciativa en finales simétricos activando el rey hacia el centro y evitando estructuras pasivas.',
    keyIdea: 'Tras Txb4 las tablas son triviales, o mantén la torre activa en columnas abiertas.',
    hints: ['Evalúa si simplificar o activar el rey primero es más seguro.'],
  },
  {
    id: 'torre-peon-7a-tablas',
    category: 'torres',
    title: 'Defensa Pasiva con Peón de Torre en 7ª',
    difficulty: 3,
    fen: 'R7/P5k1/8/8/8/8/8/r5K1 b - - 0 1',
    playerColor: 'black',
    goal: 'draw',
    summary:
      'Cuando la torre blanca está atrapada delante de su propio peón en a8, tu torre simplemente se queda en la columna a evitando que el rey blanco se acerque.',
    keyIdea:
      'Oscila con tu torre en a2–a3 o mantén al rey negro en g7–h7; si el rey blanco cruza hacia el peón, da jaques por la espalda.',
    hints: [
      'No muevas tu torre fuera de la columna a salvo para dar jaque al rey blanco si se acerca a la columna b.',
    ],
  },
  {
    id: 'torre-rey-cortado-fila',
    category: 'torres',
    title: 'Cortar al Rey por la Fila para Avanzar el Peón',
    difficulty: 2,
    fen: '8/8/8/3k4/8/3P4/3K4/R6r w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary: 'Usa el intercambio de torres o el corte táctico para impulsar un peón pasado central.',
    keyIdea:
      'Mantén tu torre activa y protege la marcha del rey y peón sin permitir jaques laterales molestos.',
    hints: ['Asegura la seguridad de tu torre primero antes de empujar d4.'],
  },

  // ==================== PIEZAS MENORES ====================
  {
    id: 'menor-alfil-bueno-malo',
    category: 'menores',
    title: 'Alfil Bueno contra Alfil Malo',
    difficulty: 3,
    fen: '8/1p3p1k/p1p1p1p1/P1P1P1P1/1P3P2/4B3/6K1/4b3 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Cuando los peones del rival están fijos en el color de su propio alfil, el tuyo domina las casillas débiles y tu rey penetra decisivamente.',
    keyIdea:
      'Ataca los peones bloqueados en casillas oscuras (como b7 o e6) y entra con tu rey hacia d4–c5 o f3–g4.',
    hints: [
      'Defiende b4 y activa tu rey hacia el centro (Rf3–Re4).',
      'Fija las debilidades negras en casillas del color de tu alfil para forzar zugzwang.',
    ],
  },
  {
    id: 'menor-alfiles-distinto-color',
    category: 'menores',
    title: 'Alfiles de Distinto Color: Fortaleza de Tablas',
    difficulty: 2,
    fen: '8/8/3k4/3p1b2/3P4/4K3/4B3/8 w - - 0 1',
    playerColor: 'white',
    goal: 'draw',
    summary:
      'Incluso con peón de menos, los alfiles de distinto color permiten bloqueos indestructibles si colocas rey y alfil en casillas del color que el rival no puede atacar.',
    keyIdea:
      'Bloquea en el color de tu alfil y mantén el control diagonal sin ceder casillas de penetración.',
    hints: ['Mantén el control de las casillas claras con tu alfil y el rey bien centralizado.'],
  },
  {
    id: 'menor-alfil-incorrecto-torre',
    category: 'menores',
    title: 'Alfil de Color Incorrecto y Peón de Torre (Tablas)',
    difficulty: 2,
    fen: '8/7k/8/7P/6K1/8/5B2/8 b - - 0 1',
    playerColor: 'black',
    goal: 'draw',
    summary:
      'Si el alfil enemigo no controla la casilla de coronación del peón de torre (aquí h8 es clara y el alfil es de oscuras), llegar a la esquina garantiza tablas.',
    keyIdea: 'Juega Rh8/Rh7 y quédate en la esquina: el blanco nunca podrá expulsarte sin ahogarte.',
    hints: ['Muévete a h8 o g7–h8 y nunca abandones la esquina.'],
  },
  {
    id: 'menor-caballo-puesto-avanzado',
    category: 'menores',
    title: 'Caballo en Casilla Fuerte vs. Alfil Malo',
    difficulty: 3,
    fen: '6k1/5p1p/4p1p1/3pP1P1/3N1P2/6K1/8/5b2 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Un caballo centralizado en una estructura cerrada de peones paraliza al alfil encerrado detrás de sus propios peones.',
    keyIdea:
      'Usa el caballo para atacar las debilidades f7/e6 mientras tu rey busca infiltrarse por h4–g5 o f3–e3–d4.',
    hints: ['Mantén tu caballo firme en d4/f4 o maniobra hacia c6/b4 si el alfil se aleja.'],
  },
  {
    id: 'menor-caballo-contra-peon',
    category: 'menores',
    title: 'Caballo Deteniendo Peón Pasado',
    difficulty: 2,
    fen: '8/8/8/8/8/4k3/2p5/2K3N1 w - - 0 1',
    playerColor: 'white',
    goal: 'draw',
    summary:
      'Aprende a frenar un peón en 7ª fila con caballo y rey coordinados (salvo peones de torre en ciertas geometrías).',
    keyIdea:
      'Aproxima el caballo para atacar la casilla de coronación o dar jaque al rey y capturar el peón.',
    hints: [
      'Juega Ch3–Cf2 o Cxc2 si el rey se aparta; busca jaques que obliguen al rey negro a soltar el peón.',
    ],
  },

  // ==================== DAMA Y FINALES PRÁCTICOS ====================
  {
    id: 'dama-vs-peon-central',
    category: 'dama',
    title: 'Dama contra Peón en 7ª (Peón Central: Ganado)',
    difficulty: 3,
    fen: '8/8/8/8/8/5Q2/3pk3/7K w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Con un peón central (d o e) o de caballo (b o g), la Dama gana forzando al rey rival a tapar su propio peón para ganar un tiempo y acercar el rey propio.',
    keyIdea:
      'Da jaques y clavadas hasta obligar al rey negro a pisar d1; en cada jugada en que el rey negro ocupa d1, acerca un paso tu rey desde h1.',
    hints: [
      'Da jaque con Dd5 o De4+ para acercar la dama y clavar/atacar d2.',
      'Cuando el rey negro se vea forzado a ir a d1, NO des jaque: acerca tu rey hacia g2–f3–e3.',
    ],
  },
  {
    id: 'dama-vs-peon-alfil-tablas',
    category: 'dama',
    title: 'Dama contra Peón de Alfil en 7ª (Tablas Teóricas)',
    difficulty: 3,
    fen: '8/8/8/8/8/4Q3/2pk4/7K b - - 0 1',
    playerColor: 'black',
    goal: 'draw',
    summary:
      'Con un peón de alfil (c o f) o de torre (a o h) en 7ª y el rey enemigo lejos, el bando débil salva tablas gracias al recurso del ahogado en la esquina.',
    keyIdea:
      'Cuando te den jaque en d2/d1, refúgiate en la esquina a1/b1 dejando el peón indefenso: si la dama captura c2, quedas ahogado.',
    hints: [
      'Acerca tu rey hacia b2/a1 (nunca bloquees c1 innecesariamente si te quitan el recurso de ahogado).',
      'Al quedar en a1/b1 con el peón en c2, amenaza coronar y ofrece el peón por ahogado.',
    ],
  },
  {
    id: 'practico-peon-mas',
    category: 'dama',
    title: 'Conversión Técnica con Peón de Más',
    difficulty: 2,
    fen: '8/5ppk/7p/8/8/5P2/4PPPP/6K1 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Crea un peón pasado usando tu mayoría de peones (4 contra 3) y activa tu rey al centro antes de definir el avance.',
    keyIdea: 'Centraliza el rey (Rf1–Re1–Rd2) y prepara la ruptura de tu mayoría en la columna e/f.',
    hints: [
      'Activa tu rey hacia el centro antes de comprometer los peones.',
      'Crea un peón pasado en el flanco donde tienes mayoría y úsalo para atar al rey negro.',
    ],
  },
  {
    id: 'practico-simplificacion',
    category: 'dama',
    title: 'Simplificación Ganadora al Final de Peones',
    difficulty: 2,
    fen: '6k1/5ppp/8/8/8/3R4/5PPP/3r2K1 w - - 0 1',
    playerColor: 'white',
    goal: 'win',
    summary:
      'Reconoce cuándo cambiar la última pieza gana instantáneamente un peón o entra en un final de peones ganado.',
    keyIdea:
      'Aquí Txd1 captura una torre indefensa; en posiciones técnicas siempre verifica si el cambio directo entra en ventaja material limpia.',
    hints: ['Verifica primero todas las capturas directas antes de mover el rey.'],
  },
  {
    id: 'practico-perpetuo',
    category: 'dama',
    title: 'Jaque Perpetuo Salvador en Final de Damas',
    difficulty: 2,
    fen: '6k1/5p1p/6p1/8/8/1q4P1/5P1P/3Q2K1 w - - 0 1',
    playerColor: 'white',
    goal: 'draw',
    summary:
      'Incluso en posiciones tensas de damas, busca simplificar o mantener la actividad de la dama en casillas centrales para no ceder iniciativa.',
    keyIdea: 'Un cambio oportuno Dxb3 o mantener la dama activa neutraliza las amenazas de peones pasados.',
    hints: ['Evalúa Dxb3 para entrar en un final de peones completamente simétrico y seguro.'],
  },
];

// Pulimos mate-pasillo-final para que sea una auténtica posición ganadora (peón blanco extra + amenaza de pasillo)
ENDGAME_LESSONS[4] = {
  id: 'mate-pasillo-final',
  category: 'mates',
  title: 'Remate de Mate del Pasillo en Final',
  difficulty: 1,
  fen: '3r2k1/5ppp/8/8/2Q5/8/5PPP/3R2K1 w - - 0 1',
  playerColor: 'white',
  goal: 'win',
  summary: 'Aprovecha la debilidad de la octava fila negra para ganar la torre o forzar mate del pasillo.',
  keyIdea:
    'Txd8+ elimina a la torre defensora porque la dama blanca controla c8 y apoya el remate, ganando material decisivo.',
  hints: [
    'Comienza capturando la torre negra en d8 con jaque.',
    'Una vez con dama de ventaja, encierra al rey negro sin ahogarlo.',
  ],
};

export interface EndgameLessonLocale {
  title: string;
  summary: string;
  keyIdea: string;
  hints: string[];
}

export const ENDGAME_LESSONS_EN: Record<string, EndgameLessonLocale> = {
  // ==================== BASIC CHECKMATES ====================
  'mate-dama': {
    title: 'Queen and King Checkmate',
    summary:
      'Herd the enemy king to the edge by keeping your Queen a knight’s jump away, then bring your king in without stalemating.',
    keyIdea:
      'Place the Queen a knight’s move away from the enemy king until it reaches the edge, always leave at least two escape squares while marching your king in, and deliver mate.',
    hints: [
      'Play Qc4 or Qf2 to immediately shrink the enemy king’s available ranks and files.',
      'Once the Black king hits the edge, park the Queen on the adjacent rank or file leaving at least 2 squares to avoid stalemate.',
      'Bring your King directly opposite the enemy king and deliver mate with the Queen supported by your King.',
    ],
  },
  'mate-torre': {
    title: 'Rook and King Checkmate',
    summary:
      'Use the box method: cut off the king with the rook, bring your king into opposition, and drive it back rank by rank.',
    keyIdea:
      'Cut off the king with the rook and aim to face the kings directly on your move so a rank check forces the enemy king backward.',
    hints: [
      'Play Rb4 or Rd2 to shrink the rectangle available to the Black king.',
      'Use a rook waiting move along the same rank to force the Black king into opposition facing yours.',
      'When the kings stand face to face, deliver a side check with the rook to push the king toward the edge.',
    ],
  },
  'mate-escalera': {
    title: 'Ladder Checkmate (Two Rooks)',
    summary: 'Alternate checks with both rooks on consecutive ranks without needing your king.',
    keyIdea:
      'One rook seals the current rank while the other checks on the next rank; if the king approaches a rook, swing it to the opposite side of the board.',
    hints: [
      'Start with Ra5 or Rb6+ cutting off ranks upward.',
      'If the Black king threatens to capture a rook, slide it across to the g- or h-file while maintaining rank control.',
    ],
  },
  'mate-dos-alfiles': {
    title: 'Two Bishops Checkmate',
    summary:
      'Place both bishops on adjacent diagonals to build an impenetrable wall and herd the enemy king into a corner.',
    keyIdea:
      'Side-by-side bishops slice an entire diagonal barrier across the board while your king helps drive the enemy king into the corner.',
    hints: [
      'Bring your king toward the center (Ke2–Ke3) while keeping both bishops on parallel diagonals.',
      'Once on the edge, place your king a knight’s jump from the corner to take away the escape square and deliver consecutive bishop checks.',
    ],
  },
  'mate-pasillo-final': {
    title: 'Back-Rank Endgame Finish',
    summary: 'Exploit Black’s weak eighth rank to win the rook or force a back-rank checkmate.',
    keyIdea:
      'Rxd8+ eliminates the defending rook because the White queen covers c8 and supports the finish, winning decisive material.',
    hints: [
      'Begin by capturing the Black rook on d8 with check.',
      'Once a full queen ahead, box in the Black king carefully without allowing stalemate.',
    ],
  },
  'mate-alfil-caballo': {
    title: 'Bishop and Knight Checkmate (Right Corner)',
    summary:
      'The most technical basic mate in chess: checkmate is only possible in a corner matching your bishop’s color (here h8 is light, matching the g5 bishop).',
    keyIdea:
      'Confine the king to the corner matching your bishop’s color (h8/a1 for a light-squared bishop), cover g8/h7 with knight and bishop, and deliver mate on h8.',
    hints: [
      'Keep the White king on f7/f6 so the Black king cannot escape via g7.',
      'Coordinate the knight toward g6 or f6 to cover g8 and set up Bf6# or Bg7#.',
    ],
  },

  // ==================== PAWN ENDGAMES ====================
  'peon-oposicion-ganar': {
    title: 'Direct Opposition: Winning with King Ahead of the Pawn',
    summary:
      'When your king stands in front of your pawn on the 6th rank, you win regardless of whose turn it is.',
    keyIdea:
      'Do not push e6 prematurely; step the king to d6 or f6 to outflank the enemy king and control e7 and e8.',
    hints: [
      'Play Kd6 or Kf6 (avoid pushing e6 early while Black can take the opposition).',
      'Once your king reaches d7 or f7, the pawn promotes smoothly.',
    ],
  },
  'peon-oposicion-defender': {
    title: 'Defensive Opposition: Holding the Draw',
    summary:
      'Learn to defend a pawn-down endgame by staying directly in front of the pawn and taking the opposition.',
    keyIdea:
      'Retreat straight back (Ke2–Ke1), and whenever the Black king steps to d4 or f4, meet it directly opposite on d2 or f2.',
    hints: [
      'Play Ke3 or Kd2 to stay squarely in front of the pawn.',
      'If the pawn checks you, step directly in front of it; if the Black king steps aside, take direct opposition.',
    ],
  },
  'peon-regla-cuadrado': {
    title: 'The Rule of the Square',
    summary:
      'Visually check whether your king can step inside the passed pawn’s square to catch it before promotion.',
    keyIdea:
      'Draw an imaginary square from the pawn to its queening square (a4–a1–d1–d4). If your king enters on its turn, it catches the pawn.',
    hints: [
      'Play Kd2! stepping straight inside the square of the a4 pawn.',
      'Keep closing diagonally toward c3/b4 to capture the pawn.',
    ],
  },
  'peon-casillas-clave': {
    title: 'Key Squares with a 4th-Rank Pawn',
    summary:
      'To win with a pawn on the 4th rank, your king must conquer one of the three key squares two ranks ahead (d6, e6, or f6).',
    keyIdea:
      'Advance your king first (Kf4–Ke5) without pushing the pawn until your king has won the opposition on the 5th or 6th rank.',
    hints: [
      'Play Kf4 or Kd4 to gain space and fight for opposition on e5/d5/f5.',
      'If Black plays Ke7, seize the opposition with Ke5.',
    ],
  },
  'peon-torre-tablas': {
    title: 'Rook Pawn: The Corner Fortress',
    summary:
      'Against an a- or h-file pawn, simply reaching the corner (a1/b1 or h1/g1) guarantees a draw by stalemate.',
    keyIdea:
      'Do not fight for central opposition: run straight to a1/b1 and shuttle between those two squares.',
    hints: [
      'Play Ka2 or Ka1 and stay glued to the corner.',
      'If Black traps your king on a1 with Kb3 and a3, simply play Kb1 and wait for stalemate.',
    ],
  },
  'peon-triangulacion': {
    title: 'Triangulation to Win the Tempo (Zugzwang)',
    summary:
      'Lose a move by tracing a triangle with your king to put the opponent in zugzwang and win their pawn.',
    keyIdea:
      'Avoid moving straight where Black can mirror you; use three squares (e.g. Kd3–Kc3–Kd2–Kc2) to reach the exact same position with Black to move.',
    hints: [
      'Identify the squares defending both pawns and aim to invade via c5 or e5.',
      'Use a king triangle to force the Black king off the defense of d5.',
    ],
  },
  'peon-pasado-alejado': {
    title: 'The Outside Passed Pawn Decoy',
    summary: 'Use your distant a-pawn to pull the enemy king away while your king raids the kingside pawns.',
    keyIdea:
      'Push the a-pawn to force Black’s king across the entire board, then invade on the kingside with your own king.',
    hints: [
      'Push a5–a6 to force the Black king to chase toward the queenside.',
      'As soon as the Black king leaves f7 and g7 behind, march your king to f5/g6.',
    ],
  },
  'peon-ruptura-3v3': {
    title: 'Classic 3-vs-3 Pawn Breakthrough',
    summary: 'Sacrifice two pawns so the third promotes unstoppably outside the enemy king’s square.',
    keyIdea:
      'g6! cracks the chain; after fxg6 play f6!, and after hxg6 play h6!, guaranteeing an unstoppable passer.',
    hints: [
      'The center pawn of the trio (g5) is the key: play g6!.',
      'After Black captures, sacrifice the opposite wing pawn to clear the promotion path for the third.',
    ],
  },

  // ==================== ROOK ENDGAMES ====================
  'torre-lucena': {
    title: 'Lucena Position (Building the Bridge)',
    summary:
      'The single most important winning rook endgame in chess. Step your king out and shield vertical checks from the 4th rank.',
    keyIdea:
      '1. Rd1+ (cuts the Black king off) 2. Rc4! (prepares the 4th-rank bridge), then shield checks by swinging the rook to b4.',
    hints: [
      'First cut the Black king one file further away with Rd1+, or play Rc4 directly if it is already cut off.',
      'Bring your rook to the 4th rank (Rc4) to prepare the shield when your king steps out via a7–a6–b5.',
    ],
  },
  'torre-philidor': {
    title: 'Philidor Position (3rd-Rank Defense)',
    summary: 'The essential defensive technique that saves countless pawn-down rook endgames.',
    keyIdea:
      'Keep your rook on the 6th rank (Black’s 3rd: Ra6!) until the pawn pushes to e7; the instant it advances, drop to a1 for checking from behind.',
    hints: [
      'Play Ra6! cutting off the White king from entering d6 or f6.',
      'Wait calmly on the 6th rank (Rb6, Rc6) until White pushes e7, then drop to Ra1! for perpetual checks from behind.',
    ],
  },
  'torre-detras-peon': {
    title: 'Tarrasch Rule: Rook Behind the Passed Pawn',
    summary:
      'Rooks belong behind passed pawns (yours or your opponent’s) so their mobility grows with every step forward.',
    keyIdea: 'Place your rook behind the pawn or cut off the enemy king while activating your own king.',
    hints: [
      'Never leave your rook passive in front of the pawn; seek immediate activity and support with your king.',
    ],
  },
  'torre-corte-columna': {
    title: 'Cutting Off the Enemy King Along a File',
    summary:
      'Keep the opposing king away from your passed pawn by cutting it off two files away with your rook.',
    keyIdea:
      'With Rd1 or Rc1 you prevent the Black king from stepping in front of the e5 pawn, paving an easy road to Lucena.',
    hints: ['Keep the Black king stranded on the queenside before pushing your pawn.'],
  },
  'torre-vancura': {
    title: 'Vancura Defense (Rook Pawn on the 6th)',
    summary:
      'Against an a6 rook pawn with a distant king, harass the pawn laterally from the 6th rank with your rook.',
    keyIdea:
      'Station your rook on f6 (constant side attack on a6) with your king on g7/h7. If the White king approaches the pawn, deliver side checks.',
    hints: [
      'Swing the Black rook to f6 via Ra5–Rf5–Rf6 or Ra3–Rf3–Rf6 to pressure a6 laterally.',
      'Keep your king safe on g7/h7 without blocking the 6th rank.',
    ],
  },
  'torre-activa-peones': {
    title: 'Rook and King Activity in a Balanced Endgame',
    summary:
      'Learn to keep the initiative in symmetrical rook endgames by centralizing your king and avoiding passive structures.',
    keyIdea: 'After Rxb4 the draw is effortless, or keep your rook active on open files.',
    hints: ['Compare whether simplifying right away or activating your king first is safer.'],
  },
  'torre-peon-7a-tablas': {
    title: 'Passive Defense Against a 7th-Rank Rook Pawn',
    summary:
      'When White’s rook is trapped in front of its own pawn on a8, simply keep your rook on the a-file so the White king cannot approach.',
    keyIdea:
      'Shuttle your rook along a2–a3 while keeping your king on g7–h7; if the White king walks over, check it from behind.',
    hints: [
      'Do not leave the a-file with your rook unless checking the White king as it approaches the b-file.',
    ],
  },
  'torre-rey-cortado-fila': {
    title: 'Cutting Off Along a Rank to Advance the Pawn',
    summary: 'Use a rook trade or tactical cut-off to shepherd a central passed pawn home.',
    keyIdea: 'Keep your rook active and shield the march of king and pawn against annoying side checks.',
    hints: ['Ensure your rook’s safety first before pushing d4.'],
  },

  // ==================== MINOR PIECES ====================
  'menor-alfil-bueno-malo': {
    title: 'Good Bishop vs. Bad Bishop',
    summary:
      'When the opponent’s pawns are fixed on their bishop’s color, yours dominates the weak squares and your king breaks through decisively.',
    keyIdea:
      'Target the pawns frozen on dark squares (such as b7 or e6) and invade with your king via d4–c5 or f3–g4.',
    hints: [
      'Protect b4 and activate your king toward the center (Kf3–Ke4).',
      'Fix Black’s targets on your bishop’s color to force zugzwang.',
    ],
  },
  'menor-alfiles-distinto-color': {
    title: 'Opposite-Colored Bishops: Fortress Draw',
    summary:
      'Even a pawn down, opposite-colored bishops build unbreakable blockades when king and bishop control squares the enemy bishop can never touch.',
    keyIdea:
      'Blockade on your bishop’s square color and hold the key diagonals without conceding entry squares.',
    hints: ['Hold the light squares firmly with your bishop while keeping your king centralized.'],
  },
  'menor-alfil-incorrecto-torre': {
    title: 'Wrong-Colored Bishop and Rook Pawn (Draw)',
    summary:
      'When the enemy bishop does not control the rook pawn’s queening square (h8 is light; White’s bishop is dark-squared), reaching the corner draws instantly.',
    keyIdea: 'Play Kh8/Kh7 and stay in the corner: White can never drive you out without stalemating you.',
    hints: ['Head to h8 or g7–h8 and never leave the corner.'],
  },
  'menor-caballo-puesto-avanzado': {
    title: 'Outpost Knight vs. Bad Bishop',
    summary:
      'A centralized knight in a locked pawn structure paralyzes a bishop entombed behind its own pawns.',
    keyIdea: 'Use the knight to pressure f7/e6 while your king infiltrates via h4–g5 or f3–e3–d4.',
    hints: ['Anchor your knight on d4/f4 or reroute toward c6/b4 if the bishop wanders off.'],
  },
  'menor-caballo-contra-peon': {
    title: 'Knight Stopping a Passed Pawn',
    summary:
      'Learn to halt a 7th-rank pawn with coordinated knight and king (except specific rook-pawn geometries).',
    keyIdea: 'Bring the knight close to control the promotion square or check the king to scoop up the pawn.',
    hints: [
      'Play Nh3–Nf2 or Nxc2 if the king drifts away; look for checks that force the Black king off the pawn.',
    ],
  },

  // ==================== QUEEN & PRACTICAL ENDGAMES ====================
  'dama-vs-peon-central': {
    title: 'Queen vs. 7th-Rank Pawn (Central Pawn: Winning)',
    summary:
      'Against a central (d/e) or knight (b/g) pawn, the Queen wins by forcing the enemy king in front of its own pawn to gain a tempo and march your king closer.',
    keyIdea:
      'Use checks and pins to force the Black king onto d1; every time it steps to d1, bring your king one square closer from h1.',
    hints: [
      'Check with Qd5 or Qe4+ to bring the queen in and pin or attack d2.',
      'When the Black king is forced onto d1, do NOT check — walk your king closer toward g2–f3–e3.',
    ],
  },
  'dama-vs-peon-alfil-tablas': {
    title: 'Queen vs. 7th-Rank Bishop Pawn (Theoretical Draw)',
    summary:
      'With a bishop (c/f) or rook (a/h) pawn on the 7th and the enemy king far away, the defender saves a draw via a corner stalemate motif.',
    keyIdea:
      'When checked on d2/d1, tuck your king into the a1/b1 corner leaving the pawn undefended: if the queen takes c2, it is stalemate.',
    hints: [
      'Step your king toward b2/a1 (avoid blocking c1 when doing so forfeits the stalemate resource).',
      'From a1/b1 with the pawn on c2, threaten promotion and offer the pawn for stalemate.',
    ],
  },
  'practico-peon-mas': {
    title: 'Technical Conversion Up a Pawn',
    summary:
      'Create a passed pawn with your 4-on-3 pawn majority and centralize your king before committing the pawns.',
    keyIdea: 'Centralize the king (Kf1–Ke1–Kd2) and prepare the majority break along the e/f-files.',
    hints: [
      'Activate your king toward the center before pushing your pawns.',
      'Create a passed pawn on the wing where you hold the majority and use it to tie down the Black king.',
    ],
  },
  'practico-simplificacion': {
    title: 'Winning Simplification into a Pawn Endgame',
    summary:
      'Spot when trading the last piece immediately wins a pawn or enters a trivially won pawn endgame.',
    keyIdea:
      'Here Rxd1 captures an undefended rook; in technical positions always check forcing captures first before moving the king.',
    hints: ['Check every direct capture first before making a quiet king move.'],
  },
  'practico-perpetuo': {
    title: 'Saving Perpetual & Simplification in a Queen Endgame',
    summary:
      'Even in sharp queen endgames, look for timely trades or central queen activity to neutralize enemy passed pawns.',
    keyIdea: 'A well-timed Qxb3 trade or central queen control shuts down any counterplay.',
    hints: ['Evaluate Qxb3 to enter a completely symmetrical, risk-free pawn endgame.'],
  },
};

export function localizeEndgameLesson(lesson: EndgameLesson, lang: 'en' | 'es'): EndgameLesson {
  if (lang !== 'en') return lesson;
  const en = ENDGAME_LESSONS_EN[lesson.id];
  if (!en) return lesson;
  return {
    ...lesson,
    title: en.title,
    summary: en.summary,
    keyIdea: en.keyIdea,
    hints: en.hints,
  };
}

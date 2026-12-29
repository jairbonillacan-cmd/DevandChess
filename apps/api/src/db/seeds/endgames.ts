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

import { ALPHA_VERSION, type LocaleData } from './content';

export const LOCALE_ES: LocaleData = {
  heroAlt:
    'Estudio de análisis de DevandChess mostrando partidas en pestañas, Stockfish 19, Lc0 y Maia-3 en paralelo',
  boardLabels: {
    onebit: { label: '1-Bit Retro', shortLabel: '1-Bit' },
    grain: { label: 'Grano Editorial', shortLabel: 'Grano' },
    pocket: { label: 'Pocket LCD', shortLabel: 'Pocket' },
    rosedither: { label: 'Rosa Dither', shortLabel: 'Rosa' },
    engraving: { label: 'Grabado 1925', shortLabel: 'Grabado' },
    risograph: { label: 'Risografía', shortLabel: 'Riso' },
    blueprint: { label: 'Plano Técnico', shortLabel: 'Blueprint' },
    phosphor: { label: 'Fósforo CRT', shortLabel: 'CRT' },
    bauhaus: { label: 'Retícula Bauhaus', shortLabel: 'Bauhaus' },
    tatami: { label: 'Tatami Kyoto', shortLabel: 'Tatami' },
    hielo: { label: 'Hielo Azul', shortLabel: 'Hielo' },
    oliva: { label: 'Oliva Torneo', shortLabel: 'Oliva' },
    cerezo: { label: 'Cerezo Clásico', shortLabel: 'Cerezo' },
    nogal: { label: 'Nogal', shortLabel: 'Nogal' },
    esmeralda: { label: 'Esmeralda', shortLabel: 'Esmeralda' },
    lino: { label: 'Lino Editorial', shortLabel: 'Lino' },
    indigo: { label: 'Índigo', shortLabel: 'Índigo' },
    obsidiana: { label: 'Obsidiana', shortLabel: 'Obsidiana' },
    piedra: { label: 'Piedra', shortLabel: 'Piedra' },
    pizarra: { label: 'Pizarra', shortLabel: 'Pizarra' },
    marmol: { label: 'Mármol', shortLabel: 'Mármol' },
    caoba: { label: 'Caoba', shortLabel: 'Caoba' },
    grafito: { label: 'Grafito', shortLabel: 'Grafito' },
    oceano: { label: 'Océano', shortLabel: 'Océano' },
    cobre: { label: 'Cobre', shortLabel: 'Cobre' },
    bosque: { label: 'Bosque', shortLabel: 'Bosque' },
    arena: { label: 'Arena', shortLabel: 'Arena' },
    terracota: { label: 'Terracota', shortLabel: 'Terracota' },
  },
  presetLabels: {
    'stardust-1bit': 'Stardust 1-Bit',
    'pocket-1989': 'Pocket 1989',
    'print-grain': 'Grano Editorial',
    'rose-press': 'Rosa Press',
    'cyan-blueprint': 'Plano Técnico',
    'monograph-1925': 'Libro 1925',
    'nordic-ice': 'Hielo Nórdico',
    'tournament-classic': 'Clásico de Torneo',
    'warm-walnut': 'Nogal Cálido',
    'midnight-studio': 'Estudio Nocturno',
    'editorial-linen': 'Lino Editorial',
    'royal-indigo': 'Índigo Real',
  },
  positionMeta: {
    italian: { label: 'Apertura Italiana', eco: 'C50 · Giuoco Piano', bestMove: '4. c3 Cf6' },
    najdorf: { label: 'Siciliana Najdorf', eco: 'B90 · Variante Najdorf', bestMove: '6. Ae3 e5' },
    lucena: { label: 'Final de Lucena', eco: 'Final de Torres', bestMove: '1. Td1+ Re7' },
  },
  trainingItems: [
    {
      title: '50,000 problemas tácticos locales',
      meta: 'DuckDB Parquet',
      detail: 'Filtra por banda de Elo y motivo táctico sin conexión con consultas inmediatas.',
    },
    {
      title: 'Ciclos Woodpecker y repaso FSRS',
      meta: 'Repetición espaciada',
      detail:
        'Convierte errores de tus propias partidas en ejercicios programados por dificultad de recuerdo.',
    },
    {
      title: '32 finales esenciales',
      meta: 'Técnica guiada',
      detail: 'Practica Lucena, Philidor, oposición y finales de torres con retroalimentación precisa.',
    },
    {
      title: 'Sparring calibrado por nivel',
      meta: 'Maia-3 · 600–2600 Elo',
      detail:
        'Juega partidas que se sienten como rivales reales de club con entrenador anti-blunder opcional.',
    },
  ],
  architectureSpecs: [
    { label: 'Aplicación de escritorio', value: 'Nativa en Windows (WebView2 con Electrobun)' },
    { label: 'Motores de análisis', value: 'Stockfish 19, Lc0 DirectML GPU y Maia-3 ONNX' },
    { label: 'Almacenamiento local', value: 'SQLite WAL + DuckDB sobre Apache Parquet' },
    { label: 'Escáner de libros PDF', value: 'Reconocimiento offline ONNX de diagramas a FEN' },
    { label: 'Torneos en vivo', value: 'Rondas oficiales abiertas directo en pestañas de análisis' },
    { label: 'Telemetría y cuenta', value: 'Ninguna. Archivos locales, código abierto bajo licencia MIT' },
  ],
  captures: [
    {
      alt: 'Estudio multi-pestaña de DevandChess con explorador de aperturas embebido y anotaciones NAG',
      title: 'Análisis multi-pestaña y explorador',
      caption:
        'Compara motores, consulta frecuencias de Maestros y Lichess y anota variantes con símbolos NAG exportables.',
    },
    {
      alt: 'Estudio de personalización de tableros y piezas de DevandChess con conjuntos curados y SVG locales',
      title: 'Estudio de tableros y piezas',
      caption:
        'Alterna entre 12 conjuntos de un clic, 28 tableros (incluyendo 1-bit dither, grabado, risografía y blueprint), 20 sets SVG locales y 19 temas claro y oscuro.',
    },
  ],
  quickStartLabels: [
    '1. Clonar el repositorio',
    '2. Instalar dependencias, motores locales y compilar',
    '3. Abrir DevandChess en Windows',
  ],
  sfPv: '4. c3 Cf6 5. d3 d6 6. O-O',
  lc0Pv: '4. O-O Cf6 5. d3 d6 6. c3',
  copy: {
    metaTitle: 'DevandChess · Estudio de ajedrez local (Alpha temprana)',
    metaDescription:
      'Un estudio de ajedrez local y sereno para Windows. Analiza en paralelo con Stockfish 19, Lc0 y Maia-3, personaliza tu tablero sin conexión y conserva cada partida en tu equipo.',
    skipToContent: 'Saltar al contenido',
    nav: {
      ariaLabel: 'Navegación principal',
      features: 'Funciones',
      customize: 'Personalizar',
      changelog: 'Cambios',
      alphaBadge: 'alpha',
      themeButtonLabel: 'Cambiar entre 19 paletas de color',
      themePopoverTitle: '19 paletas de color',
      schemeDark: 'Oscuro',
      schemeLight: 'Claro',
      schemeSystem: 'Sistema',
      switchToLight: 'Cambiar a modo claro',
      switchToDark: 'Cambiar a modo oscuro',
      githubLabel: 'GitHub',
      langLabel: 'Idioma de la interfaz',
    },
    hero: {
      releaseMeta: `Alpha temprana · ${ALPHA_VERSION} · Windows`,
      title: 'Un estudio de ajedrez local y sereno.',
      lead: 'Analiza en paralelo con Stockfish 19, Lc0 y Maia-3, personaliza tu tablero sin conexión y conserva cada partida en tu equipo.',
      primaryCta: 'Probar la Alpha',
      secondaryCta: 'Ver en GitHub',
      splitToggleLabel: 'Más opciones de instalación',
      splitSetup: 'Guía de instalación (PowerShell)',
      splitSource: 'Código fuente en GitHub',
      splitChangelog: 'Ver cambios de la Alpha',
      windowCaption: `DevandChess · ${ALPHA_VERSION}`,
    },
    customizer: {
      title: 'Tu tablero, tus reglas.',
      desc: 'Elige un conjunto curado o combina 28 superficies de tablero — incluyendo 1-bit dither, grano editorial, grabado en cobre, risografía, plano técnico y fósforo CRT — con 20 sets de piezas SVG locales.',
      presetsLabel: 'Conjuntos de un clic',
      presetsHint: 'Ediciones gráficas originales y estilos clásicos de torneo',
      boardsLabel: '28 temas de tablero',
      piecesLabel: '20 sets de piezas SVG locales',
      positionLabel: 'Posición de ejemplo',
      coordsLabel: 'Coordenadas',
      flipLabel: 'Voltear tablero',
      bestPrefix: 'Mejor',
      selectedSquare: (sq) => `Casilla ${sq}`,
      clickSquareHint: 'Haz clic en una casilla para marcarla',
      categories: {
        all: 'Todos',
        artisan: 'Originales',
        classic: 'Clásico',
        wood: 'Madera',
        modern: 'Moderno',
        soft: 'Suave',
      },
    },
    chapters: {
      sectionTitle: 'Pensado para estudiar sin distracciones.',
      sectionDesc:
        'Todo vive en un solo espacio de escritorio local, sin pestañas de navegador, cuentas en la nube ni paneles saturados.',
      c1Title: 'Análisis profundo sin ruido',
      c1Body:
        'Abre varias líneas o partidas en pestañas persistentes y compara cálculo táctico, evaluación posicional en GPU y probabilidad humana sobre el mismo tablero.',
      c1Points: [
        {
          lead: 'Tres motores en paralelo.',
          text: 'Stockfish 19 para táctica exacta, Lc0 DirectML para comprensión posicional y Maia-3 para respuestas humanas reales.',
        },
        {
          lead: 'Explorador de Maestros y Lichess embebido.',
          text: 'Consulta frecuencias, barras de Blancas/Tablas/Negras y Elo promedio sin salir del tablero de análisis.',
        },
        {
          lead: 'Anotaciones PGN y símbolos NAG.',
          text: 'Importa PGN o FEN, edita posiciones, agrega glifos NAG y comentarios y copia el PGN limpio en un clic.',
        },
      ],
      c1Tabs: ['Italiana · C50', 'Torre vs. Lasker', 'Revisión rápida'],
      c1ExplorerTitle: 'Explorador Maestros · C50 Giuoco Piano',
      c1GamesCount: '151,765 partidas',
      c1NagPrefix: 'Anotación',
      c2Title: 'Entrenamiento deliberado sin conexión',
      c2Body:
        'Entrena táctica, repetición espaciada, finales y sparring de estilo humano directamente desde bases locales en tu disco.',
      c2Points: [
        {
          lead: 'Filtrado táctico instantáneo.',
          text: '50,000 problemas guardados en Apache Parquet y consultados localmente con DuckDB en milisegundos.',
        },
        {
          lead: 'Ciclos Woodpecker y repaso FSRS.',
          text: 'Repite bloques de patrones y repasa errores de tus propias partidas con intervalos adaptativos.',
        },
        {
          lead: 'Finales y sparring calibrado.',
          text: 'Practica 32 finales esenciales o juega partidas completas contra Maia-3 desde nivel de club hasta maestro.',
        },
      ],
      c3Title: 'Privado, nativo y de código abierto',
      c3Body:
        'Construido como aplicación nativa de escritorio para Windows sobre archivos locales, modelos neuronales offline y código transparente.',
      c3Points: [
        {
          lead: 'Ventana nativa en Windows.',
          text: 'Corre sobre Edge WebView2 mediante Electrobun con arranque rápido y bajo consumo de memoria.',
        },
        {
          lead: 'Escáner de diagramas PDF offline.',
          text: 'Recorta diagramas de libros de ajedrez o pega capturas para convertirlos a FEN localmente con ONNX.',
        },
        {
          lead: 'Torneos en vivo directo al análisis.',
          text: 'Sigue rondas oficiales y envía cualquier partida a una nueva pestaña de análisis con un clic.',
        },
      ],
    },
    preview: {
      title: 'Dentro de la Alpha temprana.',
      desc: 'Capturas sin editar de la aplicación de escritorio en Windows ejecutándose en local.',
    },
    changelog: {
      title: 'Alpha temprana y próximos pasos.',
      desc: 'DevandChess está en desarrollo temprano activo. Esto es lo que funciona hoy y lo que estamos construyendo.',
      currentHeading: ALPHA_VERSION,
      currentMeta: 'Alpha temprana actual',
      currentSummary:
        'La primera alpha pública se centra en el análisis local, el entrenamiento offline y una personalización de tablero sin fricción en Windows.',
      currentItems: [
        'Estudio de análisis multi-pestaña con Stockfish 19, Lc0 DirectML GPU y Maia-3 en paralelo',
        'Explorador embebido de Maestros y Lichess, símbolos NAG, comentarios y editor de posiciones',
        '20 sets de piezas SVG locales (incl. 1-Bit Ink, Pixel, Bauhaus y Monografía), 28 tableros (10 ediciones gráficas con textura + 18 calibrados), 12 conjuntos y 19 paletas Claro/Oscuro',
        '50,000 problemas locales con DuckDB Parquet, ciclos Woodpecker, repaso FSRS y 32 finales esenciales',
        'Escáner offline ONNX de diagramas PDF y torneos en vivo con apertura directa en pestañas de análisis',
        'Interfaz bilingüe en inglés y español en la aplicación de escritorio y el sitio web',
      ],
      roadmapHeading: 'En la hoja de ruta Alpha',
      roadmapMeta: 'Próximamente',
      roadmapSummary: 'Prioridades guiadas por pruebas reales antes de dar el paso hacia una versión beta.',
      roadmapItems: [
        {
          title: 'Instaladores precompilados para Windows',
          detail: 'Instaladores firmados y actualizaciones integradas sin necesidad de usar la terminal.',
        },
        {
          title: 'Soporte para macOS y Linux',
          detail: 'Empaquetado nativo de escritorio y scripts de motores locales para Apple Silicon y Linux.',
        },
        {
          title: 'Flujos avanzados de repertorios PGN',
          detail: 'Importación multi-capítulo, detección de huecos en el repertorio y exportación más rica.',
        },
        {
          title: 'Comentarios de la comunidad y estabilidad',
          detail: 'Corrección de casos borde con motores y pulido continuo junto a los primeros usuarios.',
        },
      ],
    },
    modal: {
      title: `Probar DevandChess (${ALPHA_VERSION})`,
      subtitle:
        'DevandChess está en Alpha temprana. Los instaladores llegarán pronto; por ahora puedes compilarlo y abrirlo localmente desde el código fuente.',
      requirementsLabel: 'Requisitos',
      requirementsText:
        'Windows 10 u 11 (64 bits), Git y Bun. Los comandos funcionan en Windows PowerShell estándar.',
      copy: 'Copiar',
      copied: 'Copiado',
      copyFailed: 'Error',
      copyToast: 'Comando de PowerShell copiado',
      viewSource: 'Ver código fuente en GitHub',
      close: 'Cerrar',
      closeAria: 'Cerrar diálogo de instalación',
    },
    footer: {
      status: `Alpha temprana (${ALPHA_VERSION})`,
      license: 'Licencia MIT',
      github: 'GitHub',
      changelog: 'Cambios',
      install: 'Instalar',
    },
    toasts: {
      themeApplied: (label) => `Paleta ${label} aplicada`,
      presetApplied: (label) => `Conjunto ${label} aplicado`,
    },
  },
};

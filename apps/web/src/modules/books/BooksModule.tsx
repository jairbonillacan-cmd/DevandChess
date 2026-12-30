import { type BookBookmark, type BookRecord, spanishToSan } from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Crop,
  FlipVertical2,
  Microscope,
  RotateCcw,
  ScanSearch,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-solid';
import type * as PdfJsTypes from 'pdfjs-dist';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardHighlight, ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuAsyncButton,
  DuBadge,
  DuHoldButton,
  DuIconSwapButton,
  DuMatrixThinking,
  DuModal,
  DuPrettyChoice,
  DuPrettyDetails,
  DuPrettySelect,
  DuRollingNumber,
  DuSkeletonReveal,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { type CropRect, extractTilesFromSource, loadImageFileToElement } from '../../lib/pdfCrop';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, showToast } from '../../store/appStore';

type PdfJsModule = typeof PdfJsTypes;

let pdfjsModulePromise: Promise<PdfJsModule> | null = null;

function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfjsModulePromise) {
    pdfjsModulePromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjsLib, workerMod]) => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
      return pdfjsLib;
    });
  }
  return pdfjsModulePromise;
}

type BookWithUrl = BookRecord;

interface VisionDiagramResult {
  fen: string;
  piecePlacement?: string;
  valid?: boolean;
  warnings?: string[];
  avgConfidence: number;
  lowConfidenceSquares?: Array<{ square: string; predicted: string; confidence: number }>;
  inferenceMs?: number;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const GRID_LINES = [1, 2, 3, 4, 5, 6, 7] as const;

function flipFenSideToMove(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 2) return fen;
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  return parts.join(' ');
}

export function BooksModule() {
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let pdfDoc: PdfJsTypes.PDFDocumentProxy | null = null;
  let activeRenderTask: PdfJsTypes.RenderTask | null = null;
  let pdfCanvasEl: HTMLCanvasElement | undefined;
  let pasteCanvasEl: HTMLCanvasElement | undefined;
  let pdfFileInputEl: HTMLInputElement | undefined;
  let booksAbort: AbortController | null = null;
  let visionAbort: AbortController | null = null;
  let visionCardEl: HTMLElement | undefined;
  let snippetInputEl: HTMLInputElement | undefined;

  const [loadingBooks, setLoadingBooks] = createSignal(true);
  const [books, setBooks] = createSignal<BookWithUrl[]>([]);
  const [selectedBook, setSelectedBook] = createSignal<BookWithUrl | null>(null);
  const [pendingDeleteBook, setPendingDeleteBook] = createSignal<{
    book: BookWithUrl;
    origin: HTMLElement | null;
  } | null>(null);
  const [bookmarks, setBookmarks] = createSignal<BookBookmark[]>([]);
  const [uploading, setUploading] = createSignal(false);

  const [stageMode, setStageMode] = createSignal<'pdf' | 'clipboard'>('pdf');
  const [pageNum, setPageNum] = createSignal(1);
  const [numPages, setNumPages] = createSignal(0);
  const [scale, setScale] = createSignal(1.2);
  const [pdfError, setPdfError] = createSignal('');
  const [pdfLoading, setPdfLoading] = createSignal(false);
  const [clipboardReady, setClipboardReady] = createSignal(false);

  const [cropMode, setCropMode] = createSignal(false);
  const [cropRect, setCropRect] = createSignal<CropRect | null>(null);
  const [dragging, setDragging] = createSignal(false);
  const [dragOrigin, setDragOrigin] = createSignal<{ x: number; y: number } | null>(null);
  const [scanning, setScanning] = createSignal(false);
  const [scanPerspective, setScanPerspective] = createSignal<'white' | 'black'>('white');
  const [scanSideToMove, setScanSideToMove] = createSignal<'w' | 'b'>('w');
  const [visionResult, setVisionResult] = createSignal<VisionDiagramResult | null>(null);
  const [lastTilesB64, setLastTilesB64] = createSignal<string | null>(null);

  const [fen, setFen] = createSignal(START_FEN);
  const [orientation, setOrientation] = createSignal<'white' | 'black'>('white');
  const [snippetInput, setSnippetInput] = createSignal('');
  const [bmLabel, setBmLabel] = createSignal('');
  const [bmNote, setBmNote] = createSignal('');

  const activeCanvas = () => (stageMode() === 'clipboard' ? pasteCanvasEl : pdfCanvasEl);

  const loadBooks = async () => {
    booksAbort?.abort();
    const ac = new AbortController();
    booksAbort = ac;
    try {
      const res = await apiRequest<{ books: BookWithUrl[] }>('/api/books', { signal: ac.signal });
      if (disposed || ac.signal.aborted) return;
      setBooks(res.books);
      if (!selectedBook() && res.books[0]) {
        setSelectedBook(res.books[0]);
        setPageNum(res.books[0].currentPage || 1);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore initial error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingBooks(false);
    }
  };

  onMount(() => {
    void loadBooks();

    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handlePastedBlob(blob);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);

    onCleanup(() => {
      disposed = true;
      window.removeEventListener('paste', onPaste);
      booksAbort?.abort();
      visionAbort?.abort();
      try {
        activeRenderTask?.cancel();
      } catch {
        // ignore cancellation error
      }
      activeRenderTask = null;
      if (pdfDoc) {
        void pdfDoc.loadingTask.destroy();
        pdfDoc = null;
      }
      if (pdfCanvasEl) {
        pdfCanvasEl.width = 0;
        pdfCanvasEl.height = 0;
      }
      if (pasteCanvasEl) {
        pasteCanvasEl.width = 0;
        pasteCanvasEl.height = 0;
      }
      setLastTilesB64(null);
    });
  });

  const handlePastedBlob = async (blob: Blob) => {
    try {
      const img = await loadImageFileToElement(blob);
      if (disposed) return;
      setStageMode('clipboard');
      setClipboardReady(true);
      setCropMode(true);
      setVisionResult(null);

      await new Promise((r) => requestAnimationFrame(r));
      const canvas = pasteCanvasEl;
      if (disposed || !canvas) return;
      const maxDim = 680;
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(64, Math.round(img.width * ratio));
      canvas.height = Math.max(64, Math.round(img.height * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const side = Math.min(canvas.width, canvas.height);
      setCropRect({
        x: Math.round((canvas.width - side) / 2),
        y: Math.round((canvas.height - side) / 2),
        width: side,
        height: side,
      });
      showToast(
        tr(
          'Screenshot pasted. Align the 8×8 grid and click Scan to FEN.',
          'Captura pegada. Ajusta la rejilla 8×8 y pulsa Escanear a FEN.'
        ),
        'ok'
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not load pasted image.', 'No se pudo cargar la captura.'),
        'err'
      );
    }
  };

  createEffect(() => {
    const book = selectedBook();
    if (!book) {
      setNumPages(0);
      return;
    }

    const ac = new AbortController();
    let loadingTask: PdfJsTypes.PDFDocumentLoadingTask | null = null;
    setPdfError('');
    setPdfLoading(true);

    void apiRequest<{ bookmarks: BookBookmark[] }>(`/api/books/${book.id}/bookmarks`, {
      signal: ac.signal,
    })
      .then((res) => {
        if (!ac.signal.aborted && !disposed) setBookmarks(res.bookmarks);
      })
      .catch(() => {});

    const docUrl = book.url || `/api/books/${book.id}/file`;
    void loadPdfJs()
      .then((pdfjsLib) => {
        if (ac.signal.aborted) return;
        loadingTask = pdfjsLib.getDocument({ url: docUrl });
        return loadingTask.promise.then((doc) => {
          if (ac.signal.aborted) {
            void doc.loadingTask.destroy();
            return;
          }
          if (pdfDoc) void pdfDoc.loadingTask.destroy();
          pdfDoc = doc;
          setNumPages(doc.numPages);
          const target = Math.min(doc.numPages, Math.max(1, book.currentPage || 1));
          setPageNum(target);
          if (book.totalPages !== doc.numPages) {
            void api.patch(`/api/books/${book.id}`, { totalPages: doc.numPages });
          }
        });
      })
      .catch((err) => {
        if (!ac.signal.aborted) {
          setPdfError(
            err instanceof Error ? err.message : tr('Could not open PDF file.', 'No se pudo abrir el PDF.')
          );
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setPdfLoading(false);
      });

    onCleanup(() => {
      ac.abort();
      try {
        activeRenderTask?.cancel();
      } catch {
        // ignore
      }
      activeRenderTask = null;
      if (loadingTask) {
        void loadingTask.destroy();
        loadingTask = null;
      }
      if (pdfDoc) {
        void pdfDoc.loadingTask.destroy();
        pdfDoc = null;
      }
    });
  });

  createEffect(() => {
    const p = pageNum();
    const total = numPages();
    const sc = scale();
    const book = selectedBook();
    const mode = stageMode();

    if (mode !== 'pdf' || !pdfDoc || !pdfCanvasEl || p < 1 || p > total) return;

    let cancelled = false;
    setCropRect(null);

    try {
      activeRenderTask?.cancel();
    } catch {
      // ignore
    }
    activeRenderTask = null;

    void pdfDoc.getPage(p).then((page) => {
      if (cancelled || !pdfCanvasEl) return;
      const viewport = page.getViewport({ scale: sc });
      pdfCanvasEl.width = viewport.width;
      pdfCanvasEl.height = viewport.height;
      const ctx = pdfCanvasEl.getContext('2d');
      if (!ctx) return;
      const task = page.render({ canvasContext: ctx, viewport, canvas: pdfCanvasEl });
      activeRenderTask = task;
      void task.promise.catch(() => {
        // ignore RenderingCancelledException on fast page turns
      });
    });

    if (book) {
      void api.patch(`/api/books/${book.id}`, { currentPage: p });
    }

    onCleanup(() => {
      cancelled = true;
      try {
        activeRenderTask?.cancel();
      } catch {
        // ignore
      }
      activeRenderTask = null;
    });
  });

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const created = await api.post<BookWithUrl>('/api/books/upload', form);
      if (disposed) return;
      await loadBooks();
      setStageMode('pdf');
      setSelectedBook(created);
      showToast(tr(`Added “${created.title}” to library.`, `Libro “${created.title}” añadido.`), 'ok');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not upload PDF.', 'Error subiendo PDF.'),
        'err'
      );
    } finally {
      if (!disposed) setUploading(false);
    }
  };

  const getCanvasPoint = (e: PointerEvent, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(canvas.width, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(canvas.height, (e.clientY - rect.top) * scaleY)),
    };
  };

  const onCropPointerDown = (e: PointerEvent) => {
    if (!cropMode()) return;
    const canvas = activeCanvas();
    if (!canvas) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e, canvas);
    setDragOrigin(pt);
    setDragging(true);
    setCropRect({ x: pt.x, y: pt.y, width: 1, height: 1 });
  };

  const onCropPointerMove = (e: PointerEvent) => {
    if (!dragging() || !dragOrigin()) return;
    const canvas = activeCanvas();
    if (!canvas) return;
    const origin = dragOrigin()!;
    const pt = getCanvasPoint(e, canvas);
    setCropRect({
      x: Math.min(origin.x, pt.x),
      y: Math.min(origin.y, pt.y),
      width: Math.abs(pt.x - origin.x),
      height: Math.abs(pt.y - origin.y),
    });
  };

  const onCropPointerUp = () => {
    if (!dragging()) return;
    setDragging(false);
    const r = cropRect();
    if (r && (r.width < 24 || r.height < 24)) {
      setCropRect(null);
    }
  };

  const sendTilesToVision = async (
    tilesBase64: string,
    perspective: 'white' | 'black',
    sideToMove: 'w' | 'b'
  ): Promise<boolean> => {
    visionAbort?.abort();
    const ac = new AbortController();
    visionAbort = ac;
    setScanning(true);
    try {
      const res = await apiRequest<VisionDiagramResult>('/api/vision/diagram-to-fen', {
        method: 'POST',
        signal: ac.signal,
        body: JSON.stringify({
          tilesGrayscaleBase64: tilesBase64,
          perspective,
          sideToMove,
          flipped: perspective === 'black',
          turn: sideToMove,
          castling: '-',
          bookId: selectedBook()?.id,
        }),
      });
      if (disposed || ac.signal.aborted) return false;
      setVisionResult(res);
      setFen(res.fen);
      setOrientation(perspective);
      playChessSound('correct', soundOn());
      queueMicrotask(() => triggerSpringPop(visionCardEl));
      const pct = (res.avgConfidence * 100).toFixed(1);
      showToast(
        tr(
          `Diagram recognized (${pct}% confidence${res.inferenceMs ? ` · ${res.inferenceMs} ms` : ''})`,
          `Diagrama reconocido (${pct}% confianza${res.inferenceMs ? ` · ${res.inferenceMs} ms` : ''})`
        ),
        'ok'
      );
      return true;
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(
          err instanceof Error
            ? err.message
            : tr('Diagram recognition failed.', 'Error reconociendo el diagrama.'),
          'err'
        );
      }
      return false;
    } finally {
      if (!disposed && !ac.signal.aborted) setScanning(false);
    }
  };

  const runDiagramScan = async (): Promise<boolean> => {
    const canvas = activeCanvas();
    const rect = cropRect();
    if (!canvas || !rect || rect.width < 24 || rect.height < 24) {
      showToast(
        tr('Drag a box over the chess diagram first.', 'Arrastra un rectángulo sobre el diagrama primero.'),
        'info'
      );
      return false;
    }
    try {
      const { tilesGrayscaleBase64 } = extractTilesFromSource(canvas, rect);
      setLastTilesB64(tilesGrayscaleBase64);
      return await sendTilesToVision(tilesGrayscaleBase64, scanPerspective(), scanSideToMove());
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not process crop.', 'Error procesando recorte.'),
        'err'
      );
      return false;
    }
  };

  const flipScannedPerspective = async () => {
    const next: 'white' | 'black' = scanPerspective() === 'white' ? 'black' : 'white';
    setScanPerspective(next);
    setOrientation(next);
    const cached = lastTilesB64();
    if (cached) {
      await sendTilesToVision(cached, next, scanSideToMove());
    }
  };

  const toggleScannedTurn = () => {
    const next: 'w' | 'b' = scanSideToMove() === 'w' ? 'b' : 'w';
    setScanSideToMove(next);
    setFen((prev) => flipFenSideToMove(prev));
  };

  const pasteFromClipboardButton = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          await handlePastedBlob(blob);
          return;
        }
      }
      showToast(
        tr(
          'No image in clipboard. Copy a board screenshot and press Ctrl+V.',
          'No hay imagen en el portapapeles. Usa Ctrl+V tras capturar un tablero.'
        ),
        'info'
      );
    } catch {
      showToast(
        tr(
          'Press Ctrl+V directly on this screen to paste a board screenshot.',
          'Pulsa Ctrl+V para pegar una captura.'
        ),
        'info'
      );
    }
  };

  const loadSnippetToBoard = () => {
    const raw = snippetInput().trim();
    if (!raw) {
      triggerErrorShake(snippetInputEl);
      snippetInputEl?.focus();
      return;
    }
    try {
      const c = new Chess(raw);
      setFen(c.fen());
      setVisionResult(null);
      showToast(tr('FEN loaded on board.', 'FEN cargada en el tablero.'), 'ok');
      return;
    } catch {
      // try PGN moves
    }
    try {
      const tokens = raw
        .replace(/\{[^}]*\}/g, ' ')
        .replace(/\d+\.\.\.|\d+\./g, ' ')
        .split(/\s+/)
        .filter(Boolean);
      const c = new Chess();
      let applied = 0;
      for (const tok of tokens) {
        const clean = tok.replace(/[!?]+$/g, '');
        const mv = c.move(clean) ?? c.move(spanishToSan(clean));
        if (mv) applied++;
      }
      if (applied > 0) {
        setFen(c.fen());
        setVisionResult(null);
        showToast(tr(`Loaded ${applied} moves.`, `${applied} jugadas cargadas.`), 'ok');
      } else {
        triggerErrorShake(snippetInputEl);
        showToast(tr('No valid chess moves found.', 'No se reconocieron jugadas válidas.'), 'err');
      }
    } catch {
      triggerErrorShake(snippetInputEl);
      showToast(tr('Could not parse FEN/PGN snippet.', 'No se pudo interpretar el fragmento.'), 'err');
    }
  };

  const saveBookmark = async (): Promise<boolean> => {
    const book = selectedBook();
    if (!book) return false;
    await api.post(`/api/books/${book.id}/bookmarks`, {
      page: pageNum(),
      label: bmLabel().trim() || `${tr('Page', 'Página')} ${pageNum()}`,
      fen: fen(),
      note: bmNote().trim(),
    });
    setBmLabel('');
    setBmNote('');
    const res = await api.get<{ bookmarks: BookBookmark[] }>(`/api/books/${book.id}/bookmarks`);
    if (!disposed) setBookmarks(res.bookmarks);
    showToast(tr('Bookmark saved.', 'Marcador guardado.'), 'ok');
    return true;
  };

  const bookSelectOptions = createMemo(() =>
    books().map((b) => ({
      value: b.id,
      label: b.title,
      badge: `${b.totalPages || '?'} ${tr('p.', 'pág.')}`,
    }))
  );

  const perspectiveOptions = createMemo(() => [
    { id: 'white' as const, label: tr('White bottom', 'Blancas abajo') },
    { id: 'black' as const, label: tr('Black bottom', 'Negras abajo') },
  ]);

  const sideToMoveOptions = createMemo(() => [
    { id: 'w' as const, label: tr('White to move', 'Juegan Blancas') },
    { id: 'b' as const, label: tr('Black to move', 'Juegan Negras') },
  ]);

  const lowConfHighlights = createMemo<BoardHighlight[]>(() =>
    (visionResult()?.lowConfidenceSquares ?? []).map((sq) => ({
      square: sq.square,
      brush: 'yellow' as const,
    }))
  );

  const cropBoxStyle = createMemo(() => {
    const r = cropRect();
    const canvas = activeCanvas();
    if (!r || !canvas || canvas.width === 0 || canvas.height === 0) return null;
    return {
      left: `${(r.x / canvas.width) * 100}%`,
      top: `${(r.y / canvas.height) * 100}%`,
      width: `${(r.width / canvas.width) * 100}%`,
      height: `${(r.height / canvas.height) * 100}%`,
    };
  });

  const hasLoadedStage = () => Boolean(selectedBook()) || clipboardReady() || books().length > 0;

  return (
    <div class="space-y-3">
      {/* Always-mounted file picker so empty-state Upload PDF works even when top toolbar is hidden */}
      <input
        ref={pdfFileInputEl}
        type="file"
        accept="application/pdf"
        class="hidden"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          if (f) void handleUpload(f);
          e.currentTarget.value = '';
        }}
      />

      {/* Calm Tonal Toolbar — hidden on clean empty state to eliminate duplicate Upload/Paste buttons */}
      <Show when={hasLoadedStage()}>
        <div class="content-box surface-container-low" style={{ padding: '10px 12px', gap: '8px' }}>
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="flex flex-wrap items-center gap-2">
              <Show when={books().length > 0}>
                <DuPrettySelect
                  compact
                  searchable={books().length > 4}
                  ariaLabel={tr('Select PDF book', 'Seleccionar libro PDF')}
                  placeholder={tr('Choose PDF book…', 'Elegir libro PDF…')}
                  value={selectedBook()?.id ?? ''}
                  onChange={(id) => {
                    const found = books().find((b) => b.id === id) ?? null;
                    setStageMode('pdf');
                    setSelectedBook(found);
                  }}
                  options={bookSelectOptions()}
                />
              </Show>

              <button
                type="button"
                disabled={uploading()}
                onClick={() => pdfFileInputEl?.click()}
                class={`dc-tool-btn dc-tool-btn--tonal ${uploading() ? 'anim-shimmer-sweep' : ''}`}
              >
                <Upload class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{uploading() ? tr('Uploading…', 'Subiendo…') : tr('Upload PDF', 'Cargar PDF')}</span>
              </button>

              <button
                type="button"
                onClick={() => void pasteFromClipboardButton()}
                class="dc-tool-btn dc-tool-btn--tonal"
                title={tr('Paste any board screenshot with Ctrl+V', 'Pega cualquier captura con Ctrl+V')}
              >
                <ClipboardPaste class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Paste (Ctrl+V)', 'Pegar (Ctrl+V)')}</span>
              </button>

              <button
                type="button"
                aria-pressed={cropMode() ? 'true' : 'false'}
                onClick={() => setCropMode((v) => !v)}
                class="dc-filter-pill gap-1.5"
                style={{ 'block-size': '30px' }}
              >
                <Crop class="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {cropMode() ? tr('8×8 crop on', 'Recorte 8×8 activo') : tr('Crop diagram', 'Recortar')}
                </span>
              </button>

              <Show when={selectedBook()}>
                {(book) => (
                  <button
                    type="button"
                    onClick={(e) => setPendingDeleteBook({ book: book(), origin: e.currentTarget })}
                    class="dc-tool-btn dc-tool-btn--icon hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)]"
                    title={tr('Delete book', 'Eliminar libro')}
                    aria-label={tr('Delete book', 'Eliminar libro')}
                  >
                    <Trash2 class="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </Show>
            </div>

            <Show when={stageMode() === 'pdf' && selectedBook() && numPages() > 0}>
              <div class="flex items-center gap-1 tabular-nums">
                <button
                  type="button"
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  class="dc-tool-btn dc-tool-btn--icon"
                  aria-label={tr('Previous page', 'Página anterior')}
                >
                  <ChevronLeft class="h-4 w-4" aria-hidden="true" />
                </button>
                <DuBadge tone="neutral" size="xs" mono>
                  <DuRollingNumber value={pageNum()} /> / {numPages()}
                </DuBadge>
                <button
                  type="button"
                  onClick={() => setPageNum((p) => Math.min(numPages(), p + 1))}
                  class="dc-tool-btn dc-tool-btn--icon"
                  aria-label={tr('Next page', 'Página siguiente')}
                >
                  <ChevronRight class="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setScale((s) => Math.max(0.65, Number((s - 0.15).toFixed(2))))}
                  class="ml-1 dc-tool-btn dc-tool-btn--icon"
                  aria-label={tr('Zoom out', 'Reducir zoom')}
                >
                  <ZoomOut class="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setScale((s) => Math.min(2.4, Number((s + 0.15).toFixed(2))))}
                  class="dc-tool-btn dc-tool-btn--icon"
                  aria-label={tr('Zoom in', 'Ampliar zoom')}
                >
                  <ZoomIn class="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </Show>

            <Show when={stageMode() === 'clipboard'}>
              <button
                type="button"
                onClick={() => {
                  setStageMode('pdf');
                  setCropRect(null);
                }}
                class="dc-tool-btn"
                style={{ color: 'var(--accent)' }}
              >
                {tr('Back to PDF', 'Volver al PDF')}
              </button>
            </Show>
          </div>
        </div>
      </Show>

      {/* 8×8 Crop Action Bar */}
      <Show when={cropMode()}>
        <div
          class="dc-row-card flex flex-wrap items-center justify-between gap-2.5"
          data-active="true"
          style={{ padding: '10px 14px' }}
        >
          <div class="text-[12.5px] text-[var(--text-primary)]">
            {tr(
              'Drag over the chess diagram to align the 8×8 grid, then scan to FEN.',
              'Arrastra sobre el diagrama para alinear la rejilla 8×8 y escanea a FEN.'
            )}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <DuPrettyChoice
              compact
              ariaLabel={tr('Diagram perspective', 'Perspectiva del diagrama')}
              value={scanPerspective()}
              onChange={setScanPerspective}
              options={perspectiveOptions()}
            />

            <DuPrettyChoice
              compact
              ariaLabel={tr('Side to move', 'Turno inicial')}
              value={scanSideToMove()}
              onChange={setScanSideToMove}
              options={sideToMoveOptions()}
            />

            <DuAsyncButton
              compact
              disabled={!cropRect()}
              label={tr('Scan to FEN', 'Escanear a FEN')}
              loadingLabel={tr('Scanning 64 squares…', 'Reconociendo 64 casillas…')}
              successLabel={tr('Recognized', 'Reconocido')}
              icon={() => <ScanSearch class="h-3.5 w-3.5" aria-hidden="true" />}
              onAction={runDiagramScan}
              class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
            />
          </div>
        </div>
      </Show>

      <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* PDF / Clipboard Stage — flush with the chessboard on clean empty state */}
        <section
          class="content-box surface-container-low items-center justify-center min-h-[520px] max-h-[700px] overflow-auto xl:col-span-7"
          style={{ padding: '16px' }}
        >
          <DuSkeletonReveal
            loading={loadingBooks() && !selectedBook() && !clipboardReady()}
            variant="card"
            rows={5}
            class="w-full my-auto"
          >
            <Show
              when={stageMode() === 'clipboard' && clipboardReady()}
              fallback={
                <Show
                  when={selectedBook()}
                  fallback={
                    <div class="my-auto mx-auto flex w-full max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
                      <div class="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                        <BookOpen class="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div class="text-[14px] font-semibold text-[var(--text-primary)]">
                        {tr('No PDF loaded', 'Sin libro PDF cargado')}
                      </div>
                      <p class="text-[12.5px] text-[var(--text-secondary)] m-0 leading-relaxed">
                        {tr(
                          'Upload a PDF chess book or press Ctrl+V with a board screenshot to recognize diagrams offline.',
                          'Carga un libro PDF o pulsa Ctrl+V con la captura de un tablero para reconocer diagramas offline.'
                        )}
                      </p>
                      <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={uploading()}
                          onClick={() => pdfFileInputEl?.click()}
                          class={`style-7 slim rounded primary-container on-primary-container-text anim-ripple ${
                            uploading() ? 'anim-shimmer-sweep' : ''
                          }`}
                          style={{ 'min-block-size': '34px' }}
                        >
                          <Upload class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {uploading() ? tr('Uploading…', 'Subiendo…') : tr('Upload PDF', 'Cargar PDF')}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void pasteFromClipboardButton()}
                          class="dc-tool-btn dc-tool-btn--tonal"
                          style={{ 'block-size': '34px', padding: '0 12px' }}
                        >
                          <ClipboardPaste class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tr('Paste screenshot', 'Pegar captura')}</span>
                        </button>
                      </div>
                    </div>
                  }
                >
                  <Show
                    when={!pdfError()}
                    fallback={
                      <div class="my-auto text-[13px] font-medium" style={{ color: 'var(--state-danger)' }}>
                        {pdfError()}
                      </div>
                    }
                  >
                    <Show when={pdfLoading()}>
                      <div class="my-auto space-y-3 py-8">
                        <DuMatrixThinking label={tr('Opening PDF…', 'Abriendo PDF…')} />
                        <DuSkeletonReveal variant="lines" rows={4} />
                      </div>
                    </Show>
                    <div
                      class={`relative inline-block select-none ${cropMode() ? 'cursor-crosshair' : ''}`}
                      onPointerDown={onCropPointerDown}
                      onPointerMove={onCropPointerMove}
                      onPointerUp={onCropPointerUp}
                    >
                      <canvas ref={pdfCanvasEl} class="block max-w-full rounded-[10px] shadow-sm" />

                      <Show when={cropMode() && cropBoxStyle()}>
                        {(st) => (
                          <div
                            class="pointer-events-none absolute border-2"
                            style={{
                              ...st(),
                              'border-color': 'var(--accent)',
                              background: 'color-mix(in oklab, var(--accent) 12%, transparent)',
                            }}
                          >
                            <For each={GRID_LINES}>
                              {(idx) => (
                                <>
                                  <div
                                    class="absolute inset-y-0"
                                    style={{
                                      left: `${(idx / 8) * 100}%`,
                                      'border-left': '1px solid var(--accent)',
                                      opacity: 0.7,
                                    }}
                                  />
                                  <div
                                    class="absolute inset-x-0"
                                    style={{
                                      top: `${(idx / 8) * 100}%`,
                                      'border-top': '1px solid var(--accent)',
                                      opacity: 0.7,
                                    }}
                                  />
                                </>
                              )}
                            </For>
                          </div>
                        )}
                      </Show>
                    </div>
                  </Show>
                </Show>
              }
            >
              <div
                class={`relative inline-block select-none ${cropMode() ? 'cursor-crosshair' : ''}`}
                onPointerDown={onCropPointerDown}
                onPointerMove={onCropPointerMove}
                onPointerUp={onCropPointerUp}
              >
                <canvas ref={pasteCanvasEl} class="block max-w-full rounded-[10px] shadow-sm" />
                <Show when={cropBoxStyle()}>
                  {(st) => (
                    <div
                      class="pointer-events-none absolute border-2"
                      style={{
                        ...st(),
                        'border-color': 'var(--accent)',
                        background: 'color-mix(in oklab, var(--accent) 12%, transparent)',
                      }}
                    >
                      <For each={GRID_LINES}>
                        {(idx) => (
                          <>
                            <div
                              class="absolute inset-y-0"
                              style={{
                                left: `${(idx / 8) * 100}%`,
                                'border-left': '1px solid var(--accent)',
                                opacity: 0.75,
                              }}
                            />
                            <div
                              class="absolute inset-x-0"
                              style={{
                                top: `${(idx / 8) * 100}%`,
                                'border-top': '1px solid var(--accent)',
                                opacity: 0.75,
                              }}
                            />
                          </>
                        )}
                      </For>
                    </div>
                  )}
                </Show>
              </div>
            </Show>
          </DuSkeletonReveal>
        </section>

        {/* Right Board & Companion Rail */}
        <div class="space-y-3 xl:col-span-5">
          <div class="flex justify-center">
            <ChessboardSolid
              fen={fen()}
              orientation={orientation()}
              highlightedSquares={lowConfHighlights()}
              onMove={(f, t, p) => {
                const c = new Chess(fen());
                const m = c.move({ from: f, to: t, promotion: p ?? 'q' });
                if (m) {
                  setFen(c.fen());
                  playChessSound(m.captured ? 'capture' : 'move', soundOn());
                }
              }}
              maxWidth={460}
            />
          </div>

          <Show when={scanning()}>
            <div class="content-box surface-container-low" style={{ padding: '14px' }}>
              <DuMatrixThinking label={tr('Scanning diagram locally…', 'Escaneando diagrama localmente…')} />
            </div>
          </Show>

          <Show when={visionResult()}>
            {(vr) => (
              <section
                ref={visionCardEl}
                class="content-box surface-container-low"
                style={{ padding: '14px', gap: '10px' }}
                aria-live="polite"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-[13px] font-semibold text-[var(--text-primary)]">
                    {tr('Diagram Scan Result', 'Resultado del escaneo')}
                  </span>
                  <DuBadge tone="success" size="sm" mono>
                    {(vr().avgConfidence * 100).toFixed(1)}% {tr('confidence', 'confianza')}
                    {vr().inferenceMs ? ` · ${vr().inferenceMs} ms` : ''}
                  </DuBadge>
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void flipScannedPerspective()}
                    class="dc-tool-btn dc-tool-btn--tonal"
                  >
                    <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {tr('Flip perspective', 'Invertir perspectiva')} (
                      {scanPerspective() === 'white' ? tr('White', 'Blancas') : tr('Black', 'Negras')})
                    </span>
                  </button>
                  <button type="button" onClick={toggleScannedTurn} class="dc-tool-btn dc-tool-btn--tonal">
                    {tr('Turn:', 'Turno:')}{' '}
                    {scanSideToMove() === 'w' ? tr('White', 'Blancas') : tr('Black', 'Negras')}
                  </button>
                </div>

                <Show when={(vr().lowConfidenceSquares?.length ?? 0) > 0}>
                  <DuPrettyDetails
                    open
                    icon={() => (
                      <AlertTriangle
                        class="h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--state-warn)' }}
                        aria-hidden="true"
                      />
                    )}
                    summary={tr('Low-confidence squares (<85%)', 'Casillas <85% (amarillo)')}
                    badge={vr().lowConfidenceSquares?.length}
                  >
                    <div class="pt-1 text-[12px] tabular-nums text-[var(--text-secondary)]">
                      {(vr().lowConfidenceSquares ?? [])
                        .map((s) => `${s.square} (${Math.round(s.confidence * 100)}%)`)
                        .join(' · ')}
                    </div>
                  </DuPrettyDetails>
                </Show>

                <Show when={(vr().warnings?.length ?? 0) > 0}>
                  <div class="text-[12px]" style={{ color: 'var(--state-danger)' }}>
                    {(vr().warnings ?? []).join(' · ')}
                  </div>
                </Show>
              </section>
            )}
          </Show>

          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setFen(START_FEN);
                setVisionResult(null);
              }}
              class="dc-tool-btn dc-tool-btn--tonal"
            >
              <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Reset', 'Reiniciar')}</span>
            </button>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              class="dc-tool-btn dc-tool-btn--tonal"
            >
              {tr('Flip', 'Voltear')}
            </button>
            <DuIconSwapButton
              label="FEN"
              swappedLabel={tr('Copied', 'Copiado')}
              icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
              class="dc-tool-btn dc-tool-btn--tonal"
              onClick={async () => {
                try {
                  await navigator.clipboard?.writeText(fen());
                  showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
                } catch {
                  showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
                }
              }}
            />
            <button
              type="button"
              onClick={() =>
                openInAnalysis({
                  fen: fen(),
                  title: selectedBook()
                    ? `${selectedBook()!.title} · p.${pageNum()}`
                    : tr('Scanned diagram', 'Diagrama escaneado'),
                })
              }
              class="ml-auto style-7 slim rounded primary-container on-primary-container-text anim-ripple"
            >
              <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
            </button>
          </div>

          <section class="content-box surface-container-low" style={{ padding: '14px', gap: '8px' }}>
            <label
              class="block text-[12px] font-medium text-[var(--text-secondary)]"
              for="books-snippet-input"
            >
              {tr('Load line (KQRBN, RDTAC, or FEN)', 'Cargar variante (RDTAC, KQRBN o FEN)')}
            </label>
            <div class="flex items-center gap-2">
              <input
                ref={snippetInputEl}
                id="books-snippet-input"
                type="text"
                autocomplete="off"
                spellcheck={false}
                value={snippetInput()}
                onInput={(e) => setSnippetInput(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadSnippetToBoard()}
                placeholder={tr('e.g. 1. e4 e5 2. Nf3 Nc6…', 'Ej. 1. e4 e5 2. Cf3 Cc6…')}
                class="style-2 flex-1"
              />
              <button
                type="button"
                onClick={loadSnippetToBoard}
                class="dc-tool-btn dc-tool-btn--tonal"
                style={{ 'block-size': '34px', padding: '0 12px' }}
              >
                {tr('Load', 'Cargar')}
              </button>
            </div>
          </section>

          <Show when={selectedBook()}>
            <section class="content-box surface-container-low" style={{ padding: '14px', gap: '10px' }}>
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                  <Bookmark class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  <span>{tr('Bookmarks', 'Marcadores')}</span>
                </div>
                <Show when={bookmarks().length > 0}>
                  <DuBadge tone="neutral" size="xs" mono>
                    <DuRollingNumber value={bookmarks().length} />
                  </DuBadge>
                </Show>
              </div>
              <div class="flex items-center gap-2">
                <input
                  type="text"
                  autocomplete="off"
                  aria-label={tr('Bookmark label', 'Etiqueta del marcador')}
                  value={bmLabel()}
                  onInput={(e) => setBmLabel(e.currentTarget.value)}
                  placeholder={`${tr('Label (e.g. Ch. 3 · p.', 'Etiqueta (ej. Cap. 3 · Pág.')} ${pageNum()})…`}
                  class="style-2 min-w-0 flex-1"
                  style={{ 'min-block-size': '30px', padding: '4px 10px' }}
                />
                <DuAsyncButton
                  compact
                  label={tr('Save', 'Guardar')}
                  loadingLabel={tr('Saving…', 'Guardando…')}
                  successLabel={tr('Saved', 'Guardado')}
                  onAction={saveBookmark}
                  class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                />
              </div>
              <input
                type="text"
                autocomplete="off"
                aria-label={tr('Bookmark note', 'Nota del marcador')}
                value={bmNote()}
                onInput={(e) => setBmNote(e.currentTarget.value)}
                placeholder={tr('Optional note…', 'Nota personal opcional…')}
                class="style-2 full-width"
                style={{ 'min-block-size': '30px', padding: '4px 10px' }}
              />
              <div class="max-h-40 overflow-y-auto space-y-1">
                <For each={bookmarks()}>
                  {(bm, idx) => (
                    <div
                      class="dc-row-card flex items-center justify-between gap-2"
                      style={{
                        padding: '6px 10px',
                        ...(idx() > 3
                          ? {
                              'content-visibility': 'auto',
                              'contain-intrinsic-size': 'auto 44px',
                            }
                          : {}),
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setStageMode('pdf');
                          setPageNum(bm.page);
                          if (bm.fen) setFen(bm.fen);
                        }}
                        class="min-w-0 flex-1 text-left bg-transparent border-0 p-0.5 cursor-pointer"
                      >
                        <div class="text-[12.5px] font-medium text-[var(--text-primary)] truncate tabular-nums">
                          {tr('p.', 'Pág.')} {bm.page} · {bm.label}
                        </div>
                        <Show when={bm.note}>
                          <div class="text-[11.5px] text-[var(--text-muted)] truncate">{bm.note}</div>
                        </Show>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.delete(`/api/books/bookmarks/${bm.id}`);
                          setBookmarks((list) => list.filter((x) => x.id !== bm.id));
                        }}
                        class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)]"
                        aria-label={tr('Delete bookmark', 'Eliminar marcador')}
                      >
                        <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </For>
              </div>
            </section>
          </Show>
        </div>
      </div>

      <DuModal
        open={Boolean(pendingDeleteBook())}
        onClose={() => setPendingDeleteBook(null)}
        originEl={pendingDeleteBook()?.origin ?? null}
        variant="danger-pop"
        size="mini"
        title={tr('Delete book', 'Eliminar libro')}
      >
        <Show when={pendingDeleteBook()}>
          {(target) => (
            <div class="d2-confirm-dialog">
              <div class="d2-confirm-copy">
                <h2 class="title-large on-surface-text">
                  {tr('Delete this PDF book?', '¿Eliminar libro PDF?')}
                </h2>
                <p class="body-medium on-surface-variant-text">
                  <strong>{target().book.title}</strong>{' '}
                  {tr(
                    'and its saved bookmarks will be removed from your local library.',
                    'y sus marcadores se eliminarán de tu biblioteca local.'
                  )}
                </p>
              </div>
              <div class="d2-confirm-actions">
                <button
                  type="button"
                  onClick={() => setPendingDeleteBook(null)}
                  class="style-7 slim rounded surface-container"
                >
                  {tr('Cancel', 'Cancelar')}
                </button>
                <DuHoldButton
                  label={tr('Hold to delete', 'Mantén para eliminar')}
                  confirmedLabel={tr('Deleted', 'Eliminado')}
                  icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
                  onConfirm={() => {
                    const id = target().book.id;
                    setPendingDeleteBook(null);
                    void api.delete(`/api/books/${id}`).then(async () => {
                      setSelectedBook(null);
                      await loadBooks();
                      showToast(tr('Book deleted.', 'Libro eliminado.'), 'info');
                    });
                  }}
                />
              </div>
            </div>
          )}
        </Show>
      </DuModal>
    </div>
  );
}

import { type BookBookmark, type BookRecord, spanishToSan } from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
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
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardHighlight, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { DuMatrixThinking } from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { type CropRect, extractTilesFromSource, loadImageFileToElement } from '../../lib/pdfCrop';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, showToast } from '../../store/appStore';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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
const GRID_LINES = [1, 2, 3, 4, 5, 6, 7];

function flipFenSideToMove(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 2) return fen;
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  return parts.join(' ');
}

export function BooksModule() {
  const soundOn = () => boardPrefs().soundEnabled;

  const [books, setBooks] = createSignal<BookWithUrl[]>([]);
  const [selectedBook, setSelectedBook] = createSignal<BookWithUrl | null>(null);
  const [bookmarks, setBookmarks] = createSignal<BookBookmark[]>([]);
  const [uploading, setUploading] = createSignal(false);

  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  let pdfCanvasEl: HTMLCanvasElement | undefined;
  let pasteCanvasEl: HTMLCanvasElement | undefined;
  let pdfFileInputEl: HTMLInputElement | undefined;

  const [stageMode, setStageMode] = createSignal<'pdf' | 'clipboard'>('pdf');
  const [pageNum, setPageNum] = createSignal(1);
  const [numPages, setNumPages] = createSignal(0);
  const [scale, setScale] = createSignal(1.2);
  const [pdfError, setPdfError] = createSignal('');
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
    const res = await api.get<{ books: BookWithUrl[] }>('/api/books');
    setBooks(res.books);
    if (!selectedBook() && res.books[0]) {
      setSelectedBook(res.books[0]);
      setPageNum(res.books[0].currentPage || 1);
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
      window.removeEventListener('paste', onPaste);
    });
  });

  const handlePastedBlob = async (blob: Blob) => {
    try {
      const img = await loadImageFileToElement(blob);
      setStageMode('clipboard');
      setClipboardReady(true);
      setCropMode(true);
      setVisionResult(null);

      await new Promise((r) => requestAnimationFrame(r));
      const canvas = pasteCanvasEl;
      if (!canvas) return;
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
          'Screenshot pasted. Align the 8×8 grid if needed and click Scan to FEN.',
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
    if (!book) return;

    let cancelled = false;
    setPdfError('');

    void api
      .get<{ bookmarks: BookBookmark[] }>(`/api/books/${book.id}/bookmarks`)
      .then((res) => {
        if (!cancelled) setBookmarks(res.bookmarks);
      })
      .catch(() => {});

    const docUrl = book.url || `/api/books/${book.id}/file`;
    const loadingTask = pdfjsLib.getDocument({ url: docUrl });
    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        pdfDoc = doc;
        setNumPages(doc.numPages);
        const target = Math.min(doc.numPages, Math.max(1, book.currentPage || 1));
        setPageNum(target);
        if (book.totalPages !== doc.numPages) {
          void api.patch(`/api/books/${book.id}`, { totalPages: doc.numPages });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPdfError(
            err instanceof Error ? err.message : tr('Could not open PDF file.', 'No se pudo abrir el PDF.')
          );
        }
      });

    onCleanup(() => {
      cancelled = true;
      void loadingTask.destroy();
      pdfDoc = null;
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

    void pdfDoc.getPage(p).then((page) => {
      if (cancelled || !pdfCanvasEl) return;
      const viewport = page.getViewport({ scale: sc });
      pdfCanvasEl.width = viewport.width;
      pdfCanvasEl.height = viewport.height;
      const ctx = pdfCanvasEl.getContext('2d');
      if (!ctx) return;
      void page.render({ canvasContext: ctx, viewport, canvas: pdfCanvasEl }).promise;
    });

    if (book) {
      void api.patch(`/api/books/${book.id}`, { currentPage: p });
    }

    onCleanup(() => {
      cancelled = true;
    });
  });

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const created = await api.post<BookWithUrl>('/api/books/upload', form);
      await loadBooks();
      setStageMode('pdf');
      setSelectedBook(created);
      showToast(tr(`Added "${created.title}" to library.`, `Libro "${created.title}" añadido.`), 'ok');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not upload PDF.', 'Error subiendo PDF.'),
        'err'
      );
    } finally {
      setUploading(false);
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
  ) => {
    setScanning(true);
    try {
      const res = await api.post<VisionDiagramResult>('/api/vision/diagram-to-fen', {
        tilesGrayscaleBase64: tilesBase64,
        perspective,
        sideToMove,
        flipped: perspective === 'black',
        turn: sideToMove,
        castling: '-',
        bookId: selectedBook()?.id,
      });
      setVisionResult(res);
      setFen(res.fen);
      setOrientation(perspective);
      playChessSound('correct', soundOn());
      const pct = (res.avgConfidence * 100).toFixed(1);
      showToast(
        tr(
          `Diagram recognized (${pct}% confidence${res.inferenceMs ? ` · ${res.inferenceMs} ms` : ''})`,
          `Diagrama reconocido (${pct}% confianza${res.inferenceMs ? ` · ${res.inferenceMs} ms` : ''})`
        ),
        'ok'
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : tr('Diagram recognition failed.', 'Error reconociendo el diagrama.'),
        'err'
      );
    } finally {
      setScanning(false);
    }
  };

  const runDiagramScan = async () => {
    const canvas = activeCanvas();
    const rect = cropRect();
    if (!canvas || !rect || rect.width < 24 || rect.height < 24) {
      showToast(
        tr('Drag a box over the chess diagram first.', 'Arrastra un rectángulo sobre el diagrama primero.'),
        'info'
      );
      return;
    }
    try {
      const { tilesGrayscaleBase64 } = extractTilesFromSource(canvas, rect);
      setLastTilesB64(tilesGrayscaleBase64);
      await sendTilesToVision(tilesGrayscaleBase64, scanPerspective(), scanSideToMove());
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not process crop.', 'Error procesando recorte.'),
        'err'
      );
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
          'No image found in clipboard. Copy a board screenshot and press Ctrl+V.',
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
    if (!raw) return;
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
        showToast(tr('No valid chess moves found.', 'No se reconocieron jugadas válidas.'), 'err');
      }
    } catch {
      showToast(tr('Could not parse FEN/PGN snippet.', 'No se pudo interpretar el fragmento.'), 'err');
    }
  };

  const saveBookmark = async () => {
    const book = selectedBook();
    if (!book) return;
    await api.post(`/api/books/${book.id}/bookmarks`, {
      page: pageNum(),
      label: bmLabel().trim() || `${tr('Page', 'Página')} ${pageNum()}`,
      fen: fen(),
      note: bmNote().trim(),
    });
    setBmLabel('');
    setBmNote('');
    const res = await api.get<{ bookmarks: BookBookmark[] }>(`/api/books/${book.id}/bookmarks`);
    setBookmarks(res.bookmarks);
    showToast(tr('Bookmark saved.', 'Marcador guardado.'), 'ok');
  };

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

  return (
    <div class="space-y-4">
      <div class="content-box surface-container-low border-radius-24 padding-16">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="simple-container align-center wrap gap-8">
            <BookOpen class="h-4 w-4 primary-text" />
            <select
              value={selectedBook()?.id ?? ''}
              aria-label={tr('Select PDF book', 'Seleccionar libro PDF')}
              onChange={(e) => {
                const found = books().find((b) => b.id === e.currentTarget.value) ?? null;
                setStageMode('pdf');
                setSelectedBook(found);
              }}
              class="du-custom-select"
              style={{ 'min-inline-size': '210px' }}
            >
              <Show when={books().length === 0}>
                <option value="">{tr('No PDF books uploaded yet', 'Sin libros cargados')}</option>
              </Show>
              <For each={books()}>
                {(b) => (
                  <option value={b.id}>
                    {b.title} ({b.totalPages || '?'} {tr('p.', 'pág.')})
                  </option>
                )}
              </For>
            </select>

            <button
              type="button"
              onClick={() => pdfFileInputEl?.click()}
              class="style-7 slim rounded surface-container anim-ripple"
            >
              <Upload class="h-3.5 w-3.5" />
              <span>{uploading() ? tr('Uploading...', 'Subiendo...') : tr('Upload PDF', 'Cargar PDF')}</span>
            </button>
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

            <button
              type="button"
              onClick={() => void pasteFromClipboardButton()}
              class="style-7 slim rounded surface-container anim-ripple"
              title={tr('Paste any board screenshot with Ctrl+V', 'Pega cualquier captura con Ctrl+V')}
            >
              <ClipboardPaste class="h-3.5 w-3.5" />
              <span>{tr('Paste screenshot (Ctrl+V)', 'Pegar captura (Ctrl+V)')}</span>
            </button>

            <button
              type="button"
              onClick={() => setCropMode((v) => !v)}
              class={`style-7 slim rounded anim-ripple ${
                cropMode()
                  ? 'primary-container on-primary-container-text variant-bright'
                  : 'surface-container'
              }`}
            >
              <Crop class="h-3.5 w-3.5" />
              <span>
                {cropMode()
                  ? tr('8×8 crop active', 'Recorte 8×8 activo')
                  : tr('Crop diagram', 'Recortar diagrama')}
              </span>
            </button>

            <Show when={selectedBook()}>
              {(book) => (
                <button
                  type="button"
                  onClick={async () => {
                    await api.delete(`/api/books/${book().id}`);
                    setSelectedBook(null);
                    await loadBooks();
                  }}
                  class="style-7 for-icon small rounded clear error-text"
                  title={tr('Delete book', 'Eliminar libro')}
                  aria-label={tr('Delete book', 'Eliminar libro')}
                >
                  <Trash2 class="h-4 w-4" />
                </button>
              )}
            </Show>
          </div>

          <Show when={stageMode() === 'pdf' && selectedBook() && numPages() > 0}>
            <div class="simple-container align-center gap-6 tabular-nums">
              <button
                type="button"
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                class="style-7 for-icon small rounded surface-container"
                aria-label={tr('Previous page', 'Página anterior')}
              >
                <ChevronLeft class="h-4 w-4" />
              </button>
              <span class="body-small on-surface-text px-2">
                {tr('Page', 'Pág.')} {pageNum()} / {numPages()}
              </span>
              <button
                type="button"
                onClick={() => setPageNum((p) => Math.min(numPages(), p + 1))}
                class="style-7 for-icon small rounded surface-container"
                aria-label={tr('Next page', 'Página siguiente')}
              >
                <ChevronRight class="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.65, Number((s - 0.15).toFixed(2))))}
                class="style-7 for-icon small rounded surface-container ml-1"
                aria-label={tr('Zoom out', 'Reducir zoom')}
              >
                <ZoomOut class="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.4, Number((s + 0.15).toFixed(2))))}
                class="style-7 for-icon small rounded surface-container"
                aria-label={tr('Zoom in', 'Ampliar zoom')}
              >
                <ZoomIn class="h-4 w-4" />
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
              class="style-7 slim rounded clear primary-text"
            >
              {tr('Back to PDF viewer', 'Volver al visor PDF')}
            </button>
          </Show>
        </div>
      </div>

      <Show when={cropMode()}>
        <div class="du-banner animation-spring-pop justify-between wrap">
          <div class="body-small on-surface-text">
            {tr(
              'Drag over the chess diagram to align the 8×8 grid. You can also paste any screenshot with Ctrl+V.',
              'Arrastra sobre el diagrama para alinear la rejilla 8×8. También puedes pegar con Ctrl+V.'
            )}
          </div>
          <div class="simple-container align-center wrap gap-8">
            <select
              value={scanPerspective()}
              onChange={(e) => setScanPerspective(e.currentTarget.value as 'white' | 'black')}
              class="du-custom-select"
              style={{ 'min-inline-size': '160px', padding: '7px 12px' }}
              aria-label={tr('Diagram perspective', 'Perspectiva del diagrama')}
            >
              <option value="white">{tr('White at bottom', 'Blancas abajo')}</option>
              <option value="black">{tr('Black at bottom', 'Negras abajo')}</option>
            </select>
            <select
              value={scanSideToMove()}
              onChange={(e) => setScanSideToMove(e.currentTarget.value as 'w' | 'b')}
              class="du-custom-select"
              style={{ 'min-inline-size': '145px', padding: '7px 12px' }}
              aria-label={tr('Side to move', 'Turno inicial')}
            >
              <option value="w">{tr('White to move', 'Juegan Blancas')}</option>
              <option value="b">{tr('Black to move', 'Juegan Negras')}</option>
            </select>
            <button
              type="button"
              disabled={!cropRect() || scanning()}
              onClick={() => void runDiagramScan()}
              class={`style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple ${
                scanning() ? 'anim-shimmer-sweep' : ''
              }`}
            >
              <ScanSearch class="h-4 w-4" />
              <span>
                {scanning()
                  ? tr('Scanning 64 squares...', 'Reconociendo 64 casillas...')
                  : tr('Scan to FEN', 'Escanear a FEN')}
              </span>
            </button>
          </div>
        </div>
      </Show>

      <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <div class="content-box surface-container-low border-radius-24 padding-16 min-h-[560px] max-h-[780px] items-center overflow-auto xl:col-span-7">
          <Show
            when={stageMode() === 'clipboard' && clipboardReady()}
            fallback={
              <Show
                when={selectedBook()}
                fallback={
                  <div
                    class="pretty-bg my-auto w-full"
                    style={{ 'min-block-size': '320px', '--energy': '0.45' }}
                  >
                    <div class="pretty-bg__noise" aria-hidden="true" />
                    <div class="pretty-bg__content mx-auto flex h-full max-w-md flex-col items-center justify-center gap-3 p-10 text-center">
                      <BookOpen class="h-10 w-10 primary-text" />
                      <h3 class="headline-small on-surface-text" style={{ margin: 0 }}>
                        {tr('PDF Reader & Diagram Scanner', 'Lector PDF y escáner de diagramas')}
                      </h3>
                      <p class="body-medium on-surface-variant-text" style={{ margin: 0 }}>
                        {tr(
                          'Upload a PDF chess book or press Ctrl+V with any board screenshot to convert it to FEN offline.',
                          'Sube un libro PDF o pulsa Ctrl+V con la captura de cualquier tablero para convertirlo a FEN offline.'
                        )}
                      </p>
                    </div>
                  </div>
                }
              >
                <Show
                  when={!pdfError()}
                  fallback={<div class="my-auto body-medium error-text">{pdfError()}</div>}
                >
                  <div
                    class={`relative inline-block select-none ${cropMode() ? 'cursor-crosshair' : ''}`}
                    onPointerDown={onCropPointerDown}
                    onPointerMove={onCropPointerMove}
                    onPointerUp={onCropPointerUp}
                  >
                    <canvas ref={pdfCanvasEl} class="block max-w-full rounded-2xl shadow-md" />

                    <Show when={cropMode() && cropBoxStyle()}>
                      {(st) => (
                        <div
                          class="pointer-events-none absolute border-2"
                          style={{
                            ...st(),
                            'border-color': 'var(--md-sys-color-primary)',
                            background: 'color-mix(in oklab, var(--md-sys-color-primary) 12%, transparent)',
                          }}
                        >
                          <For each={GRID_LINES}>
                            {(idx) => (
                              <>
                                <div
                                  class="absolute inset-y-0"
                                  style={{
                                    left: `${(idx / 8) * 100}%`,
                                    'border-left': '1px solid var(--md-sys-color-primary)',
                                    opacity: 0.7,
                                  }}
                                />
                                <div
                                  class="absolute inset-x-0"
                                  style={{
                                    top: `${(idx / 8) * 100}%`,
                                    'border-top': '1px solid var(--md-sys-color-primary)',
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
              <canvas ref={pasteCanvasEl} class="block max-w-full rounded-2xl shadow-md" />
              <Show when={cropBoxStyle()}>
                {(st) => (
                  <div
                    class="pointer-events-none absolute border-2"
                    style={{
                      ...st(),
                      'border-color': 'var(--md-sys-color-primary)',
                      background: 'color-mix(in oklab, var(--md-sys-color-primary) 12%, transparent)',
                    }}
                  >
                    <For each={GRID_LINES}>
                      {(idx) => (
                        <>
                          <div
                            class="absolute inset-y-0"
                            style={{
                              left: `${(idx / 8) * 100}%`,
                              'border-left': '1px solid var(--md-sys-color-primary)',
                              opacity: 0.75,
                            }}
                          />
                          <div
                            class="absolute inset-x-0"
                            style={{
                              top: `${(idx / 8) * 100}%`,
                              'border-top': '1px solid var(--md-sys-color-primary)',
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
        </div>

        <div class="space-y-4 xl:col-span-5">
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
            <div class="content-box surface-container-low border-radius-20 padding-16">
              <DuMatrixThinking
                label={tr('Running offline ONNX vision model...', 'Ejecutando modelo ONNX...')}
              />
            </div>
          </Show>

          <Show when={visionResult()}>
            {(vr) => (
              <div class="content-box surface-container-low border-radius-24 padding-16 gap-12 animation-spring-pop">
                <div class="simple-container justify-between align-center wrap gap-8">
                  <span class="title-small on-surface-text">
                    {tr('ONNX Diagram Result', 'Resultado ONNX')}
                  </span>
                  <span class="status-chip tabular-nums" data-tone="success">
                    {(vr().avgConfidence * 100).toFixed(1)}% {tr('confidence', 'confianza')}
                    {vr().inferenceMs ? ` · ${vr().inferenceMs} ms` : ''}
                  </span>
                </div>

                <div class="simple-container wrap gap-8">
                  <button
                    type="button"
                    onClick={() => void flipScannedPerspective()}
                    class="style-7 slim rounded surface-container anim-ripple"
                  >
                    <FlipVertical2 class="h-3.5 w-3.5" />
                    <span>
                      {tr('Flip perspective', 'Invertir perspectiva')} (
                      {scanPerspective() === 'white' ? tr('White', 'Blancas') : tr('Black', 'Negras')})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleScannedTurn}
                    class="style-7 slim rounded surface-container anim-ripple"
                  >
                    {tr('Turn:', 'Turno:')}{' '}
                    {scanSideToMove() === 'w' ? tr('White', 'Blancas') : tr('Black', 'Negras')}
                  </button>
                </div>

                <Show when={(vr().lowConfidenceSquares?.length ?? 0) > 0}>
                  <div class="du-banner" data-tone="warning">
                    <AlertTriangle class="h-4 w-4 shrink-0" style={{ color: 'var(--md-sys-color-alert)' }} />
                    <div class="body-small">
                      <strong>{tr('Squares <85% (highlighted):', 'Casillas <85% (amarillo):')}</strong>{' '}
                      <span class="tabular-nums">
                        {(vr().lowConfidenceSquares ?? [])
                          .map((s) => `${s.square} (${Math.round(s.confidence * 100)}%)`)
                          .join(' · ')}
                      </span>
                    </div>
                  </div>
                </Show>

                <Show when={(vr().warnings?.length ?? 0) > 0}>
                  <div class="body-small error-text">{(vr().warnings ?? []).join(' · ')}</div>
                </Show>
              </div>
            )}
          </Show>

          <div class="simple-container wrap align-center gap-8">
            <button
              type="button"
              onClick={() => {
                setFen(START_FEN);
                setVisionResult(null);
              }}
              class="style-7 slim rounded surface-container anim-ripple"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              <span>{tr('Reset', 'Reiniciar')}</span>
            </button>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              class="style-7 slim rounded surface-container anim-ripple"
            >
              {tr('Flip', 'Voltear')}
            </button>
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
              class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple ml-auto"
            >
              <Microscope class="h-3.5 w-3.5" />
              <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
            </button>
          </div>

          <div class="content-box surface-container-low border-radius-24 padding-16 gap-10">
            <div class="title-small on-surface-text">
              {tr('Load book line (KQRBN, RDTAC, or FEN)', 'Cargar variante (RDTAC, KQRBN o FEN)')}
            </div>
            <div class="simple-container gap-8">
              <input
                type="text"
                value={snippetInput()}
                onInput={(e) => setSnippetInput(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadSnippetToBoard()}
                placeholder={tr('e.g. 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5', 'Ej. 1. e4 e5 2. Cf3 Cc6 3. Ac4 Ac5')}
                class="style-2 flex-1"
              />
              <button
                type="button"
                onClick={loadSnippetToBoard}
                class="style-7 slim rounded surface-container anim-ripple"
              >
                {tr('Load', 'Cargar')}
              </button>
            </div>
          </div>

          <Show when={selectedBook()}>
            <div class="content-box surface-container-low border-radius-24 padding-16 gap-10">
              <div class="simple-container align-center gap-6 title-small on-surface-text">
                <Bookmark class="h-4 w-4 primary-text" />
                <span>{tr('Bookmarks with position', 'Marcadores con posición')}</span>
              </div>
              <div class="simple-container gap-8">
                <input
                  type="text"
                  value={bmLabel()}
                  onInput={(e) => setBmLabel(e.currentTarget.value)}
                  placeholder={`${tr('Label (e.g. Ch. 3 · p.', 'Etiqueta (ej. Cap. 3 · Pág.')} ${pageNum()})`}
                  class="style-2 flex-1"
                />
                <button
                  type="button"
                  onClick={() => void saveBookmark()}
                  class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                >
                  {tr('Save', 'Guardar')}
                </button>
              </div>
              <input
                type="text"
                value={bmNote()}
                onInput={(e) => setBmNote(e.currentTarget.value)}
                placeholder={tr('Optional note...', 'Nota personal opcional...')}
                class="style-2 full-width"
              />
              <div class="max-h-40 overflow-y-auto simple-container direction-column gap-4">
                <For each={bookmarks()}>
                  {(bm) => (
                    <div class="simple-container align-center justify-between gap-8 content-box background border-radius-12 padding-8">
                      <button
                        type="button"
                        onClick={() => {
                          setStageMode('pdf');
                          setPageNum(bm.page);
                          if (bm.fen) setFen(bm.fen);
                        }}
                        class="flex-1 text-left clear"
                        style={{
                          border: 'none',
                          background: 'transparent',
                          padding: '4px',
                          cursor: 'pointer',
                        }}
                      >
                        <div class="label-medium on-surface-text">
                          {tr('p.', 'Pág.')} {bm.page} · {bm.label}
                        </div>
                        <Show when={bm.note}>
                          <div class="body-small outline-text">{bm.note}</div>
                        </Show>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.delete(`/api/books/bookmarks/${bm.id}`);
                          setBookmarks((list) => list.filter((x) => x.id !== bm.id));
                        }}
                        class="style-7 for-icon small rounded clear error-text"
                        aria-label={tr('Delete bookmark', 'Eliminar marcador')}
                      >
                        <Trash2 class="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}

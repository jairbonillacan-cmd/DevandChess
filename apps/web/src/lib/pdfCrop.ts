/**
 * Recorte y codificación exacta para ChessTal CNN ONNX (/api/vision/diagram-to-fen):
 * - Redimensiona la región seleccionada a 512x512 px (8x8 casillas de 64x64).
 * - Extrae las 64 casillas en orden fila superior->inferior (row=0..7), columna izq->der (col=0..7).
 * - Convierte cada píxel RGBA a luminancia uint8 (0.299 R + 0.587 G + 0.114 B).
 * - Empaqueta exactamente 64 * 64 * 64 = 262,144 bytes y los codifica a Base64.
 */

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractTilesOptions {
  /** Generate a PNG data URL preview of the 512×512 normalized crop (skipped by default to avoid main-thread PNG encoding). */
  includePreview?: boolean;
}

export const VISION_BOARD_PX = 512;
export const VISION_TILE_PX = 64;
export const VISION_TOTAL_BYTES = 64 * VISION_TILE_PX * VISION_TILE_PX; // 262,144
export const MAX_PDF_DPR = 2;

/** Returns a safe, capped device pixel ratio (default cap: 2x) for crisp, fast PDF/canvas rendering. */
export function getCappedDevicePixelRatio(maxDpr = MAX_PDF_DPR): number {
  if (typeof window === 'undefined') return 1;
  const raw = window.devicePixelRatio;
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  return Math.min(raw, Math.max(1, maxDpr));
}

/** Clamps and normalizes a drag selection rectangle to canvas pixel bounds, optionally snapping to a 1:1 square. */
export function normalizeCropRect(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  maxWidth: number,
  maxHeight: number,
  lockSquare = false
): CropRect {
  const boundW = Math.max(1, maxWidth);
  const boundH = Math.max(1, maxHeight);
  const sx = Math.max(0, Math.min(boundW, startX));
  const sy = Math.max(0, Math.min(boundH, startY));
  let ex = Math.max(0, Math.min(boundW, endX));
  let ey = Math.max(0, Math.min(boundH, endY));

  if (lockSquare) {
    const dx = ex - sx;
    const dy = ey - sy;
    const dirX = dx < 0 ? -1 : 1;
    const dirY = dy < 0 ? -1 : 1;
    const availX = dirX > 0 ? boundW - sx : sx;
    const availY = dirY > 0 ? boundH - sy : sy;
    const side = Math.min(Math.max(Math.abs(dx), Math.abs(dy)), availX, availY);
    ex = sx + dirX * side;
    ey = sy + dirY * side;
  }

  const x = Math.min(sx, ex);
  const y = Math.min(sy, ey);
  return {
    x,
    y,
    width: Math.max(1, Math.abs(ex - sx)),
    height: Math.max(1, Math.abs(ey - sy)),
  };
}

function uint8ToBase64(bytes: Uint8Array): string {
  const nativeToBase64 = (bytes as Uint8Array & { toBase64?: () => string }).toBase64;
  if (typeof nativeToBase64 === 'function') {
    return nativeToBase64.call(bytes);
  }
  const chunkSize = 0x4000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

function getSourceDimensions(source: HTMLCanvasElement | HTMLImageElement | ImageBitmap): {
  width: number;
  height: number;
} {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return {
      width: source.naturalWidth || source.width,
      height: source.naturalHeight || source.height,
    };
  }
  return { width: source.width, height: source.height };
}

export function extractTilesFromSource(
  source: HTMLCanvasElement | HTMLImageElement | ImageBitmap,
  crop: CropRect,
  options?: ExtractTilesOptions
): { tilesGrayscaleBase64: string; previewDataUrl: string } {
  const dims = getSourceDimensions(source);
  const maxW = Math.max(1, dims.width);
  const maxH = Math.max(1, dims.height);

  const sx = Math.max(0, Math.min(maxW - 1, Math.round(crop.x)));
  const sy = Math.max(0, Math.min(maxH - 1, Math.round(crop.y)));
  const sw = Math.max(8, Math.min(maxW - sx, Math.round(crop.width)));
  const sh = Math.max(8, Math.min(maxH - sy, Math.round(crop.height)));

  const work = document.createElement('canvas');
  work.width = VISION_BOARD_PX;
  work.height = VISION_BOARD_PX;

  try {
    const ctx = work.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto 2D para procesar el diagrama.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, VISION_BOARD_PX, VISION_BOARD_PX);

    const imgData = ctx.getImageData(0, 0, VISION_BOARD_PX, VISION_BOARD_PX).data;
    const out = new Uint8Array(VISION_TOTAL_BYTES);

    let offset = 0;
    for (let row = 0; row < 8; row++) {
      const yBase = row * VISION_TILE_PX;
      for (let col = 0; col < 8; col++) {
        const xBase = col * VISION_TILE_PX;
        for (let ty = 0; ty < VISION_TILE_PX; ty++) {
          const rowOffset = (yBase + ty) * VISION_BOARD_PX;
          for (let tx = 0; tx < VISION_TILE_PX; tx++) {
            const rgbaIdx = (rowOffset + xBase + tx) * 4;
            const r = imgData[rgbaIdx];
            const g = imgData[rgbaIdx + 1];
            const b = imgData[rgbaIdx + 2];
            out[offset++] = (0.299 * r + 0.587 * g + 0.114 * b + 0.5) | 0;
          }
        }
      }
    }

    if (offset !== VISION_TOTAL_BYTES) {
      throw new Error(`Tamaño inesperado de tensor de diagrama (${offset} bytes).`);
    }

    return {
      tilesGrayscaleBase64: uint8ToBase64(out),
      previewDataUrl: options?.includePreview ? work.toDataURL('image/png') : '',
    };
  } finally {
    // Release scratch GPU/backing buffer immediately after tensor extraction
    work.width = 0;
    work.height = 0;
  }
}

export function loadImageFileToElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (typeof img.decode === 'function') {
        void img
          .decode()
          .catch(() => {})
          .finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen del portapapeles.'));
    };
    img.src = url;
  });
}

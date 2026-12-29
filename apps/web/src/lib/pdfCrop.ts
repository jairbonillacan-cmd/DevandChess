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

export const VISION_BOARD_PX = 512;
export const VISION_TILE_PX = 64;
export const VISION_TOTAL_BYTES = 64 * VISION_TILE_PX * VISION_TILE_PX; // 262,144

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

export function extractTilesFromSource(
  source: HTMLCanvasElement | HTMLImageElement | ImageBitmap,
  crop: CropRect
): { tilesGrayscaleBase64: string; previewDataUrl: string } {
  const sx = Math.max(0, Math.round(crop.x));
  const sy = Math.max(0, Math.round(crop.y));
  const sw = Math.max(8, Math.round(crop.width));
  const sh = Math.max(8, Math.round(crop.height));

  const work = document.createElement('canvas');
  work.width = VISION_BOARD_PX;
  work.height = VISION_BOARD_PX;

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
          out[offset++] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        }
      }
    }
  }

  if (offset !== VISION_TOTAL_BYTES) {
    throw new Error(`Tamaño inesperado de tensor de diagrama (${offset} bytes).`);
  }

  return {
    tilesGrayscaleBase64: uint8ToBase64(out),
    previewDataUrl: work.toDataURL('image/png'),
  };
}

export function loadImageFileToElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen del portapapeles.'));
    };
    img.src = url;
  });
}

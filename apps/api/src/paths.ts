import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Resolves the canonical DevandChess monorepo root whether running from
 * apps/api/src or apps/api/dist.
 */
function resolveRootDir(): string {
  const envRoot = process.env.DEVANDCHESS_ROOT_DIR || process.env.ESCAQUE_ROOT_DIR;
  if (envRoot && fs.existsSync(envRoot)) {
    return path.resolve(envRoot);
  }
  let dir = __dirname;
  for (let i = 0; i < 6; i++) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'data')) &&
      fs.existsSync(path.join(dir, 'engines'))
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(__dirname, '..', '..', '..');
}

export const ROOT_DIR = resolveRootDir();
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const DB_PATH = process.env.ESCAQUE_DB_PATH || path.join(DATA_DIR, 'escaque.db');
export const PUZZLES_PARQUET_PATH = path.join(DATA_DIR, 'puzzles.parquet');
export const ECO_PARQUET_PATH = path.join(DATA_DIR, 'eco.parquet');
export const BOOKS_DIR = path.join(DATA_DIR, 'books');
export const MODELS_DIR = path.join(DATA_DIR, 'models');
export const ENGINES_DIR = path.join(ROOT_DIR, 'engines');
export const STOCKFISH_DIR = path.join(ENGINES_DIR, 'stockfish');
export const LC0_DIR = path.join(ENGINES_DIR, 'lc0');
export const VISION_DIR = path.join(ENGINES_DIR, 'vision');
export const VISION_MODEL_PATH = path.join(VISION_DIR, 'modelo_cnn.onnx');
export const VISION_CLASSES_PATH = path.join(VISION_DIR, 'classes_cnn.json');
export const BLOOD_CORE_DIR = path.join(ROOT_DIR, 'core', 'escaque-blood');
export const WEB_DIST_DIR = path.join(ROOT_DIR, 'apps', 'web', 'dist');

export function ensureDirectories(): void {
  for (const dir of [DATA_DIR, BOOKS_DIR, MODELS_DIR, ENGINES_DIR, STOCKFISH_DIR, LC0_DIR, VISION_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function scanRecursive(
  dir: string,
  predicate: (fileName: string, fullPath: string) => boolean
): string | null {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && predicate(entry.name, full)) {
      return full;
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = scanRecursive(path.join(dir, entry.name), predicate);
      if (found) return found;
    }
  }
  return null;
}

export function findStockfishBinary(): string | null {
  if (process.env.ESCAQUE_STOCKFISH_BIN && fs.existsSync(process.env.ESCAQUE_STOCKFISH_BIN)) {
    return process.env.ESCAQUE_STOCKFISH_BIN;
  }
  return scanRecursive(STOCKFISH_DIR, (name) => {
    const lower = name.toLowerCase();
    return lower.startsWith('stockfish') && (lower.endsWith('.exe') || !lower.includes('.'));
  });
}

export function findLc0Binary(): string | null {
  if (process.env.ESCAQUE_LC0_BIN && fs.existsSync(process.env.ESCAQUE_LC0_BIN)) {
    return process.env.ESCAQUE_LC0_BIN;
  }
  const direct = path.join(LC0_DIR, 'lc0.exe');
  if (fs.existsSync(direct)) return direct;
  return scanRecursive(LC0_DIR, (name) => {
    const lower = name.toLowerCase();
    return lower === 'lc0.exe' || lower === 'lc0';
  });
}

export function findLc0Weights(): string | null {
  if (process.env.ESCAQUE_LC0_WEIGHTS && fs.existsSync(process.env.ESCAQUE_LC0_WEIGHTS)) {
    return process.env.ESCAQUE_LC0_WEIGHTS;
  }
  return scanRecursive(LC0_DIR, (name) => name.toLowerCase().endsWith('.pb.gz'));
}

export function findBloodBinary(): string | null {
  const candidates = [
    process.env.ESCAQUE_BLOOD_BIN,
    path.join(BLOOD_CORE_DIR, 'bin', 'escaque-blood.exe'),
    path.join(BLOOD_CORE_DIR, 'target', 'release', 'escaque-blood.exe'),
    path.join(BLOOD_CORE_DIR, 'build', 'escaque-blood.exe'),
    path.join(BLOOD_CORE_DIR, 'escaque-blood.exe'),
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { coalesceInFlight, type InFlightCoalescer } from './cache.js';

export { coalesceInFlight };

export const EXTERNAL_USER_AGENT = 'DevandChess/1.0';
export const DEFAULT_EXTERNAL_TIMEOUT_MS = 7_000;
export const MIN_EXTERNAL_TIMEOUT_MS = 500;
export const MAX_EXTERNAL_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_EXTERNAL_BYTES = 10 * 1024 * 1024;

export const CACHE_CONTROL = {
  immutableAsset: 'public, max-age=31536000, immutable',
  staticData: 'public, max-age=3600',
  privateRevalidate: 'private, no-cache',
  noCache: 'no-cache',
  noStore: 'no-store',
  broadcastList: 'public, max-age=30, stale-while-revalidate=60',
  broadcastRound: 'public, max-age=15, stale-while-revalidate=30',
  explorer: 'public, max-age=300, stale-while-revalidate=600',
  fallbackShort: 'public, max-age=15',
} as const;

export interface CacheControlOptions {
  visibility?: 'public' | 'private';
  maxAgeSec?: number;
  staleWhileRevalidateSec?: number;
  immutable?: boolean;
  noCache?: boolean;
  noStore?: boolean;
  mustRevalidate?: boolean;
}

export function buildCacheControl(opts: CacheControlOptions): string {
  if (opts.noStore) return 'no-store';
  const parts: string[] = [];
  if (opts.visibility) parts.push(opts.visibility);
  if (opts.noCache) {
    parts.push('no-cache');
  } else if (opts.maxAgeSec !== undefined && Number.isFinite(opts.maxAgeSec)) {
    parts.push(`max-age=${Math.max(0, Math.trunc(opts.maxAgeSec))}`);
  }
  if (
    !opts.noCache &&
    opts.staleWhileRevalidateSec !== undefined &&
    Number.isFinite(opts.staleWhileRevalidateSec) &&
    opts.staleWhileRevalidateSec > 0
  ) {
    parts.push(`stale-while-revalidate=${Math.trunc(opts.staleWhileRevalidateSec)}`);
  }
  if (opts.mustRevalidate) parts.push('must-revalidate');
  if (opts.immutable) parts.push('immutable');
  return parts.length > 0 ? parts.join(', ') : 'no-cache';
}

export function applySafeCacheHeaders(
  reply: FastifyReply,
  cacheControl: string,
  opts?: { etag?: string; vary?: string }
): void {
  reply.header('Cache-Control', cacheControl);
  reply.header('X-Content-Type-Options', 'nosniff');
  if (opts?.etag) {
    reply.header('ETag', opts.etag);
  }
  if (opts?.vary) {
    const existing = reply.getHeader('vary');
    if (!existing) {
      reply.header('Vary', opts.vary);
    } else {
      const current = Array.isArray(existing) ? existing.join(', ') : String(existing);
      const existingTokens = new Set(current.split(',').map((t) => t.trim().toLowerCase()));
      const additions = opts.vary
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && !existingTokens.has(t.toLowerCase()));
      if (additions.length > 0) {
        reply.header('Vary', `${current}, ${additions.join(', ')}`);
      }
    }
  }
}

export function sendApiError(reply: FastifyReply, statusCode: number, code: string, message: string) {
  return reply.code(statusCode).send({
    error: {
      code,
      message,
    },
  });
}

/** Computes a compact weak ETag (`W/"<16-hex>"`) suitable for JSON API responses. */
export function computeWeakEtag(input: string | Buffer): string {
  const digest = crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);
  return `W/"${digest}"`;
}

function stripWeakPrefix(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith('W/') || trimmed.startsWith('w/') ? trimmed.slice(2).trim() : trimmed;
}

/** RFC 9110 §8.8.3.2 weak ETag comparison against an `If-None-Match` header. */
export function isIfNoneMatchHit(ifNoneMatch: string | string[] | undefined, currentEtag: string): boolean {
  if (!ifNoneMatch) return false;
  const raw = Array.isArray(ifNoneMatch) ? ifNoneMatch.join(',') : ifNoneMatch;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed === '*') return true;
  const target = stripWeakPrefix(currentEtag);
  for (const candidate of trimmed.split(',')) {
    if (stripWeakPrefix(candidate) === target) return true;
  }
  return false;
}

/**
 * Serializes a JSON payload once, emits `ETag` + `Cache-Control`, and short-circuits
 * with `304 Not Modified` (0 body bytes) when `If-None-Match` matches.
 */
export function sendJsonWithEtag(
  req: FastifyRequest,
  reply: FastifyReply,
  payload: unknown,
  opts: { cacheControl: string; etagSeed?: string }
) {
  const serialized = JSON.stringify(payload);
  const etag = computeWeakEtag(opts.etagSeed ?? serialized);
  applySafeCacheHeaders(reply, opts.cacheControl, { etag });

  if (isIfNoneMatchHit(req.headers['if-none-match'], etag)) {
    return reply.code(304).send();
  }

  return reply.type('application/json; charset=utf-8').send(serialized);
}

export class ExternalFetchError extends Error {
  readonly url: string;
  readonly status: number | null;
  readonly timedOut: boolean;

  constructor(message: string, opts: { url: string; status?: number | null; timedOut?: boolean }) {
    super(message);
    this.name = 'ExternalFetchError';
    this.url = opts.url;
    this.status = opts.status ?? null;
    this.timedOut = Boolean(opts.timedOut);
  }
}

export interface ExternalFetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  accept?: string;
  method?: string;
  body?: BodyInit | null;
  signal?: AbortSignal;
  userAgent?: string;
  maxBytes?: number;
  /** Optional key to deduplicate concurrent external fetches via `coalesceInFlight`. */
  coalesceKey?: string;
  coalescer?: InFlightCoalescer;
}

export function clampTimeoutMs(timeoutMs?: number): number {
  if (timeoutMs === undefined || !Number.isFinite(timeoutMs)) {
    return DEFAULT_EXTERNAL_TIMEOUT_MS;
  }
  return Math.max(MIN_EXTERNAL_TIMEOUT_MS, Math.min(MAX_EXTERNAL_TIMEOUT_MS, Math.trunc(timeoutMs)));
}

function buildExternalHeaders(opts: Pick<ExternalFetchOptions, 'headers' | 'accept' | 'userAgent'>): Headers {
  const headers = new Headers(opts.headers);
  if (!headers.has('user-agent')) {
    headers.set('User-Agent', opts.userAgent ?? EXTERNAL_USER_AGENT);
  }
  if (opts.accept && !headers.has('accept')) {
    headers.set('Accept', opts.accept);
  }
  return headers;
}

function createTimeoutSignal(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSignal]);
  }
  const controller = new AbortController();
  const forward = (src: AbortSignal) => {
    if (!controller.signal.aborted) {
      controller.abort(src.reason);
    }
  };
  if (externalSignal.aborted) forward(externalSignal);
  else externalSignal.addEventListener('abort', () => forward(externalSignal), { once: true });
  timeoutSignal.addEventListener('abort', () => forward(timeoutSignal), { once: true });
  return controller.signal;
}

function isTimeoutAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'TimeoutError' || err.name === 'AbortError' || /timed?\s*out/i.test(err.message))
  );
}

/**
 * Executes an external HTTP fetch with a clamped timeout and safe default `User-Agent`.
 */
export async function fetchWithTimeout(
  url: string | URL,
  opts: Omit<ExternalFetchOptions, 'coalesceKey' | 'coalescer' | 'maxBytes'> = {}
): Promise<Response> {
  const urlStr = typeof url === 'string' ? url : url.toString();
  const timeoutMs = clampTimeoutMs(opts.timeoutMs);
  const signal = createTimeoutSignal(timeoutMs, opts.signal);
  const headers = buildExternalHeaders(opts);

  try {
    return await fetch(urlStr, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body,
      signal,
    });
  } catch (err) {
    const timedOut = isTimeoutAbortError(err);
    throw new ExternalFetchError(
      timedOut ? `External fetch timed out after ${timeoutMs}ms` : `External fetch failed: ${String(err)}`,
      { url: urlStr, status: null, timedOut }
    );
  }
}

/**
 * Fetches an external text resource with timeout, max-byte cap, and optional in-flight coalescing.
 */
export async function fetchTextWithTimeout(
  url: string | URL,
  opts: ExternalFetchOptions = {}
): Promise<string> {
  const urlStr = typeof url === 'string' ? url : url.toString();
  const maxBytes =
    opts.maxBytes !== undefined && Number.isFinite(opts.maxBytes) && opts.maxBytes > 0
      ? Math.trunc(opts.maxBytes)
      : DEFAULT_MAX_EXTERNAL_BYTES;

  const execute = async (): Promise<string> => {
    const res = await fetchWithTimeout(urlStr, opts);
    if (!res.ok) {
      throw new ExternalFetchError(`External HTTP ${res.status}`, {
        url: urlStr,
        status: res.status,
      });
    }
    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
        throw new ExternalFetchError(`External response exceeds maxBytes (${declaredBytes} > ${maxBytes})`, {
          url: urlStr,
          status: res.status,
        });
      }
    }
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new ExternalFetchError(`External response body exceeds maxBytes (${maxBytes})`, {
        url: urlStr,
        status: res.status,
      });
    }
    return text;
  };

  if (opts.coalesceKey) {
    return coalesceInFlight(opts.coalesceKey, execute, opts.coalescer);
  }
  return execute();
}

/**
 * Fetches and parses an external JSON resource with timeout, max-byte cap, and optional coalescing.
 */
export async function fetchJsonWithTimeout<T = unknown>(
  url: string | URL,
  opts: ExternalFetchOptions = {}
): Promise<T> {
  const urlStr = typeof url === 'string' ? url : url.toString();
  const execute = async (): Promise<T> => {
    const text = await fetchTextWithTimeout(urlStr, {
      ...opts,
      accept: opts.accept ?? 'application/json',
      coalesceKey: undefined,
    });
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ExternalFetchError('Invalid JSON payload from external upstream', {
        url: urlStr,
        status: 200,
      });
    }
  };

  if (opts.coalesceKey) {
    return coalesceInFlight(opts.coalesceKey, execute, opts.coalescer);
  }
  return execute();
}

import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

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
  reply.header('ETag', etag);
  reply.header('Cache-Control', opts.cacheControl);

  if (isIfNoneMatchHit(req.headers['if-none-match'], etag)) {
    return reply.code(304).send();
  }

  return reply.type('application/json; charset=utf-8').send(serialized);
}

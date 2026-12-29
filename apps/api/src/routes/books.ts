import fs from 'node:fs';
import path from 'node:path';
import type { BookBookmark, BookRecord } from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/sqlite.js';
import { BOOKS_DIR, ensureDirectories } from '../paths.js';
import { sendApiError } from '../utils/http.js';

function mapBook(r: Record<string, unknown>): BookRecord {
  const id = String(r.id);
  return {
    id,
    title: String(r.title),
    author: String(r.author ?? ''),
    filename: String(r.filename),
    url: `/api/books/${encodeURIComponent(id)}/file`,
    fileSize: Number(r.file_size ?? 0),
    totalPages: Number(r.total_pages ?? 0),
    currentPage: Number(r.current_page ?? 1),
    diagramScansCount: Number(r.diagram_scans_count ?? 0),
    createdAt: String(r.created_at),
  };
}

function mapBookmark(r: Record<string, unknown>): BookBookmark {
  return {
    id: String(r.id),
    bookId: String(r.book_id),
    page: Number(r.page),
    label: String(r.label),
    fen: r.fen ? String(r.fen) : null,
    pgn: r.pgn ? String(r.pgn) : null,
    note: String(r.note ?? ''),
    createdAt: String(r.created_at),
  };
}

export async function registerBookRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/books', async () => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM books ORDER BY created_at DESC').all();
    return {
      books: rows.map(mapBook),
    };
  });

  app.post('/api/books/upload', async (req, reply) => {
    ensureDirectories();
    const data = await req.file();
    if (!data) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'Debes adjuntar un archivo PDF.');
    }

    const original = data.filename || 'libro-ajedrez.pdf';
    if (!original.toLowerCase().endsWith('.pdf')) {
      return sendApiError(reply, 400, 'INVALID_FILE_TYPE', 'Solo se admiten archivos .pdf.');
    }

    const safeName = `${Date.now()}-${original.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const dest = path.join(BOOKS_DIR, safeName);
    const buf = await data.toBuffer();
    fs.writeFileSync(dest, buf);

    const fields = data.fields as Record<string, { value?: string } | undefined>;
    const customTitle = fields?.title?.value?.trim();
    const customAuthor = fields?.author?.value?.trim() ?? '';
    const title = customTitle || original.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
    const id = `book-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    const db = getDb();
    db.prepare(`
      INSERT INTO books (id, title, author, filename, file_size, total_pages, current_page, diagram_scans_count)
      VALUES (?, ?, ?, ?, ?, 0, 1, 0)
    `).run(id, title, customAuthor, safeName, buf.length);

    const row = db.prepare('SELECT * FROM books WHERE id = ?').get(id)!;
    return mapBook(row);
  });

  app.get('/api/books/:id/file', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const row = db.prepare('SELECT filename FROM books WHERE id = ?').get(id) as
      | { filename: string }
      | undefined;
    if (!row) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Libro no encontrado.');
    }

    const fullPath = path.join(BOOKS_DIR, path.basename(row.filename));
    if (!fs.existsSync(fullPath)) {
      return sendApiError(reply, 404, 'FILE_MISSING', 'Archivo PDF no encontrado en disco.');
    }

    const stat = fs.statSync(fullPath);
    const fileSize = stat.size;
    const rangeHeader = req.headers.range;

    reply.header('Content-Type', 'application/pdf');
    reply.header('Accept-Ranges', 'bytes');
    reply.header('Cache-Control', 'private, max-age=3600');

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(fileSize - 1, Number.parseInt(match[2], 10)) : fileSize - 1;
        if (start >= 0 && start <= end && end < fileSize) {
          reply.code(206);
          reply.header('Content-Range', `bytes ${start}-${end}/${fileSize}`);
          reply.header('Content-Length', String(end - start + 1));
          return reply.send(fs.createReadStream(fullPath, { start, end }));
        }
      }
    }

    reply.header('Content-Length', String(fileSize));
    return reply.send(fs.createReadStream(fullPath));
  });

  app.patch('/api/books/:id', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
    if (!existing) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Libro no encontrado.');
    }

    const body = (req.body ?? {}) as {
      title?: string;
      author?: string;
      currentPage?: number;
      totalPages?: number;
    };
    const sets: string[] = [];
    const vals: Array<string | number> = [];

    if (body.title !== undefined) {
      sets.push('title = ?');
      vals.push(body.title.trim());
    }
    if (body.author !== undefined) {
      sets.push('author = ?');
      vals.push(body.author.trim());
    }
    if (body.currentPage !== undefined) {
      sets.push('current_page = ?');
      vals.push(Math.max(1, Math.round(body.currentPage)));
    }
    if (body.totalPages !== undefined) {
      sets.push('total_pages = ?');
      vals.push(Math.max(0, Math.round(body.totalPages)));
    }
    if (sets.length > 0) {
      db.prepare(`UPDATE books SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    }

    const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(id)!;
    return mapBook(updated);
  });

  app.delete('/api/books/:id', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const row = db.prepare('SELECT filename FROM books WHERE id = ?').get(id) as
      | { filename: string }
      | undefined;
    if (row) {
      const fullPath = path.join(BOOKS_DIR, path.basename(row.filename));
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch {
          // ignore
        }
      }
    }
    db.prepare('DELETE FROM books WHERE id = ?').run(id);
    return { deleted: true };
  });

  app.get('/api/books/:id/bookmarks', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const rows = db
      .prepare('SELECT * FROM book_bookmarks WHERE book_id = ? ORDER BY page ASC, created_at DESC')
      .all(id);
    return {
      bookmarks: rows.map(mapBookmark),
    };
  });

  app.post('/api/books/:id/bookmarks', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const book = db.prepare('SELECT id FROM books WHERE id = ?').get(id);
    if (!book) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Libro no encontrado.');
    }

    const body = (req.body ?? {}) as {
      page?: number;
      label?: string;
      fen?: string;
      pgn?: string;
      note?: string;
    };
    const bmId = `bm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const page = Math.max(1, Number(body.page ?? 1));
    db.prepare(`
      INSERT INTO book_bookmarks (id, book_id, page, label, fen, pgn, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      bmId,
      id,
      page,
      body.label?.trim() || `Página ${page}`,
      body.fen ?? null,
      body.pgn ?? null,
      body.note ?? ''
    );

    const created = db.prepare('SELECT * FROM book_bookmarks WHERE id = ?').get(bmId)!;
    return mapBookmark(created);
  });

  app.delete('/api/books/bookmarks/:bookmarkId', async (req) => {
    const db = getDb();
    const { bookmarkId } = req.params as { bookmarkId: string };
    db.prepare('DELETE FROM book_bookmarks WHERE id = ?').run(bookmarkId);
    return { deleted: true };
  });
}

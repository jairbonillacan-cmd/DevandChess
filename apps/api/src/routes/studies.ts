import type { StudyChapter, StudyRecord } from '@escaque/shared';
import type { FastifyInstance } from 'fastify';
import { CLASSIC_GAMES, localizeClassicGame } from '../db/seeds/classics.js';
import { getDb } from '../db/sqlite.js';
import { sendApiError } from '../utils/http.js';

function resolveRequestLang(rawLang?: string): 'en' | 'es' {
  if (rawLang === 'en' || rawLang === 'es') return rawLang;
  try {
    const row = getDb().prepare('SELECT board_prefs_json FROM user_profile WHERE id = 1').get() as
      | { board_prefs_json?: string }
      | undefined;
    if (row?.board_prefs_json) {
      const parsed = JSON.parse(row.board_prefs_json) as { language?: string };
      if (parsed.language === 'es' || parsed.language === 'en') return parsed.language;
    }
  } catch {
    // fallback to default English
  }
  return 'en';
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function mapStudy(row: Record<string, unknown>, chapterCount?: number): StudyRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'personal') as StudyRecord['category'],
    createdAt: String(row.created_at),
    chapterCount,
  };
}

function mapChapter(row: Record<string, unknown>): StudyChapter {
  return {
    id: String(row.id),
    studyId: String(row.study_id),
    chapterOrder: Number(row.chapter_order),
    title: String(row.title),
    initialFen: String(row.initial_fen),
    pgn: String(row.pgn ?? ''),
    notes: String(row.notes ?? ''),
    guessMode: Boolean(row.guess_mode),
    playerColor: String(row.player_color) === 'black' ? 'black' : 'white',
  };
}

export async function registerStudyRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/studies', async () => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM studies ORDER BY created_at DESC').all();
    const countStmt = db.prepare('SELECT COUNT(*) AS cnt FROM study_chapters WHERE study_id = ?');

    return {
      studies: rows.map((r) => {
        const cnt = Number((countStmt.get(String(r.id)) as { cnt: number }).cnt);
        return mapStudy(r, cnt);
      }),
    };
  });

  app.post('/api/studies', async (req, reply) => {
    const db = getDb();
    const body = (req.body ?? {}) as { title?: string; description?: string; category?: string };
    if (!body.title?.trim()) {
      return sendApiError(reply, 400, 'INVALID_ARGS', 'El título del estudio es obligatorio.');
    }

    const id = `study-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const category = ['personal', 'classics', 'book', 'prep'].includes(body.category ?? '')
      ? body.category!
      : 'personal';

    db.prepare('INSERT INTO studies (id, title, description, category) VALUES (?, ?, ?, ?)').run(
      id,
      body.title.trim(),
      body.description?.trim() ?? '',
      category
    );

    const row = db.prepare('SELECT * FROM studies WHERE id = ?').get(id)!;
    return mapStudy(row, 0);
  });

  app.get('/api/studies/:id', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const study = db.prepare('SELECT * FROM studies WHERE id = ?').get(id);
    if (!study) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Estudio no encontrado.');
    }
    const chapters = db
      .prepare('SELECT * FROM study_chapters WHERE study_id = ? ORDER BY chapter_order ASC, id ASC')
      .all(id);

    return {
      study: mapStudy(study, chapters.length),
      chapters: chapters.map(mapChapter),
    };
  });

  app.post('/api/studies/:id/chapters', async (req, reply) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    const study = db.prepare('SELECT id FROM studies WHERE id = ?').get(id);
    if (!study) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Estudio no encontrado.');
    }

    const body = (req.body ?? {}) as {
      title?: string;
      initialFen?: string;
      pgn?: string;
      notes?: string;
      guessMode?: boolean;
      playerColor?: 'white' | 'black';
    };

    const maxOrder = db
      .prepare('SELECT COALESCE(MAX(chapter_order), 0) AS n FROM study_chapters WHERE study_id = ?')
      .get(id) as { n: number };
    const order = Number(maxOrder.n) + 1;
    const chId = `ch-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    db.prepare(`
      INSERT INTO study_chapters (id, study_id, chapter_order, title, initial_fen, pgn, notes, guess_mode, player_color)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      chId,
      id,
      order,
      body.title?.trim() || `Capítulo ${order}`,
      body.initialFen?.trim() || START_FEN,
      body.pgn ?? '',
      body.notes ?? '',
      body.guessMode ? 1 : 0,
      body.playerColor === 'black' ? 'black' : 'white'
    );

    const row = db.prepare('SELECT * FROM study_chapters WHERE id = ?').get(chId)!;
    return mapChapter(row);
  });

  app.patch('/api/studies/chapters/:chapterId', async (req, reply) => {
    const db = getDb();
    const { chapterId } = req.params as { chapterId: string };
    const existing = db.prepare('SELECT * FROM study_chapters WHERE id = ?').get(chapterId);
    if (!existing) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Capítulo no encontrado.');
    }

    const body = (req.body ?? {}) as Partial<StudyChapter>;
    const sets: string[] = [];
    const vals: Array<string | number> = [];

    if (body.title !== undefined) {
      sets.push('title = ?');
      vals.push(body.title.trim());
    }
    if (body.initialFen !== undefined) {
      sets.push('initial_fen = ?');
      vals.push(body.initialFen.trim());
    }
    if (body.pgn !== undefined) {
      sets.push('pgn = ?');
      vals.push(body.pgn);
    }
    if (body.notes !== undefined) {
      sets.push('notes = ?');
      vals.push(body.notes);
    }
    if (body.guessMode !== undefined) {
      sets.push('guess_mode = ?');
      vals.push(body.guessMode ? 1 : 0);
    }
    if (body.playerColor !== undefined) {
      sets.push('player_color = ?');
      vals.push(body.playerColor === 'black' ? 'black' : 'white');
    }
    if (body.chapterOrder !== undefined) {
      sets.push('chapter_order = ?');
      vals.push(Number(body.chapterOrder));
    }

    if (sets.length > 0) {
      db.prepare(`UPDATE study_chapters SET ${sets.join(', ')} WHERE id = ?`).run(...vals, chapterId);
    }

    const updated = db.prepare('SELECT * FROM study_chapters WHERE id = ?').get(chapterId)!;
    return mapChapter(updated);
  });

  app.delete('/api/studies/chapters/:chapterId', async (req) => {
    const db = getDb();
    const { chapterId } = req.params as { chapterId: string };
    db.prepare('DELETE FROM study_chapters WHERE id = ?').run(chapterId);
    return { deleted: true };
  });

  app.delete('/api/studies/:id', async (req) => {
    const db = getDb();
    const { id } = req.params as { id: string };
    db.prepare('DELETE FROM studies WHERE id = ?').run(id);
    return { deleted: true };
  });

  // ==================== 13 PARTIDAS CLÁSICAS ====================

  app.get('/api/classics', async (req) => {
    const { lang: rawLang } = (req.query ?? {}) as { lang?: string };
    const lang = resolveRequestLang(rawLang);
    return {
      classics: CLASSIC_GAMES.map((raw) => {
        const g = localizeClassicGame(raw, lang);
        return {
          id: g.id,
          title: g.title,
          white: g.white,
          black: g.black,
          year: g.year,
          event: g.event,
          eco: g.eco,
          theme: g.theme,
          playerColor: g.playerColor,
          intro: g.intro,
          moveCount: g.moves.length,
          keyMovesCount: g.moves.filter((m) => m.isKeyMove).length,
        };
      }),
    };
  });

  app.get('/api/classics/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { lang: rawLang } = (req.query ?? {}) as { lang?: string };
    const lang = resolveRequestLang(rawLang);
    const game = CLASSIC_GAMES.find((g) => g.id === id);
    if (!game) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Partida clásica no encontrada.');
    }
    return localizeClassicGame(game, lang);
  });
}

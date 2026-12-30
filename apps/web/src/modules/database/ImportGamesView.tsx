import { Plus } from 'lucide-solid';
import { createSignal, onCleanup, onMount } from 'solid-js';
import { DuSwitch } from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { profile, showToast } from '../../store/appStore';

export interface ImportGamesViewProps {
  onImported: (switchToGames?: boolean) => void;
}

export function ImportGamesView(props: ImportGamesViewProps) {
  let disposed = false;

  const [lichessUser, setLichessUser] = createSignal(profile()?.lichessUsername ?? '');
  const [chesscomUser, setChesscomUser] = createSignal(profile()?.chesscomUsername ?? '');
  const [asOpponent, setAsOpponent] = createSignal(false);
  const [syncing, setSyncing] = createSignal(false);
  const [pgnText, setPgnText] = createSignal('');

  onMount(() => {
    onCleanup(() => {
      disposed = true;
    });
  });

  const syncLichess = async () => {
    if (!lichessUser().trim()) return;
    setSyncing(true);
    try {
      const res = await api.post<{ imported: number; total?: number; totalFetched?: number }>(
        '/api/games/sync/lichess',
        {
          username: lichessUser().trim(),
          max: 30,
          tagAsOpponent: asOpponent(),
        }
      );
      if (disposed) return;
      showToast(
        tr(
          `Lichess: imported ${res.imported} new games.`,
          `Lichess: ${res.imported} partidas nuevas importadas.`
        ),
        'ok'
      );
      props.onImported(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Lichess sync failed.', 'Error sincronizando Lichess.'),
        'err'
      );
    } finally {
      if (!disposed) setSyncing(false);
    }
  };

  const syncChesscom = async () => {
    if (!chesscomUser().trim()) return;
    setSyncing(true);
    try {
      const res = await api.post<{ imported: number; total?: number; totalFetched?: number }>(
        '/api/games/sync/chesscom',
        {
          username: chesscomUser().trim(),
          max: 30,
          tagAsOpponent: asOpponent(),
        }
      );
      if (disposed) return;
      showToast(
        tr(
          `Chess.com: imported ${res.imported} new games.`,
          `Chess.com: ${res.imported} partidas nuevas importadas.`
        ),
        'ok'
      );
      props.onImported(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Chess.com sync failed.', 'Error sincronizando Chess.com.'),
        'err'
      );
    } finally {
      if (!disposed) setSyncing(false);
    }
  };

  const importPgn = async () => {
    if (!pgnText().trim()) return;
    try {
      await api.post('/api/games', { source: 'pgn', pgn: pgnText().trim() });
      setPgnText('');
      showToast(tr('PGN saved to local library.', 'Partida PGN guardada.'), 'ok');
      props.onImported(true);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not import PGN.', 'Error importando PGN.'),
        'err'
      );
    }
  };

  return (
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3.5">
        <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
          {tr('Public Profile Sync', 'Sincronización directa')}
        </h3>
        <DuSwitch
          checked={asOpponent()}
          onChange={setAsOpponent}
          label={tr('Tag imported games as opponent prep', 'Etiquetar como partidas de un rival')}
        />

        <div class="space-y-1.5">
          <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="sync-lichess">
            Lichess.org
          </label>
          <div class="flex items-center gap-2">
            <input
              id="sync-lichess"
              type="text"
              autocomplete="off"
              spellcheck={false}
              value={lichessUser()}
              onInput={(e) => setLichessUser(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && void syncLichess()}
              placeholder={tr('Lichess username…', 'Usuario en Lichess…')}
              class="flex-1 h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={syncing()}
              onClick={() => void syncLichess()}
              class="inline-flex h-9 items-center rounded-[9px] px-3.5 text-[12.5px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
              style={{
                background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                color: 'var(--md-sys-color-on-primary)',
              }}
            >
              {tr('Import 30', 'Importar 30')}
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="sync-chesscom">
            Chess.com
          </label>
          <div class="flex items-center gap-2">
            <input
              id="sync-chesscom"
              type="text"
              autocomplete="off"
              spellcheck={false}
              value={chesscomUser()}
              onInput={(e) => setChesscomUser(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && void syncChesscom()}
              placeholder={tr('Chess.com username…', 'Usuario en Chess.com…')}
              class="flex-1 h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={syncing()}
              onClick={() => void syncChesscom()}
              class="inline-flex h-9 items-center rounded-[9px] px-3.5 text-[12.5px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
              style={{
                background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                color: 'var(--md-sys-color-on-primary)',
              }}
            >
              {tr('Import 30', 'Importar 30')}
            </button>
          </div>
        </div>
      </div>

      <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3">
        <label class="block text-[14px] font-semibold text-[var(--text-primary)]" for="db-manual-pgn">
          {tr('Paste PGN', 'Pegar PGN')}
        </label>
        <textarea
          id="db-manual-pgn"
          rows={8}
          spellcheck={false}
          value={pgnText()}
          onInput={(e) => setPgnText(e.currentTarget.value)}
          placeholder={'[Event "Club Game"]\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5…'}
          class="w-full rounded-[10px] bg-[var(--bg-elevated)] p-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none resize-y"
          style={{ 'font-family': 'var(--app-mono-font)' }}
        />
        <button
          type="button"
          onClick={() => void importPgn()}
          class="inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] px-4 text-[13px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
          style={{
            background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
            color: 'var(--md-sys-color-on-primary)',
          }}
        >
          <Plus class="h-4 w-4" aria-hidden="true" />
          <span>{tr('Save PGN to Library', 'Guardar PGN en biblioteca')}</span>
        </button>
      </div>
    </div>
  );
}

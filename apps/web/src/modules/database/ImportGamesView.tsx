import { Download, Plus } from 'lucide-solid';
import { createSignal, onCleanup, onMount } from 'solid-js';
import {
  DuAsyncButton,
  DuBadge,
  DuMagneticSlider,
  DuSwitch,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { profile, showToast } from '../../store/appStore';

export interface ImportGamesViewProps {
  onImported: (switchToGames?: boolean) => void;
}

export function ImportGamesView(props: ImportGamesViewProps) {
  let disposed = false;
  let lichessInputEl: HTMLInputElement | undefined;
  let chesscomInputEl: HTMLInputElement | undefined;
  let pgnTextEl: HTMLTextAreaElement | undefined;
  let syncSectionEl: HTMLElement | undefined;

  const [lichessUser, setLichessUser] = createSignal(profile()?.lichessUsername ?? '');
  const [chesscomUser, setChesscomUser] = createSignal(profile()?.chesscomUsername ?? '');
  const [maxGames, setMaxGames] = createSignal(30);
  const [asOpponent, setAsOpponent] = createSignal(false);
  const [pgnText, setPgnText] = createSignal('');

  onMount(() => {
    onCleanup(() => {
      disposed = true;
    });
  });

  const syncLichess = async (): Promise<boolean> => {
    if (!lichessUser().trim()) {
      triggerErrorShake(lichessInputEl);
      lichessInputEl?.focus();
      return false;
    }
    try {
      const res = await api.post<{ imported: number; total?: number; totalFetched?: number }>(
        '/api/games/sync/lichess',
        {
          username: lichessUser().trim(),
          max: maxGames(),
          tagAsOpponent: asOpponent(),
        }
      );
      if (disposed) return false;
      triggerSpringPop(syncSectionEl);
      showToast(
        tr(
          `Lichess: imported ${res.imported} new games.`,
          `Lichess: ${res.imported} partidas nuevas importadas.`
        ),
        'ok'
      );
      props.onImported(false);
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Lichess sync failed.', 'Error sincronizando Lichess.'),
        'err'
      );
      return false;
    }
  };

  const syncChesscom = async (): Promise<boolean> => {
    if (!chesscomUser().trim()) {
      triggerErrorShake(chesscomInputEl);
      chesscomInputEl?.focus();
      return false;
    }
    try {
      const res = await api.post<{ imported: number; total?: number; totalFetched?: number }>(
        '/api/games/sync/chesscom',
        {
          username: chesscomUser().trim(),
          max: maxGames(),
          tagAsOpponent: asOpponent(),
        }
      );
      if (disposed) return false;
      triggerSpringPop(syncSectionEl);
      showToast(
        tr(
          `Chess.com: imported ${res.imported} new games.`,
          `Chess.com: ${res.imported} partidas nuevas importadas.`
        ),
        'ok'
      );
      props.onImported(false);
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Chess.com sync failed.', 'Error sincronizando Chess.com.'),
        'err'
      );
      return false;
    }
  };

  const importPgn = async (): Promise<boolean> => {
    if (!pgnText().trim()) {
      triggerErrorShake(pgnTextEl);
      pgnTextEl?.focus();
      return false;
    }
    try {
      await api.post('/api/games', { source: 'pgn', pgn: pgnText().trim() });
      setPgnText('');
      showToast(tr('PGN saved to local library.', 'Partida PGN guardada.'), 'ok');
      props.onImported(true);
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not import PGN.', 'Error importando PGN.'),
        'err'
      );
      return false;
    }
  };

  return (
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section
        ref={syncSectionEl}
        class="content-box surface-container-low"
        style={{ padding: '16px', gap: '14px' }}
      >
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
            {tr('Public Profile Sync', 'Sincronización directa')}
          </h3>
          <DuBadge tone="primary" size="xs">
            {tr('Public API', 'API pública')}
          </DuBadge>
        </div>

        <DuSwitch
          checked={asOpponent()}
          onChange={setAsOpponent}
          label={tr('Tag imported games as opponent prep', 'Etiquetar como partidas de un rival')}
        />

        <DuMagneticSlider
          label={tr('Recent games to fetch', 'Partidas recientes a importar')}
          value={maxGames()}
          min={10}
          max={100}
          step={10}
          snapPoints={[10, 30, 50, 100]}
          unit={tr('games', 'partidas')}
          onChange={setMaxGames}
        />

        <div class="space-y-1.5">
          <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="sync-lichess">
            Lichess.org
          </label>
          <div class="flex flex-wrap items-center gap-2">
            <input
              ref={lichessInputEl}
              id="sync-lichess"
              type="text"
              autocomplete="off"
              spellcheck={false}
              value={lichessUser()}
              onInput={(e) => setLichessUser(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && void syncLichess()}
              placeholder={tr('Lichess username…', 'Usuario en Lichess…')}
              class="style-2 min-w-[160px] flex-1"
            />
            <DuAsyncButton
              compact
              label={tr(`Import ${maxGames()}`, `Importar ${maxGames()}`)}
              loadingLabel={tr('Syncing…', 'Sincronizando…')}
              successLabel={tr('Synced', 'Listo')}
              icon={() => <Download class="h-3.5 w-3.5" aria-hidden="true" />}
              onAction={syncLichess}
              class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
            />
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="sync-chesscom">
            Chess.com
          </label>
          <div class="flex flex-wrap items-center gap-2">
            <input
              ref={chesscomInputEl}
              id="sync-chesscom"
              type="text"
              autocomplete="off"
              spellcheck={false}
              value={chesscomUser()}
              onInput={(e) => setChesscomUser(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && void syncChesscom()}
              placeholder={tr('Chess.com username…', 'Usuario en Chess.com…')}
              class="style-2 min-w-[160px] flex-1"
            />
            <DuAsyncButton
              compact
              label={tr(`Import ${maxGames()}`, `Importar ${maxGames()}`)}
              loadingLabel={tr('Syncing…', 'Sincronizando…')}
              successLabel={tr('Synced', 'Listo')}
              icon={() => <Download class="h-3.5 w-3.5" aria-hidden="true" />}
              onAction={syncChesscom}
              class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
            />
          </div>
        </div>
      </section>

      <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
        <div class="flex items-center justify-between gap-2">
          <label class="block text-[14px] font-semibold text-[var(--text-primary)]" for="db-manual-pgn">
            {tr('Paste PGN', 'Pegar PGN')}
          </label>
          <DuBadge tone="neutral" size="xs" mono>
            PGN
          </DuBadge>
        </div>
        <textarea
          ref={pgnTextEl}
          id="db-manual-pgn"
          rows={8}
          spellcheck={false}
          value={pgnText()}
          onInput={(e) => setPgnText(e.currentTarget.value)}
          placeholder={'[Event "Club Game"]\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5…'}
          class="style-2 full-width resize-y"
          style={{ 'font-family': 'var(--app-mono-font)' }}
        />
        <div class="flex">
          <DuAsyncButton
            compact
            label={tr('Save PGN to Library', 'Guardar PGN en biblioteca')}
            loadingLabel={tr('Saving…', 'Guardando…')}
            successLabel={tr('Saved', 'Guardado')}
            icon={() => <Plus class="h-4 w-4" aria-hidden="true" />}
            onAction={importPgn}
            class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
          />
        </div>
      </section>
    </div>
  );
}

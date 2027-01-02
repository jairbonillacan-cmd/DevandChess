import { ArrowRight, Download, FileUp, Plus, X } from 'lucide-solid';
import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js';
import {
  DuAsyncButton,
  DuBadge,
  DuMagneticSlider,
  DuPrettyChoice,
  DuRollingNumber,
  type PrettyChoiceOption,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { profile, showToast } from '../../store/appStore';

export interface ImportGamesViewProps {
  onImported: (switchToGames?: boolean) => void;
}

type SyncPlatform = 'lichess' | 'chesscom';
type ImportScope = 'self' | 'opponent';

interface SyncSummary {
  platform: SyncPlatform;
  username: string;
  imported: number;
  skipped: number;
  total: number;
}

export function ImportGamesView(props: ImportGamesViewProps) {
  let disposed = false;
  let userInputEl: HTMLInputElement | undefined;
  let syncActionWrapEl: HTMLDivElement | undefined;
  let pgnTextEl: HTMLTextAreaElement | undefined;
  let pgnFileInputEl: HTMLInputElement | undefined;
  let syncSectionEl: HTMLElement | undefined;

  let lichessTouched = false;
  let chesscomTouched = false;

  const [platform, setPlatform] = createSignal<SyncPlatform>('lichess');
  const [importScope, setImportScope] = createSignal<ImportScope>('self');
  const [lichessUser, setLichessUser] = createSignal(profile()?.lichessUsername ?? '');
  const [chesscomUser, setChesscomUser] = createSignal(profile()?.chesscomUsername ?? '');
  const [maxGames, setMaxGames] = createSignal(30);
  const [lastSync, setLastSync] = createSignal<SyncSummary | null>(null);
  const [pgnText, setPgnText] = createSignal('');

  onMount(() => {
    onCleanup(() => {
      disposed = true;
    });
  });

  // Sync saved handles cleanly if profile finishes loading after mount
  createEffect(() => {
    const p = profile();
    if (!p) return;
    if (!lichessTouched && p.lichessUsername && !lichessUser()) {
      setLichessUser(p.lichessUsername);
    }
    if (!chesscomTouched && p.chesscomUsername && !chesscomUser()) {
      setChesscomUser(p.chesscomUsername);
    }
  });

  const platformOptions = createMemo<readonly PrettyChoiceOption<SyncPlatform>[]>(() => [
    { id: 'lichess', label: 'Lichess' },
    { id: 'chesscom', label: 'Chess.com' },
  ]);

  const scopeOptions = createMemo<readonly PrettyChoiceOption<ImportScope>[]>(() => [
    { id: 'self', label: tr('My games', 'Mis partidas') },
    { id: 'opponent', label: tr('Opponent prep', 'Preparación rival') },
  ]);

  const activeUsername = () => (platform() === 'lichess' ? lichessUser() : chesscomUser());
  const setActiveUsername = (val: string) => {
    if (platform() === 'lichess') {
      lichessTouched = true;
      setLichessUser(val);
    } else {
      chesscomTouched = true;
      setChesscomUser(val);
    }
  };

  const pgnLineCount = createMemo(() => {
    const text = pgnText().trim();
    if (!text) return 0;
    return text.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
  });

  const syncSelectedPlatform = async (): Promise<boolean> => {
    const targetPlatform = platform();
    const username = activeUsername().trim();
    if (!username) {
      triggerErrorShake(userInputEl);
      userInputEl?.focus();
      return false;
    }

    const endpoint = targetPlatform === 'lichess' ? '/api/games/sync/lichess' : '/api/games/sync/chesscom';
    const platformName = targetPlatform === 'lichess' ? 'Lichess' : 'Chess.com';

    try {
      const res = await api.post<{
        imported: number;
        skipped?: number;
        total?: number;
        totalFetched?: number;
      }>(endpoint, {
        username,
        max: maxGames(),
        tagAsOpponent: importScope() === 'opponent',
      });
      if (disposed) return false;

      const total = res.total ?? res.totalFetched ?? res.imported;
      const skipped = res.skipped ?? Math.max(0, total - res.imported);
      setLastSync({
        platform: targetPlatform,
        username,
        imported: res.imported,
        skipped,
        total,
      });
      triggerSpringPop(syncSectionEl);
      showToast(
        tr(
          `${platformName}: imported ${res.imported} new games.`,
          `${platformName}: ${res.imported} partidas nuevas importadas.`
        ),
        'ok'
      );
      props.onImported(false);
      return true;
    } catch (err) {
      if (!disposed) {
        showToast(
          err instanceof Error
            ? err.message
            : tr(`${platformName} sync failed.`, `Error sincronizando ${platformName}.`),
          'err'
        );
      }
      return false;
    }
  };

  const triggerSyncButton = () => {
    syncActionWrapEl?.querySelector<HTMLButtonElement>('button')?.click();
  };

  const handlePgnFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      if (!disposed) {
        setPgnText(content.trim());
        pgnTextEl?.focus();
      }
    } catch {
      if (!disposed) {
        showToast(tr('Could not read PGN file.', 'No se pudo leer el archivo PGN.'), 'err');
      }
    } finally {
      input.value = '';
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
      if (disposed) return false;
      setPgnText('');
      showToast(tr('PGN saved to local library.', 'Partida PGN guardada.'), 'ok');
      props.onImported(true);
      return true;
    } catch (err) {
      if (!disposed) {
        showToast(
          err instanceof Error ? err.message : tr('Could not import PGN.', 'Error importando PGN.'),
          'err'
        );
      }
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
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
            {tr('Public Profile Sync', 'Sincronización directa')}
          </h3>
          <DuBadge tone="primary" size="xs">
            {tr('Public API', 'API pública')}
          </DuBadge>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="space-y-1">
            <div class="text-[11px] font-medium text-[var(--text-muted)]">{tr('Platform', 'Plataforma')}</div>
            <DuPrettyChoice
              compact
              ariaLabel={tr('Sync platform', 'Plataforma de sincronización')}
              value={platform()}
              onChange={setPlatform}
              options={platformOptions()}
            />
          </div>

          <div class="space-y-1">
            <div class="text-[11px] font-medium text-[var(--text-muted)]">
              {tr('Save as', 'Guardar como')}
            </div>
            <DuPrettyChoice
              compact
              ariaLabel={tr('Import category', 'Categoría de importación')}
              value={importScope()}
              onChange={setImportScope}
              options={scopeOptions()}
            />
          </div>
        </div>

        <DuMagneticSlider
          label={tr('Recent games to fetch', 'Partidas recientes a importar')}
          value={maxGames()}
          min={5}
          max={50}
          step={5}
          snapPoints={[10, 20, 30, 50]}
          unit={tr('games', 'partidas')}
          onChange={setMaxGames}
        />

        <div class="space-y-1.5">
          <label
            class="block text-[11.5px] font-medium text-[var(--text-secondary)]"
            for="sync-platform-user"
          >
            {platform() === 'lichess' ? 'Lichess.org' : 'Chess.com'}
          </label>
          <div class="flex flex-wrap items-center gap-2">
            <input
              ref={userInputEl}
              id="sync-platform-user"
              type="text"
              autocomplete="off"
              spellcheck={false}
              value={activeUsername()}
              onInput={(e) => setActiveUsername(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  triggerSyncButton();
                }
              }}
              placeholder={
                platform() === 'lichess'
                  ? tr('Lichess username…', 'Usuario en Lichess…')
                  : tr('Chess.com username…', 'Usuario en Chess.com…')
              }
              class="style-2 min-w-[160px] flex-1"
            />
            <div ref={syncActionWrapEl} class="inline-flex">
              <DuAsyncButton
                compact
                label={tr(`Import ${maxGames()}`, `Importar ${maxGames()}`)}
                loadingLabel={tr('Syncing…', 'Sincronizando…')}
                successLabel={tr('Synced', 'Listo')}
                icon={() => <Download class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={syncSelectedPlatform}
                class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
              />
            </div>
          </div>
        </div>

        <Show when={lastSync()}>
          {(summary) => (
            <div class="dc-row-card flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div class="flex flex-wrap items-center gap-2 tabular-nums">
                <DuBadge tone="success" size="xs" mono>
                  +<DuRollingNumber value={summary().imported} /> {tr('new', 'nuevas')}
                </DuBadge>
                <span class="text-[var(--text-secondary)]">
                  {summary().username} · <DuRollingNumber value={summary().skipped} />{' '}
                  {tr('already saved', 'ya guardadas')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => props.onImported(true)}
                class="dc-tool-btn dc-tool-btn--compact"
              >
                <span>{tr('View games', 'Ver partidas')}</span>
                <ArrowRight class="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </Show>
      </section>

      <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label class="block text-[14px] font-semibold text-[var(--text-primary)]" for="db-manual-pgn">
            {tr('Paste PGN', 'Pegar PGN')}
          </label>
          <div class="flex items-center gap-1.5">
            <Show
              when={pgnLineCount() > 0}
              fallback={
                <DuBadge tone="neutral" size="xs" mono>
                  PGN
                </DuBadge>
              }
            >
              <DuBadge tone="primary" size="xs" mono>
                <DuRollingNumber value={pgnLineCount()} /> {tr('lines', 'líneas')}
              </DuBadge>
            </Show>
            <input
              ref={pgnFileInputEl}
              type="file"
              accept=".pgn,.txt"
              class="hidden"
              onChange={(e) => void handlePgnFile(e)}
            />
            <button
              type="button"
              onClick={() => pgnFileInputEl?.click()}
              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
            >
              <FileUp class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Load .pgn', 'Cargar .pgn')}</span>
            </button>
          </div>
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
        <div class="flex flex-wrap items-center justify-between gap-2">
          <DuAsyncButton
            compact
            label={tr('Save PGN to Library', 'Guardar PGN en biblioteca')}
            loadingLabel={tr('Saving…', 'Guardando…')}
            successLabel={tr('Saved', 'Guardado')}
            icon={() => <Plus class="h-4 w-4" aria-hidden="true" />}
            onAction={importPgn}
            class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
          />
          <Show when={pgnText().trim().length > 0}>
            <button
              type="button"
              onClick={() => setPgnText('')}
              class="dc-tool-btn dc-tool-btn--compact"
              aria-label={tr('Clear PGN text', 'Limpiar texto PGN')}
            >
              <X class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Clear', 'Limpiar')}</span>
            </button>
          </Show>
        </div>
      </section>
    </div>
  );
}

import { closeModal, ensureLiquidGooFilter, openModal, wireAccessibleDialog } from 'devand-ui';
import type { CopyBundle } from '../data/content';

type ModalIconName = 'content_copy' | 'check' | 'error' | 'close';

const MODAL_ICONS: Record<ModalIconName, string> = {
  content_copy:
    '<rect class="du-fill" x="9" y="8" width="10" height="12" rx="2"/><path d="M6 16H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h8.5A1.5 1.5 0 0 1 15 5v1"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  error: '<circle class="du-fill" cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
};

function renderModalIcon(
  name: ModalIconName,
  opts: { size?: number; filled?: boolean; className?: string } = {}
): string {
  const { size, filled = false, className = '' } = opts;
  const classes = ['du-icon'];
  if (filled) classes.push('filled');
  if (className) classes.push(className);
  const styleAttr = size ? ` style="--md-icon-size:${size}px"` : '';
  return `<svg class="${classes.join(' ')}" viewBox="0 0 24 24" aria-hidden="true"${styleAttr}>${MODAL_ICONS[name]}</svg>`;
}

interface QuickStartStep {
  readonly id: string;
  readonly command: string;
}

const QUICK_START_STEPS: readonly QuickStartStep[] = [
  {
    id: 'clone',
    command: 'git clone https://github.com/jairbonillacan-cmd/DevandChess.git\nSet-Location DevandChess',
  },
  {
    id: 'setup',
    command: 'bun install\n.\\scripts\\setup-engines.ps1\nbun run build',
  },
  {
    id: 'run',
    command: '.\\scripts\\launch\\DevandChess.ps1',
  },
];

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export interface OpenQuickstartOptions {
  originEl: HTMLElement | null;
  variant: 'liquid-goo' | 'radial-origin';
  modalCopy: CopyBundle['modal'];
  quickStartLabels: readonly string[];
  githubRepoUrl: string;
  onCopySuccess: (message: string) => void;
}

let cachedDialog: HTMLDialogElement | null = null;
let lastAnnouncement = '';
const copyTimers = new WeakMap<HTMLButtonElement, number>();
let activeCopy: CopyBundle['modal'] | null = null;
let activeOnCopySuccess: ((message: string) => void) | null = null;

function ensureDialog(): HTMLDialogElement {
  if (cachedDialog?.isConnected) return cachedDialog;

  ensureLiquidGooFilter();
  const dialog = document.createElement('dialog');
  dialog.id = 'quickstart-dialog';
  dialog.className = 'du-dialog du-dialog--stage';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'quickstart-title');
  document.body.appendChild(dialog);
  wireAccessibleDialog(dialog);

  dialog.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('#btn-close-quickstart, #btn-done-quickstart')) {
      void closeModal(dialog);
      return;
    }

    const copyBtn = target?.closest<HTMLButtonElement>('.btn-icon-swap[data-copy-target]');
    if (!copyBtn || !activeCopy) return;
    const modalCopy = activeCopy;
    const onSuccess = activeOnCopySuccess;

    void (async () => {
      const targetId = copyBtn.dataset.copyTarget ?? '';
      const codeEl = document.getElementById(targetId);
      const text = codeEl?.textContent?.trim() ?? '';
      if (!text) return;

      let ok = true;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        ok = legacyCopy(text);
      }

      const existingTimer = copyTimers.get(copyBtn);
      if (existingTimer) window.clearTimeout(existingTimer);

      const labelEl = copyBtn.querySelector('.swap-label');
      const statusEl = copyBtn.nextElementSibling;
      const msg = ok ? modalCopy.copied : modalCopy.copyFailed;
      const announced = msg === lastAnnouncement ? `${msg}\u00A0` : msg;
      lastAnnouncement = msg;

      copyBtn.classList.add('is-swapping');
      window.setTimeout(() => {
        const iconEl = copyBtn.querySelector('.swap-icon');
        if (iconEl) {
          iconEl.outerHTML = renderModalIcon(ok ? 'check' : 'error', {
            size: 15,
            filled: ok,
            className: 'swap-icon',
          });
        }
        if (labelEl) labelEl.textContent = msg;
        if (statusEl) statusEl.textContent = announced;
        copyBtn.classList.remove('is-swapping');

        if (ok) onSuccess?.(modalCopy.copyToast);

        const resetTimer = window.setTimeout(() => {
          copyBtn.classList.add('is-swapping');
          window.setTimeout(() => {
            const curIcon = copyBtn.querySelector('.swap-icon');
            if (curIcon) {
              curIcon.outerHTML = renderModalIcon('content_copy', { size: 15, className: 'swap-icon' });
            }
            if (labelEl) labelEl.textContent = activeCopy?.copy ?? modalCopy.copy;
            if (statusEl) statusEl.textContent = '';
            copyBtn.classList.remove('is-swapping');
          }, 120);
        }, 1700);
        copyTimers.set(copyBtn, resetTimer);
      }, 120);
    })();
  });

  cachedDialog = dialog;
  return dialog;
}

export function openQuickstartModal(opts: OpenQuickstartOptions): void {
  const { originEl, variant, modalCopy, quickStartLabels, githubRepoUrl, onCopySuccess } = opts;
  const dialog = ensureDialog();
  if (dialog.open) return;

  activeCopy = modalCopy;
  activeOnCopySuccess = onCopySuccess;

  const quickStartHtml = QUICK_START_STEPS.map((step, idx) => {
    const stepLabel = quickStartLabels[idx] ?? '';
    return `
      <div class="dc-cmd-block">
        <div class="dc-cmd-block__head">
          <span class="dc-cmd-block__label">${escapeHtml(stepLabel)}</span>
          <span class="dc-copy-wrap">
            <button
              type="button"
              class="style-7 slim btn-icon-swap"
              data-copy-target="cmd-${escapeHtml(step.id)}"
              aria-label="${escapeHtml(modalCopy.copy)} ${escapeHtml(stepLabel)}"
            >
              ${renderModalIcon('content_copy', { size: 15, className: 'swap-icon' })}
              <span class="swap-label">${escapeHtml(modalCopy.copy)}</span>
            </button>
            <span class="dc-sr-only" role="status" aria-live="polite"></span>
          </span>
        </div>
        <pre class="dc-cmd-block__code"><code id="cmd-${escapeHtml(step.id)}">${escapeHtml(step.command)}</code></pre>
      </div>`;
  }).join('');

  dialog.innerHTML = `
    <div class="modal-window-container">
      <div class="modal-window d2-modal-surface">
        <div class="dc-modal-head">
          <div>
            <h2 id="quickstart-title" class="dc-modal-title">${escapeHtml(modalCopy.title)}</h2>
            <p class="dc-modal-subtitle">${escapeHtml(modalCopy.subtitle)}</p>
          </div>
          <button
            type="button"
            id="btn-close-quickstart"
            class="style-7 for-icon small rounded"
            aria-label="${escapeHtml(modalCopy.closeAria)}"
          >
            ${renderModalIcon('close', { size: 18 })}
          </button>
        </div>

        <div class="dc-modal-req">
          <strong>${escapeHtml(modalCopy.requirementsLabel)}:</strong> ${escapeHtml(modalCopy.requirementsText)}
        </div>

        <div class="dc-cmd-list">${quickStartHtml}</div>

        <div class="dc-modal-footer">
          <a
            class="style-7 rounded primary-container on-primary-container-text"
            href="${escapeHtml(githubRepoUrl)}"
            target="_blank"
            rel="noopener noreferrer"
          >
            ${escapeHtml(modalCopy.viewSource)}
          </a>
          <button type="button" id="btn-done-quickstart" class="style-7 rounded">
            ${escapeHtml(modalCopy.close)}
          </button>
        </div>
      </div>
    </div>`;

  openModal(dialog, { originEl, variant });
}

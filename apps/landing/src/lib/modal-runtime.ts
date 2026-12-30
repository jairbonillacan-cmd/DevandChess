import '../styles/modal.css';
import { closeModal, ensureLiquidGooFilter, openModal, wireAccessibleDialog } from 'devand-ui';
import type { CopyBundle } from '../data/content';

type ModalIconName = 'content_copy' | 'check' | 'check_circle' | 'error' | 'info' | 'close';

const MODAL_ICONS: Record<ModalIconName, string> = {
  content_copy:
    '<rect class="du-fill" x="9" y="8" width="10" height="12" rx="2"/><path d="M6 16H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h8.5A1.5 1.5 0 0 1 15 5v1"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  check_circle: '<circle class="du-fill" cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.8-5"/>',
  error: '<circle class="du-fill" cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/>',
  info: '<circle class="du-fill" cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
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

function getMotionScale(): number {
  if (
    document.documentElement.dataset.reducedMotion === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return 0;
  }
  const raw = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')
  );
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

const TOAST_ICONS: Record<'info' | 'success' | 'error', ModalIconName> = {
  info: 'info',
  success: 'check_circle',
  error: 'error',
};

let toastInitialized = false;
let toastLayerEl: HTMLDivElement | null = null;
let toastStackEl: HTMLDivElement | null = null;
let toastAnnouncerEl: HTMLDivElement | null = null;
const queuedToasts: Array<{ message: string; variant: 'info' | 'success' | 'error'; duration: number }> = [];

function showCopyToast(message: string, variant: 'info' | 'success' | 'error' = 'success', duration = 2000) {
  if (!toastInitialized) {
    toastInitialized = true;
    toastLayerEl = document.createElement('div');
    toastLayerEl.id = 'du-toast-layer';
    toastLayerEl.className = 'dut-layer';
    toastLayerEl.setAttribute('popover', 'manual');
    toastLayerEl.setAttribute('role', 'region');
    toastLayerEl.setAttribute('aria-label', 'Notifications');
    toastStackEl = document.createElement('div');
    toastStackEl.id = 'du-toast-stack';
    toastStackEl.className = 'dut-stack';
    toastLayerEl.appendChild(toastStackEl);
    document.body.appendChild(toastLayerEl);

    toastAnnouncerEl = document.createElement('div');
    toastAnnouncerEl.id = 'du-toast-announcer';
    toastAnnouncerEl.className = 'sr-only';
    toastAnnouncerEl.setAttribute('role', 'status');
    toastAnnouncerEl.setAttribute('aria-live', 'polite');
    toastAnnouncerEl.setAttribute('aria-atomic', 'true');
    document.body.appendChild(toastAnnouncerEl);

    document.addEventListener(
      'close',
      (event) => {
        if (
          event.target instanceof HTMLDialogElement &&
          queuedToasts.length &&
          !document.querySelector('dialog:modal')
        ) {
          for (const item of queuedToasts.splice(0, queuedToasts.length)) {
            showCopyToast(item.message, item.variant, item.duration);
          }
        }
      },
      { capture: true }
    );
  }

  if (document.querySelector('dialog:modal')) {
    queuedToasts.push({ message, variant, duration });
    return;
  }

  const stackEl = toastStackEl!;
  const layerEl = toastLayerEl!;
  const syncPopover = () => {
    try {
      if (stackEl.children.length > 0 && !layerEl.matches(':popover-open')) layerEl.showPopover();
      else if (stackEl.children.length === 0 && layerEl.matches(':popover-open')) layerEl.hidePopover();
    } catch {
      // Popover API fallback
    }
  };

  while (stackEl.children.length >= 2) {
    stackEl.firstElementChild?.remove();
  }

  const toast = document.createElement('div');
  toast.className = 'dut-toast';
  toast.innerHTML = `<div class="dut-shell dut-variant-${variant}"><div class="dut-body"><div class="dut-content">${renderModalIcon(TOAST_ICONS[variant], { size: 18, filled: true, className: 'dut-icon' })}<span class="dut-message"></span></div><button class="dut-close" type="button" aria-label="Close notification">${renderModalIcon('close', { size: 16 })}</button></div></div>`;
  const msgEl = toast.querySelector('.dut-message');
  if (msgEl) msgEl.textContent = message;

  stackEl.appendChild(toast);
  syncPopover();

  const nav = navigator as Navigator & { ariaNotify?: (text: string) => void };
  if (typeof nav.ariaNotify === 'function') {
    nav.ariaNotify(message);
  } else if (toastAnnouncerEl) {
    toastAnnouncerEl.textContent = '';
    requestAnimationFrame(() => {
      if (toastAnnouncerEl) toastAnnouncerEl.textContent = message;
    });
  }

  const scale = getMotionScale();
  if (scale > 0) {
    toast.animate(
      [
        { opacity: 0, transform: 'translateY(14px) scale(0.95)', filter: 'blur(4px)' },
        { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0px)' },
      ],
      { duration: 220 * scale, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
    );
  }

  let timer: number | null = null;
  const dismiss = (): void => {
    if (!toast.isConnected) return;
    if (timer !== null) window.clearTimeout(timer);
    const s = getMotionScale();
    if (s === 0) {
      toast.remove();
      syncPopover();
      return;
    }
    toast
      .animate(
        [
          { opacity: 1, transform: 'translateY(0) scale(1)' },
          { opacity: 0, transform: 'translateY(10px) scale(0.95)' },
        ],
        { duration: 160 * s, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }
      )
      .finished.catch(() => {})
      .finally(() => {
        toast.remove();
        syncPopover();
      });
  };

  toast.querySelector('.dut-close')?.addEventListener('click', dismiss);
  timer = window.setTimeout(dismiss, duration * Math.max(1, scale || 1));
}

function buildQuickStartScript(comments: readonly [string, string, string]): string {
  return [
    `# ${comments[0]}`,
    'git clone https://github.com/jairbonillacan-cmd/DevandChess.git',
    'Set-Location DevandChess',
    '',
    `# ${comments[1]}`,
    'bun install',
    '.\\scripts\\setup-engines.ps1',
    'bun run build',
    '',
    `# ${comments[2]}`,
    '.\\scripts\\launch\\DevandChess.ps1',
  ].join('\n');
}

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
  quickStartComments: readonly [string, string, string];
  githubRepoUrl: string;
}

let cachedDialog: HTMLDialogElement | null = null;
let lastAnnouncement = '';
const copyTimers = new WeakMap<HTMLButtonElement, number>();
let activeCopy: CopyBundle['modal'] | null = null;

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

        if (ok) showCopyToast(modalCopy.copyToast, 'success', 2000);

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
  const { originEl, variant, modalCopy, quickStartComments, githubRepoUrl } = opts;
  const dialog = ensureDialog();
  if (dialog.open) return;

  activeCopy = modalCopy;
  const fullScript = buildQuickStartScript(quickStartComments);

  dialog.innerHTML = `
    <div class="modal-window-container">
      <div class="modal-window">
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

        <p class="dc-modal-req">
          <strong>${escapeHtml(modalCopy.requirementsLabel)}:</strong> ${escapeHtml(modalCopy.requirementsText)}
        </p>

        <div class="dc-cmd-block">
          <div class="dc-cmd-block__head">
            <span class="dc-cmd-block__label" translate="no">PowerShell</span>
            <span class="dc-copy-wrap">
              <button
                type="button"
                class="style-7 slim btn-icon-swap"
                data-copy-target="cmd-quickstart-all"
                autofocus
              >
                ${renderModalIcon('content_copy', { size: 15, className: 'swap-icon' })}
                <span class="swap-label">${escapeHtml(modalCopy.copy)}</span>
              </button>
              <span class="dc-sr-only" role="status" aria-live="polite"></span>
            </span>
          </div>
          <pre class="dc-cmd-block__code"><code id="cmd-quickstart-all" translate="no">${escapeHtml(fullScript)}</code></pre>
        </div>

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

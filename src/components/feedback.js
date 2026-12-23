import { esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { pauseSmoothScroll } from '../lib/master-ux.js';
import { renderAnnotatedSkeleton } from './annotation-ui.js';
let toastStack = null;
function ensureToastStack() {
  const openDialog = document.querySelector('dialog[open]');
  const host = openDialog || document.body;
  if (toastStack && toastStack.isConnected && toastStack.parentElement === host) return toastStack;
  if (toastStack) toastStack.remove();
  toastStack = document.createElement('div');
  toastStack.id = 'wcToastStack';
  toastStack.className = 'wc-toast-stack';
  toastStack.setAttribute('aria-live', 'polite');
  host.appendChild(toastStack);
  return toastStack;
}
export function showToast(message, tone = 'info', duration = 3000) {
  const stack = ensureToastStack();
  const iconName = tone === 'error' ? 'warning' : (tone === 'success' ? 'check-circle' : 'bolt');
  const item = document.createElement('button');
  item.type = 'button';
  item.className = `wc-toast ${tone}`;
  item.setAttribute('role', 'status');
  item.setAttribute('aria-label', `${message}（点击关闭提示）`);
  item.innerHTML = `
    <span class="row-sm min-w-0">
      ${iconSvg(iconName, 'sm')}
      <span class="truncate">${esc(message)}</span> </span> <span aria-hidden="true" class="shrink-0 muted">${iconSvg('x', 'sm')}</span>
  `;
  stack.innerHTML = '';
  stack.appendChild(item);
  let removed = false;
  const dismiss = () => {
    if (removed) return;
    removed = true;
    clearTimeout(timer);
    item.remove();
  };
  item.addEventListener('click', dismiss);
  const ms = Number.isFinite(Number(duration)) && Number(duration) > 0 ? Number(duration) : 3000;
  const timer = setTimeout(dismiss, ms);
  return dismiss;
}
export function wireDialogLightDismiss(dialog) {
  if (!dialog || dialog._wcLightDismissWired) return;
  dialog._wcLightDismissWired = true;
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const isOutside = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
  dialog.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e) && dialog.open) dialog.close(); });
}
let openDialogCount = 0;
function lockPageScroll() {
  openDialogCount += 1;
  if (openDialogCount === 1) {
    document.documentElement.classList.add('wc-dialog-open');
    document.body.classList.add('wc-dialog-open');
    pauseSmoothScroll(true);
  }
}
function unlockPageScroll() {
  openDialogCount = Math.max(0, openDialogCount - 1);
  if (openDialogCount === 0) {
    document.documentElement.classList.remove('wc-dialog-open');
    document.body.classList.remove('wc-dialog-open');
    pauseSmoothScroll(false);
  }
}
export function openSheetDialog({ id, title, bodyHtml, footerHtml = '', onMount }) {
  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const existing = id ? document.getElementById(id) : null;
  if (existing) {
    if (existing.open) {
      try { existing.close(); } catch { existing.remove(); unlockPageScroll(); }
    } else { existing.remove(); }
  }
  const dialog = document.createElement('dialog');
  if (id) dialog.id = id;
  dialog.className = 'wc-dialog';
  dialog.setAttribute('closedby', 'any');
  const titleId = `${id || 'dlg'}-title-${Date.now().toString(36)}`;
  dialog.setAttribute('aria-labelledby', titleId);
  dialog.innerHTML = `
    <div class="wc-dialog-shell"><header class="wc-dialog-head"><h2 class="heading-6" id="${titleId}">${esc(title)}</h2><form method="dialog"><button class="btn quiet icon-only" value="cancel" aria-label="关闭窗口">${iconSvg('x')}</button> </form></header><div class="wc-dialog-body">${bodyHtml}</div>
      ${footerHtml ? `<footer class="wc-dialog-foot">${footerHtml}</footer>` : ''}
    </div>
  `;
  document.body.appendChild(dialog);
  wireDialogLightDismiss(dialog);
  let unlocked = false;
  const releaseLock = () => {
    if (unlocked) return;
    unlocked = true;
    unlockPageScroll();
  };
  dialog.addEventListener('close', () => {
    releaseLock();
    dialog.returnValue = '';
    setTimeout(() => {
      dialog.remove();
      if (prevFocus && document.contains(prevFocus)) {
        try { prevFocus.focus({ preventScroll: true }); } catch { try { prevFocus.focus(); } catch {} }
      }
    }, 30);
  });
  lockPageScroll();
  try {
    dialog.showModal();
  } catch {
    releaseLock();
    dialog.remove();
    return dialog;
  }
  if (typeof onMount === 'function') onMount(dialog);
  requestAnimationFrame(() => {
    const firstFocusable = dialog.querySelector('input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])');
    if (firstFocusable && !dialog.contains(document.activeElement)) {
      try { firstFocusable.focus(); } catch {}
    }
  });
  return dialog;
}
export function renderEmptyState({ icon = 'compass', title, desc, actionLabel = '', actionId = '' }) {
  return `
    <div class="wc-empty"><div class="wc-empty-art">${iconSvg(icon, 'lg')}</div><div class="stack-xs" style="max-width:400px;"><h3 class="title-2">${esc(title)}</h3><p class="body-6 muted">${esc(desc)}</p></div>
      ${actionLabel ? `<button type="button" class="btn primary sm" ${actionId ? `id="${esc(actionId)}"` : ''} data-empty-act="1">${esc(actionLabel)}</button>` : ''}
    </div>
  `;
}
export function renderSkeletonCards(count = 4) { return renderAnnotatedSkeleton('list', count); }
export async function withBusyButton(btn, busyText, fn) {
  if (!btn) return fn();
  if (btn.disabled) return undefined;
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = busyText;
  try { return await fn(); }
  finally { btn.disabled = false; btn.textContent = orig; }
}
export function openConfirmDialog({ id, title, messageHtml, caveatHtml = '', confirmLabel = '确认', busyLabel = '处理中…', cancelLabel = '取消', danger = true, onConfirm }) {
  return openSheetDialog({
    id,
    title,
    bodyHtml: `<div class="stack-sm"><p class="body-6">${messageHtml}</p>${caveatHtml ? `<div class="ev-card-caveat">${caveatHtml}</div>` : ''}</div>`,
    footerHtml: `<button type="button" class="btn ghost sm" data-confirm-cancel="1">${esc(cancelLabel)}</button> <button type="button" class="btn ${danger ? 'danger' : 'primary'} sm" data-confirm-ok="1">${esc(confirmLabel)}</button>`,
    onMount(dlg) {
      const cancelBtn = dlg.querySelector('[data-confirm-cancel]');
      try { cancelBtn?.focus(); } catch {}
      cancelBtn?.addEventListener('click', () => dlg.close());
      const okBtn = dlg.querySelector('[data-confirm-ok]');
      okBtn?.addEventListener('click', () => withBusyButton(okBtn, busyLabel, async () => {
        const res = typeof onConfirm === 'function' ? await onConfirm(dlg) : true;
        if (res !== false && dlg.open) dlg.close();
      }));
    }
  });
}
export async function copyTextWithToast(text, successMsg = '已复制到剪贴板', failMsg = '复制失败，请手动选中复制', failTone = 'error') {
  const str = String(text ?? '');
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      showToast(successMsg, 'success');
      return true;
    }
  } catch {}
  try {
    if (typeof document !== 'undefined' && document.body) {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
      ta.remove();
      if (ok) {
        showToast(successMsg, 'success');
        return true;
      }
    }
  } catch {}
  showToast(failMsg, failTone);
  return false;
}

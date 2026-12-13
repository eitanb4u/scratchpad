/** Small shared UI pieces: toasts, a confirm dialog, and popovers that close on outside click. */
import { h } from './util';
import { t } from './i18n';

let toastHost: HTMLElement;

export function initUi(host: HTMLElement) {
  toastHost = host;
}

export function toast(text: string, action?: { label: string; run: () => void }, ms = 4200) {
  const el = h('div', { class: 'toast', role: 'status' }, h('span', {}, text));
  if (action)
    el.append(
      h('button', {
        type: 'button',
        class: 'toast-btn',
        onclick: () => {
          action.run();
          close();
        },
      }, action.label),
    );
  toastHost.append(el);
  requestAnimationFrame(() => el.classList.add('is-on'));
  const timer = setTimeout(close, ms);
  function close() {
    clearTimeout(timer);
    el.classList.remove('is-on');
    setTimeout(() => el.remove(), 260);
  }
}

/** A native <dialog>, so focus trapping and Esc come for free. */
export function confirmDialog(text: string): Promise<boolean> {
  return new Promise((resolve) => {
    const yes = h('button', { type: 'submit', class: 'btn btn-primary', value: 'yes' }, t.confirm.yes);
    const no = h('button', { type: 'submit', class: 'btn', value: 'no' }, t.confirm.no);
    const form = h('form', { method: 'dialog', class: 'dialog-body' }, h('p', {}, text), h('div', { class: 'dialog-actions' }, no, yes));
    const dlg = h('dialog', { class: 'dialog' }, form) as HTMLDialogElement;
    document.body.append(dlg);
    dlg.addEventListener('close', () => {
      resolve(dlg.returnValue === 'yes');
      dlg.remove();
    });
    dlg.showModal();
    no.focus();
  });
}

/** Toggle a popover anchored under a button. Closes on outside click and Esc. */
export function popover(button: HTMLElement, panel: HTMLElement) {
  const close = () => {
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  };
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-haspopup', 'true');
  panel.hidden = true;
  button.addEventListener('click', () => {
    const open = panel.hidden;
    document.dispatchEvent(new CustomEvent('popover:close'));
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('popover:close', close);
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target as Node) && !button.contains(e.target as Node)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      close();
      button.focus();
    }
  });
  return close;
}

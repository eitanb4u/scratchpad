/**
 * The launcher dock: your most-used sites and desktop apps, one click away.
 * Apps open through their app link (claude://, vscode://, …) with the web address as a backup.
 */
import type { LaunchLink } from './types';
import { commit, state } from './store';
import { t } from './i18n';
import { h, normaliseAppLink, normaliseUrl, uid } from './util';
import { icon } from './icons';
import { toast } from './ui';
import { react } from './items';

let host: HTMLElement;
let editing = false;
let tip: HTMLElement;

export function initDock(el: HTMLElement) {
  host = el;
  tip = h('div', { class: 'dock-tip', role: 'tooltip', hidden: true });
  document.body.append(tip);
  build();
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

function hue(s: string) {
  let n = 0;
  for (const ch of s) n = (n * 31 + ch.charCodeAt(0)) % 360;
  return n;
}

function face(l: LaunchLink) {
  const letters = (l.icon || l.name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1) || '?').slice(0, 4);
  const fallback = h('span', { class: 'tile-letter', style: `--h:${hue(l.name)}` }, letters);
  if (l.icon || !state.settings.siteIcons) return fallback;
  const img = h('img', {
    class: 'tile-img',
    alt: '',
    width: 32,
    height: 32,
    loading: 'lazy',
    referrerpolicy: 'no-referrer',
    draggable: 'false',
    // Google's favicon service; given the full address it tells Drive, Gmail and Play apart.
    src: `https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=64&url=${encodeURIComponent(new URL(l.url).origin + new URL(l.url).pathname)}`,
  }) as HTMLImageElement;
  img.addEventListener('error', () => img.replaceWith(fallback));
  return img;
}

export function build() {
  host.replaceChildren();
  host.classList.toggle('is-editing', editing);
  host.setAttribute('aria-label', t.dock.label);
  const list = h('ul', { class: 'dock-list' });
  state.links.forEach((l) => list.append(tile(l)));

  const add = h('button', { type: 'button', class: 'dock-tool', title: t.dock.add, 'aria-label': t.dock.add, html: icon('plus'), onclick: () => editLink() });
  const edit = h('button', {
    type: 'button',
    class: 'dock-tool',
    title: editing ? t.dock.done : t.dock.edit,
    'aria-label': editing ? t.dock.done : t.dock.edit,
    'aria-pressed': String(editing),
    html: icon(editing ? 'check' : 'edit'),
    onclick: () => {
      editing = !editing;
      build();
    },
  });
  host.append(list, h('div', { class: 'dock-tools' }, add, edit));
}

function tile(l: LaunchLink) {
  const btn = h(
    'button',
    { type: 'button', class: 'tile', 'aria-label': l.name + (l.app ? ` (${t.dock.openApp})` : '') },
    face(l),
    l.app ? h('span', { class: 'tile-app', 'aria-hidden': 'true' }) : null,
  );
  const remove = h('button', {
    type: 'button',
    class: 'tile-remove',
    title: t.dock.remove,
    'aria-label': `${t.dock.remove}: ${l.name}`,
    html: icon('x'),
    onclick: () => removeLink(l.id),
  });
  const li = h('li', { class: 'dock-item', 'data-id': l.id }, btn, editing ? remove : null);

  btn.addEventListener('click', (e) => {
    if (suppress) return;
    if (editing) return editLink(l);
    if (e.ctrlKey || e.metaKey || e.shiftKey || !l.app) openWeb(l);
    else openApp(l);
  });
  btn.addEventListener('auxclick', (e) => {
    if (e.button === 1) openWeb(l);
  });
  btn.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    contextMenu(l, e.clientX, e.clientY);
  });
  const show = () => showTip(btn, l.name);
  btn.addEventListener('pointerenter', show);
  btn.addEventListener('focus', show);
  btn.addEventListener('pointerleave', hideTip);
  btn.addEventListener('blur', hideTip);
  if (editing) reorderable(li);
  return li;
}

function removeLink(id: string) {
  hideTip();
  commit('links', (s) => (s.links = s.links.filter((x) => x.id !== id)), { undo: false });
  build();
}

/* ── Opening ── */
function openWeb(l: LaunchLink) {
  react('launch');
  window.open(l.url, '_blank', 'noopener');
}

function openApp(l: LaunchLink) {
  if (!l.app) return openWeb(l);
  react('launch');
  // When the app takes over, the page loses focus. If it never does, the app link
  // probably isn't installed: offer the web version instead of opening it twice.
  let left = false;
  const onBlur = () => (left = true);
  addEventListener('blur', onBlur, { once: true });
  if (/firefox/i.test(navigator.userAgent)) {
    // Firefox shows an error page for unknown schemes at the top level; a frame stays quiet.
    const f = h('iframe', { hidden: true, src: l.app });
    document.body.append(f);
    setTimeout(() => f.remove(), 3000);
  } else {
    const a = h('a', { href: l.app });
    a.click();
  }
  setTimeout(() => {
    removeEventListener('blur', onBlur);
    if (!left && document.visibilityState === 'visible')
      toast(`${l.name}: ${t.dock.appTried}`, { label: t.dock.openWeb, run: () => openWeb(l) }, 6000);
  }, 2200);
}

/* ── Tooltip and right-click menu ── */
function showTip(anchor: HTMLElement, text: string) {
  tip.textContent = text;
  tip.hidden = false;
  const r = anchor.getBoundingClientRect();
  const w = tip.offsetWidth;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 10}px`;
}
function hideTip() {
  tip.hidden = true;
}

function contextMenu(l: LaunchLink, x: number, y: number) {
  hideTip();
  document.querySelector('.ctx-menu')?.remove();
  const close = () => {
    menu.remove();
    removeEventListener('pointerdown', outside, true);
    removeEventListener('keydown', esc, true);
  };
  const item = (ic: string, label: string, run: () => void, cls = '') =>
    h('button', { type: 'button', role: 'menuitem', class: `menu-item ${cls}`, onclick: () => (close(), run()) }, h('span', { html: icon(ic) }), label);
  const menu = h(
    'div',
    { class: 'ctx-menu', role: 'menu' },
    l.app ? item('app', t.dock.openApp, () => openApp(l)) : null,
    item('globe', t.dock.openWeb, () => openWeb(l)),
    item('edit', t.dock.editItem, () => editLink(l)),
    item('trash', t.dock.remove, () => removeLink(l.id), 'is-danger'),
  );
  document.body.append(menu);
  menu.style.left = `${Math.min(x, innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${Math.max(8, y - menu.offsetHeight - 6)}px`;
  (menu.querySelector('button') as HTMLButtonElement).focus();
  const outside = (e: Event) => !menu.contains(e.target as Node) && close();
  const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', esc, true);
}

/* ── Drag to reorder (in edit mode) ── */
let suppress = false;
function reorderable(li: HTMLElement) {
  li.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.tile-remove')) return;
    const list = li.parentElement!;
    const sx = e.clientX;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - sx) < 6) return;
      if (!moved) {
        moved = true;
        li.classList.add('is-moving');
        hideTip();
      }
      li.style.translate = `${ev.clientX - sx}px 0`;
      const siblings = [...list.children].filter((c) => c !== li) as HTMLElement[];
      const before = siblings.find((c) => {
        const r = c.getBoundingClientRect();
        const mid = r.left + r.width / 2;
        return document.dir === 'rtl' ? ev.clientX > mid : ev.clientX < mid;
      });
      const startRect = li.getBoundingClientRect();
      if (before) list.insertBefore(li, before);
      else list.append(li);
      // keep the tile under the pointer after it moves in the DOM
      const newRect = li.getBoundingClientRect();
      const offset = parseFloat(li.style.translate) || 0;
      li.style.translate = `${offset - (newRect.left - startRect.left)}px 0`;
    };
    const onUp = () => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      li.classList.remove('is-moving');
      li.style.translate = '';
      if (!moved) return;
      suppress = true;
      setTimeout(() => (suppress = false), 50);
      const order = [...list.children].map((c) => (c as HTMLElement).dataset.id);
      commit('links', (s) => s.links.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)), { undo: false });
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  });
}

/* ── Add / edit form ── */
function editLink(l?: LaunchLink) {
  hideTip();
  const field = (label: string, hint: string, input: HTMLInputElement) =>
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, h('span', { class: 'field-hint' }, hint));
  const name = h('input', { type: 'text', required: true, maxlength: 60, value: l?.name ?? '', dir: 'auto', autocomplete: 'off' }) as HTMLInputElement;
  const url = h('input', { type: 'text', required: true, inputmode: 'url', value: l?.url ?? '', dir: 'ltr', placeholder: 'https://', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const app = h('input', { type: 'text', value: l?.app ?? '', dir: 'ltr', placeholder: 'claude://', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const ic = h('input', { type: 'text', maxlength: 4, value: l?.icon ?? '', autocomplete: 'off', class: 'field-short' }) as HTMLInputElement;
  const error = h('p', { class: 'field-error', role: 'alert' });

  // Fill the name from the address when it's empty: "linkedin.com" → "Linkedin".
  url.addEventListener('change', () => {
    if (name.value.trim()) return;
    const host = hostOf(normaliseUrl(url.value) ?? '').replace(/^www\./, '');
    const base = host.split('.')[0] ?? '';
    name.value = base.charAt(0).toUpperCase() + base.slice(1);
  });

  const save = h('button', { type: 'submit', class: 'btn btn-primary', value: 'save' }, t.linkForm.save);
  const cancel = h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, t.linkForm.cancel);
  const del = l
    ? h('button', {
        type: 'button',
        class: 'btn btn-danger',
        onclick: () => {
          dlg.close();
          removeLink(l.id);
        },
      }, t.linkForm.delete)
    : null;
  const form = h(
    'form',
    { class: 'dialog-body', method: 'dialog', novalidate: true },
    h('h2', {}, l ? t.linkForm.editTitle : t.linkForm.addTitle),
    field(t.linkForm.url, t.linkForm.urlHint, url),
    field(t.linkForm.name, '', name),
    field(t.linkForm.app, t.linkForm.appHint, app),
    field(t.linkForm.icon, t.linkForm.iconHint, ic),
    error,
    h('div', { class: 'dialog-actions' }, del, h('span', { class: 'spacer' }), cancel, save),
  );
  const dlg = h('dialog', { class: 'dialog' }, form) as HTMLDialogElement;

  form.addEventListener('submit', (e) => {
    const okUrl = normaliseUrl(url.value);
    const okApp = app.value.trim() ? normaliseAppLink(app.value) : '';
    if (!okUrl) {
      e.preventDefault();
      error.textContent = t.linkForm.badUrl;
      url.focus();
      return;
    }
    if (okApp === null) {
      e.preventDefault();
      error.textContent = t.linkForm.badApp;
      app.focus();
      return;
    }
    const next: LaunchLink = {
      id: l?.id ?? uid(),
      name: name.value.trim() || hostOf(okUrl),
      url: okUrl,
      ...(okApp ? { app: okApp } : {}),
      ...(ic.value.trim() ? { icon: ic.value.trim() } : {}),
    };
    commit(
      'links',
      (s) => {
        const i = s.links.findIndex((x) => x.id === next.id);
        if (i >= 0) s.links[i] = next;
        else s.links.push(next);
      },
      { undo: false },
    );
    build();
  });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  (l ? name : url).focus();
}

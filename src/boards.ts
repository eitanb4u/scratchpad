/**
 * Several boards ("Hardware", "Work", "Ideas"…), each with its own notes, drawings and view.
 * Shown as tabs next to Bug's name tag. The launcher dock is shared by all boards.
 */
import type { BoardData } from './types';
import { commit, forgetHistory, on, state, switchTo } from './store';
import { t } from './i18n';
import { h, uid } from './util';
import { icon } from './icons';
import { confirmDialog, toast } from './ui';
import { centreOn } from './camera';

const tabs = h('div', { class: 'tabs pill', role: 'tablist' });

export const tabsElement = () => tabs;

export function initBoards() {
  on((why) => {
    if (why === 'board' || why === 'boards' || why === 'import') render();
  });
  render();
}

const announce = (created = false) => document.dispatchEvent(new CustomEvent('board:switch', { detail: { created } }));

function go(id: string, created = false) {
  if (id === state.active) return;
  switchTo(id);
  announce(created);
}

/** Next (+1) or previous (-1) board, wrapping around. */
export function cycle(dir: 1 | -1) {
  const i = state.boards.findIndex((b) => b.id === state.active);
  const n = state.boards.length;
  if (n < 2) return;
  go(state.boards[(i + dir + n) % n]!.id);
}

export function addBoard() {
  const names = new Set(state.boards.map((b) => b.name));
  let n = state.boards.length + 1;
  while (names.has(`${t.boards.named} ${n}`)) n++;
  const board: BoardData = { id: uid(), name: `${t.boards.named} ${n}`, items: [], ink: [], camera: centreOn(0, 0, 1) };
  commit('boards', (s) => s.boards.push(board), { undo: false });
  go(board.id, true);
  startRename(board.id);
}

function rename(id: string, name: string) {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40);
  const b = state.boards.find((x) => x.id === id);
  if (!b || !clean || clean === b.name) return render();
  commit('boards', () => (b.name = clean), { undo: false });
}

async function removeBoard(id: string) {
  const i = state.boards.findIndex((b) => b.id === id);
  const b = state.boards[i];
  if (!b || state.boards.length < 2) return;
  if ((b.items.length || b.ink.length) && !(await confirmDialog(t.boards.confirmDelete.replace('{name}', b.name)))) return;
  const wasActive = state.active === id;
  if (wasActive) go(state.boards[i + 1]?.id ?? state.boards[i - 1]!.id);
  commit('boards', (s) => (s.boards = s.boards.filter((x) => x.id !== id)), { undo: false });
  forgetHistory(id);
  toast(t.boards.deleted, {
    label: t.toast.undo,
    run: () => {
      if (state.boards.some((x) => x.id === id)) return;
      commit('boards', (s) => s.boards.splice(Math.min(i, s.boards.length), 0, b), { undo: false });
      if (wasActive) go(id);
    },
  }, 7000);
}

/* ── The tabs ── */
function render() {
  if (tabs.querySelector('.tab-rename')) return; // don't yank the field out from under you
  tabs.setAttribute('aria-label', t.boards.label);
  tabs.replaceChildren(
    ...state.boards.map((b) => {
      const tab = h(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'tab',
          'data-board': b.id,
          'aria-selected': String(b.id === state.active),
          title: `${b.name}\n${t.boards.hint}`,
          onclick: () => go(b.id),
          ondblclick: () => startRename(b.id),
        },
        h('span', { class: 'tab-name' }, b.name),
      );
      tab.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        menu(b.id, e.clientX, e.clientY);
      });
      tab.addEventListener('keydown', (e) => {
        if (e.key === 'F2') startRename(b.id);
        if (e.key === 'Delete') void removeBoard(b.id);
      });
      return tab;
    }),
    h('button', { type: 'button', class: 'tab-add', title: t.boards.add, 'aria-label': t.boards.add, html: icon('plus'), onclick: addBoard }),
  );
  revealActive();
}

function revealActive() {
  const tab = tabs.querySelector<HTMLElement>('.tab[aria-selected="true"]');
  if (!tab) return;
  requestAnimationFrame(() => {
    // Scroll only the tab strip (scrollIntoView could also shift the whole page).
    const r = tab.getBoundingClientRect();
    const c = tabs.getBoundingClientRect();
    if (r.left < c.left) tabs.scrollLeft -= c.left - r.left + 8;
    else if (r.right > c.right) tabs.scrollLeft += r.right - c.right + 8;
  });
}

export function startRename(id: string) {
  const tab = tabs.querySelector<HTMLElement>(`.tab[data-board="${id}"]`);
  const b = state.boards.find((x) => x.id === id);
  if (!tab || !b) return;
  const input = h('input', { class: 'tab-rename', type: 'text', value: b.name, maxlength: 40, dir: 'auto', 'aria-label': t.boards.rename }) as HTMLInputElement;
  let done = false;
  const finish = (save: boolean) => {
    if (done) return;
    done = true;
    input.remove();
    if (save) rename(id, input.value);
    else render();
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  tab.replaceChildren(input);
  input.focus({ preventScroll: true });
  input.select();
}

function menu(id: string, x: number, y: number) {
  document.querySelector('.ctx-menu')?.remove();
  const close = () => {
    m.remove();
    removeEventListener('pointerdown', outside, true);
    removeEventListener('keydown', esc, true);
  };
  const item = (ic: string, label: string, run: () => void, cls = '') =>
    h('button', { type: 'button', role: 'menuitem', class: `menu-item ${cls}`, onclick: () => (close(), run()) }, h('span', { html: icon(ic) }), label);
  const m = h(
    'div',
    { class: 'ctx-menu', role: 'menu' },
    item('edit', t.boards.rename, () => startRename(id)),
    state.boards.length > 1 ? item('trash', t.boards.remove, () => void removeBoard(id), 'is-danger') : null,
  );
  document.body.append(m);
  m.style.left = `${Math.min(x, innerWidth - m.offsetWidth - 8)}px`;
  m.style.top = `${Math.min(y + 6, innerHeight - m.offsetHeight - 8)}px`;
  m.querySelector('button')?.focus();
  const outside = (e: Event) => !m.contains(e.target as Node) && close();
  const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', esc, true);
}

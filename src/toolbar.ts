/** The floating top bar: tools, brush, undo/redo, zoom, and the menu. Plus keyboard shortcuts. */
import { t, setLang } from './i18n';
import { h, typing } from './util';
import { icon, BUG_FACE } from './icons';
import { commit, state, undo, redo, canUndo, canRedo, on } from './store';
import { brush, INK_COLORS, INK_SIZES, inkBoxes, isPickTool, type Tool } from './ink';
import { currentTool, onTool, setTool } from './board';
import { addImages, addList, addNote, boxes, restyleEditingText } from './items';
import { deleteSelection, hasSelection } from './picker';
import { clearSelection, selectAll } from './selection';
import { cycle, tabsElement } from './boards';
import { zoomBy, resetZoom, fitAll, onCamera } from './camera';
import { popover, toast, confirmDialog } from './ui';
import { download, pickFile, restoreImages, sanitize } from './backup';
import { replaceAll, saved } from './store';
import type { BugMode, Lang, MatColor } from './types';

const REPO = 'https://github.com/eitanb4u/scratchpad';

let host: HTMLElement;
let rebuildAll: () => void;

export function initToolbar(el: HTMLElement, rebuild: () => void) {
  host = el;
  rebuildAll = rebuild;
  build();
  shortcuts();
  on(syncHistory);
  onTool(syncTool);
  onCamera(syncZoom);
}

const toolBtn = (tool: Tool, name: string, key: string) =>
  h('button', {
    type: 'button',
    class: 'tb-btn',
    'data-tool': tool,
    title: `${name} (${key})`,
    'aria-label': name,
    'aria-pressed': 'false',
    html: icon(tool),
    onclick: () => setTool(tool),
  });

const actionBtn = (name: string, ic: string, run: () => void, extra: Record<string, string> = {}) =>
  h('button', { type: 'button', class: 'tb-btn', title: name, 'aria-label': name, html: icon(ic), onclick: run, ...extra });

export function build() {
  const menuWasOpen = !!host.querySelector('.menu-panel:not([hidden])');
  host.replaceChildren();
  const brand = h(
    'a',
    { class: 'brand pill', href: REPO, target: '_blank', rel: 'noopener', title: t.menu.source },
    h('span', { class: 'brand-face', html: BUG_FACE }),
    h('span', { class: 'brand-text' }, h('strong', {}, t.title), h('small', {}, t.home)),
  );

  const tools = h(
    'div',
    { class: 'pill tools', role: 'toolbar', 'aria-label': t.title },
    toolBtn('hand', t.tools.hand, 'H'),
    toolBtn('select', t.tools.select, 'V'),
    toolBtn('pen', t.tools.pen, 'P'),
    toolBtn('marker', t.tools.marker, 'M'),
    toolBtn('eraser', t.tools.eraser, 'E'),
    h('span', { class: 'tb-sep' }),
    toolBtn('rect', t.tools.rect, 'R'),
    toolBtn('ellipse', t.tools.ellipse, 'O'),
    toolBtn('arrow', t.tools.arrow, 'A'),
    toolBtn('text', t.tools.text, 'T'),
    h('span', { class: 'tb-sep' }),
    actionBtn(`${t.tools.note} (N)`, 'note', addNote, { class: 'tb-btn tb-add' }),
    actionBtn(`${t.tools.list} (L)`, 'list', addList, { class: 'tb-btn tb-add' }),
    actionBtn(`${t.tools.image} (I)`, 'image', pickImages, { class: 'tb-btn tb-add' }),
    h('span', { class: 'tb-sep' }),
    actionBtn(`${t.tools.undo} (Ctrl+Z)`, 'undo', () => undo(), { 'data-undo': '' }),
    actionBtn(`${t.tools.redo} (Ctrl+Y)`, 'redo', () => redo(), { 'data-redo': '' }),
  );

  const swatches = INK_COLORS.map((c) =>
    h('button', {
      type: 'button',
      class: 'ink-swatch',
      style: `--c:${c}`,
      'data-color': c,
      title: c,
      'aria-label': `${t.tools.color} ${c}`,
      onclick: () => {
        brush.color = c;
        syncBrush();
        restyleEditingText();
      },
    }),
  );
  const sizes = INK_SIZES.map((s) =>
    h(
      'button',
      {
        type: 'button',
        class: 'ink-size',
        'data-size': String(s),
        'aria-label': `${t.tools.size} ${s}`,
        title: `${t.tools.size} ${s}`,
        onclick: () => {
          brush.size = s;
          syncBrush();
          restyleEditingText();
        },
      },
      h('i', { style: `--s:${Math.min(16, s + 2)}px` }),
    ),
  );
  const brushBar = h('div', { class: 'pill brush', hidden: true }, ...swatches, h('span', { class: 'tb-sep' }), ...sizes);
  // Keep the focus where it is, so you can restyle a text while writing it.
  brushBar.addEventListener('mousedown', (e) => e.preventDefault());

  const zoom = h(
    'div',
    { class: 'pill zoom' },
    actionBtn(t.zoom.out, 'minus', () => zoomBy(1 / 1.25)),
    h('button', { type: 'button', class: 'tb-btn zoom-pct', title: `${t.zoom.reset} (0)`, 'aria-label': t.zoom.reset, onclick: resetZoom }, '100%'),
    actionBtn(t.zoom.in, 'plus', () => zoomBy(1.25)),
    actionBtn(`${t.zoom.fit} (1)`, 'fit', showAll),
  );

  const menuBtn = actionBtn(t.menu.open, 'menu', () => {}, { class: 'tb-btn menu-btn' });
  const panel = menuPanel();
  popover(menuBtn, panel);
  const right = h('div', { class: 'top-right' }, zoom, h('div', { class: 'pill menu-wrap' }, menuBtn, panel));

  host.append(h('div', { class: 'top-left' }, brand, tabsElement()), h('div', { class: 'top-center' }, tools, brushBar), right);
  syncTool(currentTool());
  syncBrush();
  syncHistory();
  syncZoom();
  if (menuWasOpen) menuBtn.click(); // keep the menu open while you try settings
}

function seg<T extends string>(name: string, options: [T, string][], value: T, onPick: (v: T) => void, cls = '') {
  return h(
    'div',
    { class: `seg ${cls}`, role: 'radiogroup', 'aria-label': name },
    ...options.map(([v, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          class: `seg-btn ${cls ? `${cls}-${v}` : ''}`,
          'aria-checked': String(v === value),
          title: label,
          onclick: () => onPick(v),
        },
        cls === 'matpick' ? '' : label,
      ),
    ),
  );
}

function menuPanel() {
  const s = state.settings;
  const set = (fn: () => void) => {
    commit('settings', fn, { undo: false });
    rebuildAll();
  };
  const row = (label: string, ...kids: (Node | string)[]) => h('div', { class: 'menu-row' }, h('p', { class: 'menu-label' }, label), ...kids);
  const item = (ic: string, label: string, run: () => void, cls = '') =>
    h('button', { type: 'button', class: `menu-item ${cls}`, onclick: run }, h('span', { html: icon(ic) }), label);

  const iconsToggle = h('input', { type: 'checkbox', checked: s.siteIcons }) as HTMLInputElement;
  iconsToggle.addEventListener('change', () => set(() => (state.settings.siteIcons = iconsToggle.checked)));

  return h(
    'div',
    { class: 'menu-panel', role: 'dialog', 'aria-label': t.menu.open },
    row(t.menu.language, seg<Lang>(t.menu.language, [['en', 'English'], ['he', 'עברית']], s.lang, (v) => set(() => { state.settings.lang = v; setLang(v); }))),
    row(
      t.menu.mat,
      seg<MatColor>(
        t.menu.mat,
        (['green', 'graphite', 'blue', 'clay'] as MatColor[]).map((m) => [m, t.menu.mats[m]]),
        s.mat,
        (v) => set(() => (state.settings.mat = v)),
        'matpick',
      ),
    ),
    row(
      t.menu.bug,
      seg<BugMode>(
        t.menu.bug,
        (['lively', 'calm', 'sit', 'away'] as BugMode[]).map((m) => [m, t.menu.bugModes[m]]),
        s.bug,
        (v) => set(() => (state.settings.bug = v)),
        'bugmode',
      ),
      h('p', { class: 'menu-hint' }, t.menu.bugHint),
    ),
    h(
      'label',
      { class: 'menu-row menu-toggle' },
      h('span', {}, h('span', { class: 'menu-label' }, t.menu.siteIcons), h('span', { class: 'menu-hint' }, t.menu.siteIconsHint)),
      iconsToggle,
    ),
    h('p', { class: 'menu-label menu-group' }, t.menu.backup),
    item('download', t.menu.export, () => {
      void download(saved()).then(() => toast(t.toast.exported));
    }),
    item('upload', t.menu.import, importBackup),
    h('hr'),
    item('keyboard', t.menu.shortcuts, showShortcuts),
    item('trash', t.menu.clear, clearBoard, 'is-danger'),
    h('a', { class: 'menu-item', href: REPO, target: '_blank', rel: 'noopener' }, h('span', { html: icon('github') }), t.menu.source),
  );
}

async function importBackup() {
  const raw = await pickFile();
  if (raw === undefined) return;
  const next = sanitize(raw, state);
  if (!next) return toast(t.toast.badFile);
  if (!(await confirmDialog(t.confirm.import))) return;
  await restoreImages(raw);
  replaceAll(next);
  setLang(next.settings.lang);
  rebuildAll();
  showAll();
  toast(t.toast.imported);
}

async function clearBoard() {
  if (!state.items.length && !state.ink.length) return;
  if (!(await confirmDialog(t.confirm.clear))) return;
  commit('clear', (s) => {
    s.items = [];
    s.ink = [];
  });
  toast(t.toast.cleared, { label: t.toast.undo, run: () => undo() }, 6000);
}

function showShortcuts() {
  document.dispatchEvent(new CustomEvent('popover:close'));
  const rows = t.shortcuts.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v)));
  const close = h('button', { type: 'submit', class: 'btn btn-primary' }, 'OK');
  const dlg = h(
    'dialog',
    { class: 'dialog' },
    h('form', { method: 'dialog', class: 'dialog-body' }, h('h2', {}, t.menu.shortcuts), h('table', { class: 'keys' }, ...rows), h('div', { class: 'dialog-actions' }, close)),
  ) as HTMLDialogElement;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

export const showAll = () => fitAll([...boxes(), ...inkBoxes()]);

function pickImages() {
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true }) as HTMLInputElement;
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    if (files.length) void addImages(files);
  });
  input.click();
}

/* ── Keeping the buttons in step ── */
function syncTool(tool: Tool) {
  host.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
  const bar = host.querySelector<HTMLElement>('.brush');
  if (bar) bar.hidden = isPickTool(tool) || tool === 'eraser';
}
function syncBrush() {
  host.querySelectorAll<HTMLElement>('.ink-swatch').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === brush.color)));
  host.querySelectorAll<HTMLElement>('.ink-size').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.size) === brush.size)));
  host.style.setProperty('--brush', brush.color);
}
function syncHistory() {
  const u = host.querySelector<HTMLButtonElement>('[data-undo]');
  const r = host.querySelector<HTMLButtonElement>('[data-redo]');
  if (u) u.disabled = !canUndo();
  if (r) r.disabled = !canRedo();
}
function syncZoom() {
  const pct = host.querySelector('.zoom-pct');
  if (pct) pct.textContent = `${Math.round(state.camera.z * 100)}%`;
}

/* ── Keyboard ── */
function shortcuts() {
  // Matched on the physical key (e.code), so shortcuts also work with a Hebrew keyboard layout.
  const keys: Record<string, () => void> = {
    KeyH: () => setTool('hand'),
    KeyV: () => setTool('select'),
    KeyP: () => setTool('pen'),
    KeyM: () => setTool('marker'),
    KeyE: () => setTool('eraser'),
    KeyT: () => setTool('text'),
    KeyR: () => setTool('rect'),
    KeyO: () => setTool('ellipse'),
    KeyA: () => setTool('arrow'),
    KeyN: addNote,
    KeyL: addList,
    KeyI: pickImages,
    Digit0: resetZoom,
    Numpad0: resetZoom,
    Digit1: showAll,
    Numpad1: showAll,
    Equal: () => zoomBy(1.25),
    NumpadAdd: () => zoomBy(1.25),
    Minus: () => zoomBy(1 / 1.25),
    NumpadSubtract: () => zoomBy(1 / 1.25),
  };
  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.code;
    if (mod && k === 'KeyZ' && !typing(e)) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && (k === 'ArrowRight' || k === 'ArrowLeft') && !typing(e)) {
      e.preventDefault();
      // "Next" is further along the reading direction: to the left in Hebrew.
      const forward = (k === 'ArrowRight') !== (document.documentElement.dir === 'rtl');
      cycle(forward ? 1 : -1);
      return;
    }
    if (mod && k === 'KeyA' && !typing(e)) {
      e.preventDefault();
      if (!isPickTool(currentTool())) setTool('select');
      selectAll();
      return;
    }
    if (mod && k === 'KeyY' && !typing(e)) {
      e.preventDefault();
      redo();
      return;
    }
    if (typing(e) || mod || e.altKey) {
      if (e.key === 'Escape' && typing(e)) (e.target as HTMLElement).blur();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && hasSelection()) {
      e.preventDefault();
      deleteSelection();
      return;
    }
    if (e.key === 'Escape') {
      // First let go of what's picked, then go back to the hand.
      if (hasSelection()) clearSelection();
      else setTool('hand');
      return;
    }
    const fn = keys[k];
    if (fn) {
      e.preventDefault();
      fn();
    }
  });
}

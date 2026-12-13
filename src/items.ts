/** Floating cards (sticky notes, checklists, polaroids): rendering, dragging, editing, Bug's nudges. */
import type { ImageItem, Item, ListItem, NoteColor, NoteItem, TextItem } from './types';
import { commit, flush, seal, state, tidyHistory } from './store';
import { t } from './i18n';
import { h, keepOrder, pick, uid } from './util';
import { icon } from './icons';
import { centreOn, flyTo, toWorld, viewSize } from './camera';
import { Spring, animate, clamp, reducedMotion } from './spring';
import { prepare, store as storeImage, url as imageUrl } from './images';
import { INK_COLORS, brush, previewOffset, textSize } from './ink';
import { isPicked, movePicked, onSelection, pickedCount, pickedIds, setSelection, togglePicked } from './selection';
import { toast } from './ui';

const COLORS: NoteColor[] = ['yellow', 'pink', 'blue', 'green', 'white'];
/** How narrow / wide a card can be resized, by kind. */
const LIMITS: Record<Item['kind'], [number, number]> = { note: [170, 640], list: [170, 640], image: [120, 1600], text: [0, 0] };
const TEXT_MIN = 12;
const TEXT_MAX = 240;

interface View {
  el: HTMLElement;
  body: HTMLElement;
  sync: (it: Item) => void;
  nudge?: { x: Spring; r: Spring; hold: number };
}

let layer: HTMLElement;
const views = new Map<string, View>();

export const react = (what: 'deleted' | 'checked' | 'launch' | 'photo') =>
  document.dispatchEvent(new CustomEvent('bug:react', { detail: what }));

export function initItems(el: HTMLElement) {
  layer = el;
  render();
  onSelection(syncPicked);
}

/** Outline picked cards; with a group picked, their own bars and grips step aside for the group's. */
function syncPicked() {
  for (const [id, v] of views) v.el.classList.toggle('is-selected', isPicked(id));
  layer.classList.toggle('is-group', pickedCount() > 1);
}

export const find = (id: string) => state.items.find((i) => i.id === id);

/* ── Reconcile state.items with the DOM ── */
export function render() {
  const seen = new Set<string>();
  let prev: Element | null = null;
  state.items.forEach((it) => {
    seen.add(it.id);
    let v = views.get(it.id);
    if (!v || v.el.dataset.kind !== it.kind) {
      v?.el.remove();
      v = it.kind === 'note' ? makeNote(it) : it.kind === 'list' ? makeList(it) : it.kind === 'image' ? makeImage(it) : makeText(it);
      views.set(it.id, v);
    }
    v.sync(it);
    v.el.classList.toggle('is-selected', isPicked(it.id));
    keepOrder(layer, v.el, prev); // DOM order == stacking order == array order
    prev = v.el;
  });
  for (const [id, v] of views)
    if (!seen.has(id)) {
      v.el.remove();
      views.delete(id);
    }
}

function place(el: HTMLElement, it: Item) {
  el.style.transform = `translate(${it.x}px, ${it.y}px) rotate(${it.r}deg)`;
  if (it.kind === 'text') {
    el.style.setProperty('--text-size', `${it.size}px`);
    el.style.setProperty('--text-ink', it.ink);
  } else el.style.width = `${it.w}px`;
  COLORS.forEach((c) => el.classList.toggle(`is-${c}`, it.color === c));
}

/* ── Shared chrome: the little bar with colors + delete, the resize grip ── */
function chrome(it: Item, extra: HTMLElement[] = [], colours: 'paper' | 'ink' | 'none' = 'paper') {
  const inkDots = (colours === 'ink' ? INK_COLORS : []).map((c) =>
    h('button', {
      class: 'swatch ink-dot',
      type: 'button',
      style: `--sw:${c}`,
      title: c,
      'aria-label': `${t.tools.color} ${c}`,
      onclick: () => commit('item', () => ((find(it.id) as TextItem).ink = c)),
    }),
  );
  const dots = (colours === 'paper' ? COLORS : []).map((c) =>
    h('button', {
      class: `swatch is-${c}`,
      type: 'button',
      title: t.note.colors[c],
      'aria-label': `${t.note.color}: ${t.note.colors[c]}`,
      'data-color': c,
      onclick: () => commit('item', () => (find(it.id)!.color = c)),
    }),
  );
  const del = h('button', {
    class: 'item-btn',
    type: 'button',
    title: t.note.delete,
    'aria-label': t.note.delete,
    html: icon('trash'),
    onclick: () => remove(it.id),
  });
  const bar = h('div', { class: 'item-bar' }, h('div', { class: 'swatches' }, ...dots, ...inkDots), ...extra, del);
  const grip = h('span', { class: 'item-resize', 'aria-hidden': 'true' });
  return { bar, grip };
}

function makeNote(it: NoteItem): View {
  const text = h('textarea', { class: 'note-text', dir: 'auto', rows: 1, spellcheck: 'true' }) as HTMLTextAreaElement;
  const { bar, grip } = chrome(it);
  const body = h('div', { class: 'item-body' }, bar, text, grip);
  const el = h('div', { class: 'item note', 'data-id': it.id, 'data-kind': 'note' }, body);

  text.addEventListener('input', () => {
    autosize(text);
    commit('text', () => ((find(it.id) as NoteItem).text = text.value), { merge: `text:${it.id}` });
  });
  text.addEventListener('blur', seal);

  wire(el, it.id, grip);
  return {
    el,
    body,
    sync(next) {
      const n = next as NoteItem;
      place(el, n);
      text.placeholder = t.note.placeholder;
      if (text.value !== n.text) text.value = n.text;
      requestAnimationFrame(() => autosize(text));
    },
  };
}

function makeList(it: ListItem): View {
  const title = h('input', { class: 'list-title', dir: 'auto', type: 'text' }) as HTMLInputElement;
  const ul = h('ul', { class: 'list-entries' });
  const addBtn = h('button', { class: 'list-add', type: 'button' });
  const clearBtn = h('button', { class: 'item-btn', type: 'button', html: icon('broom') });
  const { bar, grip } = chrome(it, [clearBtn]);
  const body = h('div', { class: 'item-body' }, bar, title, ul, addBtn, grip);
  const el = h('div', { class: 'item list', 'data-id': it.id, 'data-kind': 'list' }, body);
  const get = () => find(it.id) as ListItem | undefined;

  title.addEventListener('input', () => commit('text', () => (get()!.title = title.value), { merge: `title:${it.id}` }));
  title.addEventListener('blur', seal);
  title.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const l = get()!;
    if (l.entries.length) focusEntry(it.id, l.entries[0]!.id);
    else addEntry(it.id, -1);
  });
  addBtn.addEventListener('click', () => addEntry(it.id, get()!.entries.length - 1));
  clearBtn.addEventListener('click', () =>
    commit('item', () => {
      const l = get()!;
      l.entries = l.entries.filter((e) => !e.done);
    }),
  );

  const rows = new Map<string, { li: HTMLElement; box: HTMLButtonElement; input: HTMLTextAreaElement }>();

  function makeRow(entryId: string) {
    const box = h('button', { class: 'check', type: 'button', role: 'checkbox', html: icon('check') }) as HTMLButtonElement;
    const input = h('textarea', { class: 'entry-text', rows: 1, dir: 'auto' }) as HTMLTextAreaElement;
    const del = h('button', { class: 'entry-del', type: 'button', html: icon('x'), tabindex: '-1' });
    const li = h('li', { class: 'entry', 'data-entry': entryId }, box, input, del);
    const entry = () => get()?.entries.find((e) => e.id === entryId);

    box.addEventListener('click', () => {
      const done = !entry()?.done;
      commit('item', () => (entry()!.done = done));
      if (done) react('checked');
    });
    input.addEventListener('input', () => {
      autosize(input);
      commit('text', () => (entry()!.text = input.value.replace(/\n/g, ' ')), { merge: `entry:${entryId}` });
    });
    input.addEventListener('blur', seal);
    input.addEventListener('keydown', (e) => {
      const l = get()!;
      const i = l.entries.findIndex((x) => x.id === entryId);
      if (e.key === 'Enter') {
        e.preventDefault();
        addEntry(it.id, i);
      } else if (e.key === 'Backspace' && !input.value) {
        e.preventDefault();
        const prev = l.entries[i - 1];
        commit('item', () => get()!.entries.splice(i, 1));
        if (prev) focusEntry(it.id, prev.id);
        else title.focus({ preventScroll: true });
      } else if (e.key === 'ArrowUp' && i > 0 && input.selectionStart === 0) {
        e.preventDefault();
        focusEntry(it.id, l.entries[i - 1]!.id);
      } else if (e.key === 'ArrowDown' && i < l.entries.length - 1 && input.selectionEnd === input.value.length) {
        e.preventDefault();
        focusEntry(it.id, l.entries[i + 1]!.id);
      }
    });
    del.addEventListener('click', () =>
      commit('item', () => {
        const l = get()!;
        l.entries = l.entries.filter((x) => x.id !== entryId);
      }),
    );
    return { li, box, input };
  }

  wire(el, it.id, grip);
  return {
    el,
    body,
    sync(next) {
      const l = next as ListItem;
      place(el, l);
      title.placeholder = t.list.title;
      if (title.value !== l.title) title.value = l.title;
      addBtn.replaceChildren(h('span', { html: icon('plus') }), t.list.add);
      clearBtn.title = t.list.clearDone;
      clearBtn.setAttribute('aria-label', t.list.clearDone);
      clearBtn.hidden = !l.entries.some((e) => e.done);
      const keep = new Set<string>();
      let prevRow: Element | null = null;
      for (const entry of l.entries) {
        keep.add(entry.id);
        let row = rows.get(entry.id);
        if (!row) rows.set(entry.id, (row = makeRow(entry.id)));
        row.li.classList.toggle('is-done', entry.done);
        row.box.setAttribute('aria-checked', String(entry.done));
        row.box.setAttribute('aria-label', entry.text || t.list.entry);
        row.input.placeholder = t.list.entry;
        if (row.input.value !== entry.text) row.input.value = entry.text;
        const ta = row.input;
        requestAnimationFrame(() => autosize(ta));
        keepOrder(ul, row.li, prevRow);
        prevRow = row.li;
      }
      for (const [id, row] of rows)
        if (!keep.has(id)) {
          row.li.remove();
          rows.delete(id);
        }
    },
  };
}

/**
 * Text written on the mat. A textarea inside a grid with an invisible copy of its text,
 * so the box grows to fit what you type, both wider and taller.
 */
function makeText(it: TextItem): View {
  const field = h('textarea', { class: 'text-field', dir: 'auto', rows: 1, spellcheck: 'false', wrap: 'off' }) as HTMLTextAreaElement;
  const sizer = h('div', { class: 'text-sizer' }, field);
  const { bar, grip } = chrome(it, [], 'ink');
  const body = h('div', { class: 'item-body' }, bar, sizer, grip);
  const el = h('div', { class: 'item text', 'data-id': it.id, 'data-kind': 'text' }, body);
  const mirror = () => (sizer.dataset.value = `${field.value} `);

  field.addEventListener('input', () =>
    keepStart(it.id, () =>
      commit('text', () => ((find(it.id) as TextItem).text = field.value), { merge: `text:${it.id}` }),
    ),
  );
  field.addEventListener('focus', () => select(it.id));
  field.addEventListener('blur', () => {
    seal();
    // Clicked away from an empty text: it was never really there.
    if (!field.value.trim() && find(it.id)) {
      commit('item', (s) => (s.items = s.items.filter((i) => i.id !== it.id)), { undo: false });
      tidyHistory();
    }
  });

  wire(el, it.id, grip);
  return {
    el,
    body,
    sync(next) {
      const n = next as TextItem;
      place(el, n);
      field.placeholder = t.text.placeholder;
      if (field.value !== n.text) field.value = n.text;
      mirror();
    },
  };
}

/** Start writing at a screen point, in the pen's colour and size. */
export function addText(sx: number, sy: number) {
  const size = textSize(brush.size);
  const p = toWorld(sx, sy);
  const id = uid();
  // Same merge key as typing, so "made a text and typed in it" is one undo step.
  commit(
    'item',
    (s) => s.items.push({ id, kind: 'text', x: p.x - 4, y: p.y - size * 0.75, w: 0, r: 0, color: 'white', text: '', ink: brush.color, size }),
    { merge: `text:${id}` },
  );
  select(id);
  const el = views.get(id)?.el;
  const field = el?.querySelector('textarea');
  // Writing right-to-left (Hebrew): the box starts with its right edge at the click.
  const cur = find(id);
  if (el && field && cur && isRtl(cur)) {
    cur.x = p.x + 4 - el.offsetWidth;
    place(el, cur);
  }
  field?.focus({ preventScroll: true });
}

/**
 * Which way a text runs, decided like the browser's dir="auto": by its first letter.
 * Hebrew/Arabic → right to left; no letters yet → the page's own direction.
 */
const STRONG = /([A-Za-z\u00C0-\u02AF\u0370-\u052F])|([\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF])/;
function isRtl(it: Item) {
  const m = it.kind === 'text' ? STRONG.exec(it.text) : null;
  return m ? !!m[2] : document.documentElement.dir === 'rtl';
}

/**
 * Text grows from the edge where writing starts: the left edge for English, the right
 * edge for Hebrew. Run `change`, then slide the text so that edge stays where it was.
 * (Positions are part of the same undo step as the change.)
 */
function keepStart(id: string, change: () => void) {
  const el = views.get(id)?.el;
  const before = find(id);
  if (!el || !before) return change();
  const w0 = el.offsetWidth; // still the old width: the box resizes when the change renders
  const start = isRtl(before) ? before.x + w0 : before.x;
  change();
  const cur = find(id);
  if (!cur || !el.isConnected) return;
  const x = isRtl(cur) ? start - el.offsetWidth : start;
  if (Math.abs(x - cur.x) < 0.5) return;
  cur.x = x;
  place(el, cur);
}

/** The brush bar was used while writing: restyle the text being edited. */
export function restyleEditingText() {
  const el = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.item.text');
  const id = el?.dataset.id;
  if (!id || !find(id)) return;
  keepStart(id, () =>
    commit('item', () => Object.assign(find(id)!, { ink: brush.color, size: textSize(brush.size) }), { merge: `style:${id}` }),
  );
}

/** A polaroid: the picture, a strip of tape, and a caption you can type under it. */
function makeImage(it: ImageItem): View {
  const img = h('img', { class: 'photo-img', alt: '', draggable: 'false' }) as HTMLImageElement;
  const frame = h('div', { class: 'photo-frame' }, img);
  const caption = h('input', { class: 'photo-caption', type: 'text', dir: 'auto', maxlength: 300 }) as HTMLInputElement;
  const { bar, grip } = chrome(it, [], 'none');
  const body = h('div', { class: 'item-body' }, bar, frame, caption, grip);
  const el = h('div', { class: 'item photo', 'data-id': it.id, 'data-kind': 'image' }, body);
  img.addEventListener('dragstart', (e) => e.preventDefault());

  caption.addEventListener('input', () =>
    commit('text', () => ((find(it.id) as ImageItem).caption = caption.value), { merge: `caption:${it.id}` }),
  );
  caption.addEventListener('blur', seal);
  caption.addEventListener('keydown', (e) => e.key === 'Enter' && caption.blur());

  let shown = '';
  wire(el, it.id, grip);
  return {
    el,
    body,
    sync(next) {
      const n = next as ImageItem;
      place(el, n);
      frame.style.aspectRatio = `1 / ${n.aspect}`;
      caption.placeholder = t.image.caption;
      if (caption.value !== n.caption) caption.value = n.caption;
      img.alt = n.caption;
      if (shown !== n.image) {
        shown = n.image;
        void imageUrl(n.image).then((src) => {
          if (shown !== n.image) return;
          frame.classList.toggle('is-missing', !src);
          if (src) img.src = src;
        });
      }
    },
  };
}

function addEntry(listId: string, after: number) {
  const id = uid();
  commit('item', () => (find(listId) as ListItem).entries.splice(after + 1, 0, { id, text: '', done: false }));
  focusEntry(listId, id);
}

function focusEntry(listId: string, entryId: string) {
  const input = views.get(listId)?.el.querySelector<HTMLTextAreaElement>(`[data-entry="${entryId}"] .entry-text`);
  input?.focus({ preventScroll: true });
  const n = input?.value.length ?? 0;
  input?.setSelectionRange(n, n);
}

function autosize(ta: HTMLTextAreaElement) {
  if (!ta.isConnected) return;
  ta.style.height = 'auto';
  ta.style.height = `${ta.scrollHeight}px`;
}

/* ── Select, drag (anywhere on the card), resize ── */
function wire(el: HTMLElement, id: string, grip: HTMLElement) {
  el.addEventListener('pointerdown', (e) => {
    const mat = el.closest('.mat');
    if (e.button !== 0 || !mat?.classList.contains('can-pick') || mat.classList.contains('is-space')) return;
    const target = e.target as HTMLElement;
    const field = target.closest<HTMLInputElement | HTMLTextAreaElement>('textarea, input');
    const editing = !!field && document.activeElement === field;
    // Select tool: Shift/Ctrl+click adds a card to the group, or takes it out.
    if (mat.classList.contains('tool-select') && (e.shiftKey || e.ctrlKey || e.metaKey) && !editing) {
      e.preventDefault();
      togglePicked(id);
      return;
    }
    // Part of a picked group: the whole group comes along. A click without a drag picks just this one.
    if (pickedCount() > 1 && isPicked(id) && target !== grip && !target.closest('button') && !editing) {
      e.preventDefault();
      dragGroup(e, () => {
        select(id);
        if (field) {
          field.focus({ preventScroll: true });
          const n = field.value.length;
          field.setSelectionRange(n, n);
        }
      });
      return;
    }
    select(id);
    if (target.closest('button')) return;
    if (editing) return; // already editing: normal text selection

    const it = find(id);
    if (!it) return;
    e.preventDefault(); // don't focus yet: a drag shouldn't start typing
    const resizing = target === grip;
    const z = state.camera.z;
    const sx = e.clientX;
    const sy = e.clientY;
    const ox = it.x;
    const oy = it.y;
    const ow = it.w;
    const isText = it.kind === 'text';
    const os = isText ? it.size : 0;
    const ew = el.offsetWidth || 1; // text: on-screen width when the drag began
    let moved = false;
    bringToFront(id);

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = (ev.clientX - sx) / z;
      const dy = (ev.clientY - sy) / z;
      if (!moved && Math.hypot(dx * z, dy * z) < 4) return;
      if (!moved) {
        moved = true;
        el.classList.add(resizing ? 'is-resizing' : 'is-dragging');
        document.dispatchEvent(new CustomEvent('item:grab', { detail: id }));
      }
      const cur = find(id);
      if (!cur) return;
      if (resizing && cur.kind === 'text') cur.size = Math.round(clamp((os * (ew + dx * z)) / ew, TEXT_MIN, TEXT_MAX));
      else if (resizing) cur.w = clamp(ow + dx, ...LIMITS[cur.kind]);
      else {
        cur.x = ox + dx;
        cur.y = oy + dy;
      }
      place(el, cur);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      el.classList.remove('is-dragging', 'is-resizing');
      const cur = find(id);
      if (!cur) return;
      if (moved) {
        const next = { x: cur.x, y: cur.y, w: cur.w, ...(cur.kind === 'text' ? { size: cur.size } : {}) };
        // restore, then commit so the move is one undo step
        Object.assign(cur, { x: ox, y: oy, w: ow, ...(isText ? { size: os } : {}) });
        commit('item', () => Object.assign(find(id)!, next));
      } else if (field) {
        field.focus({ preventScroll: true });
        const n = field.value.length;
        field.setSelectionRange(n, n);
      }
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  });
}

function bringToFront(id: string) {
  const i = state.items.findIndex((x) => x.id === id);
  if (i < 0 || i === state.items.length - 1) return;
  // Stacking order isn't worth its own undo step; it rides along with the next change.
  const [it] = state.items.splice(i, 1);
  state.items.push(it!);
  layer.append(views.get(id)!.el);
}

/** Pick just this card (or nothing). */
export const select = (id: string | null) => setSelection(id ? [id] : []);

/**
 * Drag everything picked (cards and drawings) together. They slide on screen while you drag
 * and the move is saved as one undo step when you let go. A press without a drag calls `onTap`.
 */
export function dragGroup(e: PointerEvent, onTap?: () => void) {
  const ids = pickedIds();
  const cards = ids.filter((id) => views.has(id));
  const z = state.camera.z;
  const sx = e.clientX;
  const sy = e.clientY;
  let dx = 0;
  let dy = 0;
  let moved = false;
  const moving = () => document.dispatchEvent(new CustomEvent('selection:moved'));

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    dx = (ev.clientX - sx) / z;
    dy = (ev.clientY - sy) / z;
    if (!moved && Math.hypot(dx * z, dy * z) < 4) return;
    if (!moved) {
      moved = true;
      cards.forEach((id) => {
        views.get(id)!.el.classList.add('is-dragging');
        document.dispatchEvent(new CustomEvent('item:grab', { detail: id }));
      });
      // Lift the group above everything else, keeping its own stacking order.
      state.items
        .filter((it) => cards.includes(it.id))
        .forEach((it) => bringToFront(it.id));
    }
    for (const id of cards) {
      const it = find(id);
      if (it) place(views.get(id)!.el, { ...it, x: it.x + dx, y: it.y + dy });
    }
    previewOffset(ids, dx, dy);
    moving();
  };
  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
    cards.forEach((id) => views.get(id)?.el.classList.remove('is-dragging'));
    if (!moved) return onTap?.();
    if (ev.type === 'pointercancel') {
      render();
      previewOffset(ids, 0, 0);
      moving();
      return;
    }
    movePicked(dx, dy);
  };
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
}

/** The picked-able cards and their visible bodies, for the selection box. */
export const cardBodies = () => [...views.entries()].map(([id, v]) => ({ id, el: v.body }));

export function remove(id: string) {
  const v = views.get(id);
  if (!v) return;
  if (document.activeElement && v.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  commit('item', (s) => (s.items = s.items.filter((i) => i.id !== id)));
  react('deleted');
}

/* ── Creating ── */
/**
 * Somewhere near the middle of the view that doesn't cover another card. If the view is
 * full, the nearest free space beyond it (and the camera glides over to show it).
 */
function spawnPoint(w: number, hgt: number) {
  const { w: vw, h: vh } = viewSize();
  const c = toWorld(vw / 2, vh / 2);
  const taken = boxes();
  const barBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 60;
  const tl = toWorld(16, barBottom + 24); // stay clear of the top bar
  const br = toWorld(vw - 16, vh - 110); // …and the dock
  const inView = (x: number, y: number) => x >= tl.x && x + w <= br.x && y >= tl.y && y + hgt <= br.y;
  const clear = (x: number, y: number) =>
    taken.every((b) => x + w + 24 < b.l || x - 24 > b.r || y + hgt + 24 < b.t || y - 24 > b.b);
  // Walk outward in a spiral from the centre until there's room.
  const spots: { x: number; y: number }[] = [];
  for (let i = 0; i < 160; i++) {
    const a = i * 2.4;
    const r = i * 24;
    spots.push({ x: c.x - w / 2 + Math.cos(a) * r, y: c.y - hgt / 2 + Math.sin(a) * r * 0.75 });
  }
  const seen = spots.find((p) => inView(p.x, p.y) && clear(p.x, p.y));
  if (seen) return seen;
  const beyond = spots.find((p) => clear(p.x, p.y));
  if (beyond) {
    const cam = centreOn(beyond.x + w / 2, beyond.y + hgt / 2);
    flyTo(cam.x, cam.y, cam.z);
    return beyond;
  }
  return { x: c.x - w / 2 + (Math.random() - 0.5) * 80, y: c.y - hgt / 2 + (Math.random() - 0.5) * 80 };
}

export function addNote(text = '') {
  const w = 230;
  const p = spawnPoint(w, 150);
  const id = uid();
  const tilt = pick([-3, -2, -1.5, 1.5, 2, 3]);
  commit('item', (s) =>
    s.items.push({ id, kind: 'note', x: p.x, y: p.y, w, r: tilt, color: pick(['yellow', 'pink', 'blue', 'green']), text }),
  );
  select(id);
  pop(id);
  if (!text) views.get(id)?.el.querySelector('textarea')?.focus({ preventScroll: true });
}

/**
 * Put pictures on the mat: at `at` (screen point, for drag & drop) or in a free spot.
 * Several at once fan out a little, like a handful of photos dropped on a desk.
 */
export async function addImages(files: File[], at?: { x: number; y: number }) {
  let n = 0;
  let last = '';
  for (const file of files) {
    let ready;
    try {
      ready = await prepare(file);
    } catch {
      toast(t.image.failed);
      continue;
    }
    let imageId: string;
    try {
      imageId = await storeImage(ready.blob);
    } catch {
      toast(t.toast.saveFailed, undefined, 8000);
      return;
    }
    const aspect = ready.h / ready.w;
    // A comfortable size: never wider than 340 or taller than ~420, never tiny.
    const w = Math.round(clamp(Math.min(ready.w, 340, 420 / aspect), 140, 340));
    const hgt = w * aspect + 64; // frame + caption strip
    let p: { x: number; y: number };
    if (at) {
      const c = toWorld(at.x, at.y);
      p = { x: c.x - w / 2 + n * 28, y: c.y - hgt / 2 + n * 28 };
    } else p = spawnPoint(w, hgt);
    const id = uid();
    commit('item', (s) =>
      s.items.push({ id, kind: 'image', x: p.x, y: p.y, w, r: pick([-3, -2, -1, 1, 2, 3]), color: 'white', image: imageId, aspect, caption: '' }),
    );
    pop(id);
    last = id;
    n++;
  }
  if (last) {
    select(last);
    react('photo');
    void flush(); // save now, so the picture is never stored without a card pointing at it
  }
}

export function addList() {
  const w = 270;
  const p = spawnPoint(w, 170);
  const id = uid();
  const entry = uid();
  commit('item', (s) =>
    s.items.push({
      id,
      kind: 'list',
      x: p.x,
      y: p.y,
      w,
      r: pick([-1.5, -1, 1, 1.5]),
      color: 'white',
      title: '',
      entries: [{ id: entry, text: '', done: false }],
    }),
  );
  select(id);
  pop(id);
  views.get(id)?.el.querySelector<HTMLInputElement>('.list-title')?.focus({ preventScroll: true });
}

function pop(id: string) {
  if (reducedMotion()) return;
  views.get(id)?.body.animate(
    [
      { transform: 'scale(0.6)', opacity: 0 },
      { transform: 'scale(1.04)', opacity: 1, offset: 0.6 },
      { transform: 'scale(1)' },
    ],
    { duration: 420, easing: 'cubic-bezier(.3,.7,.4,1)' },
  );
}

/* ── For Bug and "show everything" ── */
export function boxes() {
  return state.items.map((it) => {
    const el = views.get(it.id)?.el;
    const hgt = el?.offsetHeight ?? 160;
    const w = it.kind === 'text' ? (el?.offsetWidth ?? it.w) : it.w;
    return { l: it.x, t: it.y, r: it.x + w, b: it.y + hgt };
  });
}

export const elements = () => [...views.entries()].map(([id, v]) => ({ id, el: v.el }));

/**
 * Bug shoves a card: it slides `dx` screen pixels, wobbles, and drifts back home after
 * `hold` ms. Purely visual: the note's saved position never changes.
 */
export function nudge(id: string, dx: number, hold: number) {
  const v = views.get(id);
  if (!v || v.el.classList.contains('is-dragging')) return;
  const z = state.camera.z;
  if (!v.nudge) {
    v.nudge = { x: new Spring(0, 300, 18), r: new Spring(0, 260, 12), hold: 0 };
    const n = v.nudge;
    animate((dt) => {
      if (n.hold > 0) {
        n.hold -= dt * 1000;
        if (n.hold <= 0) {
          n.x.target = 0;
          n.r.target = 0;
          n.x.stiffness = 40;
          n.x.damping = 12;
        }
      }
      n.x.step(dt);
      n.r.step(dt);
      v.body.style.translate = `${n.x.value.toFixed(2)}px 0`;
      v.body.style.rotate = `${n.r.value.toFixed(2)}deg`;
      if (n.hold <= 0 && n.x.settled && n.r.settled) {
        v.body.style.translate = '';
        v.body.style.rotate = '';
        v.nudge = undefined;
        return false;
      }
      return true;
    });
  }
  const n = v.nudge;
  n.x.stiffness = 300;
  n.x.damping = 18;
  n.x.target += dx / z;
  n.x.velocity += (dx / z) * 6;
  n.r.velocity += Math.sign(dx) * 40;
  n.hold = Math.max(n.hold, hold);
}

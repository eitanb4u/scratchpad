/**
 * The Select tool's on-screen parts: the selection box you drag out over the mat, and the
 * dashed frame around a picked group with its count and a delete button.
 */
import { t } from './i18n';
import { h } from './util';
import { icon } from './icons';
import { on, state, undo } from './store';
import { onCamera } from './camera';
import { inkElement } from './ink';
import { cardBodies, react } from './items';
import { toast } from './ui';
import {
  clearSelection,
  deletePicked,
  hitsInRect,
  onSelection,
  pickedCount,
  pickedIds,
  pruneSelection,
  setSelection,
} from './selection';

let mat: HTMLElement;
let box: HTMLElement;
let frame: HTMLElement;
let count: HTMLElement;
let bar: HTMLElement;
let raf = 0;
let boxing = false;

export function initPicker(el: HTMLElement) {
  mat = el;
  box = h('div', { class: 'marquee', hidden: true });
  count = h('span', { class: 'sel-count' });
  const del = h('button', {
    type: 'button',
    class: 'sel-del',
    html: icon('trash'),
    onclick: deleteSelection,
  });
  bar = h('div', { class: 'sel-bar', hidden: true }, count, del);
  // The bar lives on the mat: keep its presses from starting a new box or a pan.
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
  frame = h('div', { class: 'sel-frame', hidden: true });
  mat.append(frame, box, bar);

  onSelection(refresh);
  on((why) => {
    if (why === 'settings' || why === 'links') return;
    pruneSelection();
    refresh();
  });
  onCamera(refresh);
  addEventListener('resize', refresh);
  document.addEventListener('selection:moved', () => place());
  refresh();
}

/** Re-measure the group frame on the next frame (cheap to call often). */
export function refresh() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    place();
  });
}

function place() {
  const ids = pickedIds();
  const bodies = new Map(cardBodies().map((c) => [c.id, c.el]));
  const hasInk = ids.some((id) => !bodies.has(id));
  // One card shows its own outline and bar; a group (or any drawing) gets the frame.
  if (boxing || !ids.length || (ids.length < 2 && !hasInk)) {
    frame.hidden = bar.hidden = true;
    return;
  }
  let l = Infinity, tp = Infinity, r = -Infinity, b = -Infinity;
  for (const id of ids) {
    const el = bodies.get(id) ?? inkElement(id);
    if (!el) continue;
    const rc = el.getBoundingClientRect();
    const pad = bodies.has(id) ? 0 : inkPad(el);
    l = Math.min(l, rc.left - pad);
    tp = Math.min(tp, rc.top - pad);
    r = Math.max(r, rc.right + pad);
    b = Math.max(b, rc.bottom + pad);
  }
  if (l === Infinity) {
    frame.hidden = bar.hidden = true;
    return;
  }
  const gap = 8;
  frame.hidden = false;
  Object.assign(frame.style, {
    left: `${l - gap}px`,
    top: `${tp - gap}px`,
    width: `${r - l + gap * 2}px`,
    height: `${b - tp + gap * 2}px`,
  });
  const n = ids.length;
  count.textContent = t.select.count.replace('{n}', String(n));
  const del = bar.querySelector<HTMLElement>('.sel-del')!;
  del.title = `${t.select.remove} (Delete)`;
  del.setAttribute('aria-label', t.select.remove);
  placeBar(l - gap, tp - gap, r + gap, b + gap);
}

/**
 * The count + delete bar sits just above the frame's end corner. It always stays on screen:
 * under the frame when the group is up high, and inside the view when the group is bigger than it.
 */
function placeBar(l: number, tp: number, r: number, b: number) {
  bar.hidden = false;
  const bw = bar.offsetWidth;
  const bh = bar.offsetHeight;
  const m = 8;
  const top = (document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 60) + m;
  const bottom = (document.querySelector('.dock')?.getBoundingClientRect().top ?? innerHeight) - m;
  let y = tp - m - bh;
  if (y < top) y = b + m + bh <= bottom ? b + m : top;
  const rtl = document.documentElement.dir === 'rtl';
  let x = rtl ? l : r - bw;
  x = Math.max(m, Math.min(innerWidth - bw - m, x));
  bar.style.left = `${x}px`;
  bar.style.top = `${y}px`;
}

/** Half the drawn line's width on screen, so the frame hugs the ink and not its centre line. */
const inkPad = (el: Element) => ((Number(el.getAttribute('stroke-width')) || 4) / 2) * state.camera.z;

/** Select tool, pressed on an empty spot: drag out a box; anything it touches gets picked. */
export function startMarquee(e: PointerEvent) {
  const additive = e.shiftKey || e.ctrlKey || e.metaKey;
  const base = additive ? pickedIds() : [];
  if (!additive) clearSelection();
  const sx = e.clientX;
  const sy = e.clientY;
  const cards = cardBodies();
  let shown = false;
  return {
    move(ev: PointerEvent) {
      if (!shown && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      if (!shown) {
        shown = true;
        boxing = true;
        box.hidden = false;
        frame.hidden = true;
      }
      const r = { l: Math.min(sx, ev.clientX), t: Math.min(sy, ev.clientY), r: Math.max(sx, ev.clientX), b: Math.max(sy, ev.clientY) };
      Object.assign(box.style, { left: `${r.l}px`, top: `${r.t}px`, width: `${r.r - r.l}px`, height: `${r.b - r.t}px` });
      setSelection([...base, ...hitsInRect(r, cards)]);
    },
    end(cancel?: boolean) {
      box.hidden = true;
      boxing = false;
      if (cancel) setSelection(base);
      refresh();
    },
  };
}

/** Delete everything picked. One undo brings it all back. */
export function deleteSelection() {
  const active = document.activeElement as HTMLElement | null;
  if (active?.closest('.mat .item.is-selected')) active.blur();
  const n = deletePicked();
  if (!n) return;
  react('deleted');
  if (n > 1) toast(t.select.deleted.replace('{n}', String(n)), { label: t.toast.undo, run: () => undo() }, 6000);
}

export const hasSelection = () => pickedCount() > 0;

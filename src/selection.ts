/**
 * What's picked on the mat: cards and drawings, by id. The Select tool fills it with a box
 * (anything the box touches), Shift/Ctrl+click adds or removes one thing, and the whole
 * group moves or gets deleted together.
 */
import { commit, state } from './store';
import { toWorld } from './camera';
import { inkInRect } from './ink';

const picked = new Set<string>();
const listeners = new Set<() => void>();

export const onSelection = (fn: () => void) => listeners.add(fn);
export const isPicked = (id: string) => picked.has(id);
export const pickedIds = () => [...picked];
export const pickedCount = () => picked.size;

const notify = () => listeners.forEach((fn) => fn());

export function setSelection(ids: Iterable<string>) {
  const next = new Set(ids);
  if (next.size === picked.size && [...next].every((id) => picked.has(id))) return;
  picked.clear();
  next.forEach((id) => picked.add(id));
  notify();
}

export const clearSelection = () => setSelection([]);

export function togglePicked(id: string) {
  const next = new Set(picked);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  setSelection(next);
}

/** Forget ids that aren't on this board any more (deleted, undone, another board). */
export function pruneSelection() {
  const alive = new Set([...state.items.map((i) => i.id), ...state.ink.map((i) => i.id)]);
  const keep = [...picked].filter((id) => alive.has(id));
  if (keep.length !== picked.size) setSelection(keep);
}

export function selectAll() {
  setSelection([...state.items.map((i) => i.id), ...state.ink.map((i) => i.id)]);
}

/** Everything a screen-space box touches: cards by their on-screen box, drawings by their lines. */
export function hitsInRect(
  r: { l: number; t: number; r: number; b: number },
  cards: { id: string; el: HTMLElement }[],
): string[] {
  const out: string[] = [];
  for (const { id, el } of cards) {
    const b = el.getBoundingClientRect();
    if (b.right >= r.l && b.left <= r.r && b.bottom >= r.t && b.top <= r.b) out.push(id);
  }
  const a = toWorld(r.l, r.t);
  const z = toWorld(r.r, r.b);
  for (const ink of state.ink) if (inkInRect(ink, a.x, a.y, z.x, z.y)) out.push(ink.id);
  return out;
}

/** Delete everything picked as one undo step. Returns how many things went. */
export function deletePicked(): number {
  const ids = new Set(picked);
  if (!ids.size) return 0;
  const n = ids.size;
  commit('remove', (s) => {
    s.items = s.items.filter((i) => !ids.has(i.id));
    s.ink = s.ink.filter((i) => !ids.has(i.id));
  });
  clearSelection();
  return n;
}

/** Shift everything picked by (dx, dy) world units, as one undo step. */
export function movePicked(dx: number, dy: number) {
  const ids = new Set(picked);
  if (!ids.size || (!dx && !dy)) return;
  commit('move', (s) => {
    for (const it of s.items)
      if (ids.has(it.id)) {
        it.x += dx;
        it.y += dy;
      }
    for (const ink of s.ink) {
      if (!ids.has(ink.id)) continue;
      if (ink.kind === 'stroke') ink.points = ink.points.map((v, i) => Math.round((v + (i % 2 ? dy : dx)) * 10) / 10);
      else {
        ink.x1 += dx;
        ink.x2 += dx;
        ink.y1 += dy;
        ink.y2 += dy;
      }
    }
  });
}

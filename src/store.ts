/**
 * The one source of truth, plus undo/redo and saving to this device (IndexedDB).
 * Everything that changes a board goes through `commit`, so it is undoable and saved.
 * Each board keeps its own undo history.
 */
import type { Board, BoardData, Saved, State } from './types';
import * as idb from './idb';

type Listener = (why: string) => void;

const LEGACY_KEY = 'bug-scratchpad'; // localStorage fallback
const KEY = 'state';
const HISTORY_MAX = 100;

export let state: State;
const listeners = new Set<Listener>();

type History = { past: string[]; future: string[] };
const histories = new Map<string, History>();
const hist = () => {
  let h = histories.get(state.active);
  if (!h) histories.set(state.active, (h = { past: [], future: [] }));
  return h;
};
let lastKey = '';
let lastAt = 0;

const snapshot = (): string => JSON.stringify({ items: state.items, ink: state.ink } satisfies Board);
function restore(snap: string) {
  const b = JSON.parse(snap) as Board;
  state.items = b.items;
  state.ink = b.ink;
}

export const on = (fn: Listener) => (listeners.add(fn), () => listeners.delete(fn));
export const emit = (why: string) => listeners.forEach((fn) => fn(why));

export const activeBoard = (): BoardData => state.boards.find((b) => b.id === state.active) ?? state.boards[0]!;

/**
 * Takes saved data and makes it the live state. `items`, `ink` and `camera` become
 * shortcuts to the active board; they're not enumerable, so they're never saved twice.
 */
export function init(saved: Saved) {
  const s = saved as State;
  for (const key of ['items', 'ink', 'camera'] as const)
    Object.defineProperty(s, key, {
      configurable: true,
      enumerable: false,
      get: () => activeBoard()[key],
      set: (v) => ((activeBoard() as unknown as Record<string, unknown>)[key] = v),
    });
  state = s;
}

/**
 * Change the state. Board changes (notes, lists, images, ink) are undoable; pass
 * `undo: false` for the camera, settings, launcher or board list. `merge` coalesces a
 * burst of edits with the same key (typing in one note) into a single undo step.
 */
export function commit(why: string, fn: (s: State) => void, opts: { undo?: boolean; merge?: string } = {}) {
  if (opts.undo !== false) {
    const h = hist();
    const now = performance.now();
    const merging = opts.merge && opts.merge === lastKey && now - lastAt < 1500;
    if (!merging) {
      h.past.push(snapshot());
      if (h.past.length > HISTORY_MAX) h.past.shift();
    }
    h.future = [];
    lastKey = opts.merge ?? '';
    lastAt = now;
  }
  fn(state);
  emit(why);
  save();
}

/** Drop undo steps that would change nothing (a text box opened and left empty). */
export function tidyHistory() {
  const h = hist();
  const now = snapshot();
  while (h.past.length && h.past[h.past.length - 1] === now) h.past.pop();
}

/** Break any running merge, so the next edit starts its own undo step. */
export const seal = () => (lastKey = '');

export const canUndo = () => hist().past.length > 0;
export const canRedo = () => hist().future.length > 0;

export function undo() {
  const h = hist();
  const snap = h.past.pop();
  if (!snap) return false;
  h.future.push(snapshot());
  restore(snap);
  seal();
  emit('history');
  save();
  return true;
}

export function redo() {
  const h = hist();
  const snap = h.future.pop();
  if (!snap) return false;
  h.past.push(snapshot());
  restore(snap);
  seal();
  emit('history');
  save();
  return true;
}

/** Make another board the active one. */
export function switchTo(id: string) {
  if (id === state.active || !state.boards.some((b) => b.id === id)) return;
  seal();
  state.active = id;
  emit('board');
  save();
}

export const forgetHistory = (boardId?: string) => (boardId ? histories.delete(boardId) : histories.clear());

/* ── Saving to this device ── */

export async function load(): Promise<unknown> {
  try {
    return await idb.get('kv', KEY);
  } catch {
    // Private windows / blocked storage: fall back to localStorage.
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      return raw ? JSON.parse(raw) : undefined;
    } catch {
      return undefined;
    }
  }
}

let saveTimer = 0;
let saving: Promise<void> = Promise.resolve();
let onSaveError: () => void = () => {};
export const setSaveErrorHandler = (fn: () => void) => (onSaveError = fn);

function save() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flush, 350);
}

/** Plain copy of what gets saved (no live shortcuts). */
export const saved = (): Saved => JSON.parse(JSON.stringify(state)) as Saved;

export function flush() {
  clearTimeout(saveTimer);
  const data = saved();
  saving = saving.then(async () => {
    try {
      await idb.put('kv', KEY, data);
    } catch {
      try {
        localStorage.setItem(LEGACY_KEY, JSON.stringify(data));
      } catch {
        onSaveError();
      }
    }
  });
  return saving;
}

/** Replace everything (loading a backup). Undo history is dropped: the boards are new. */
export function replaceAll(next: Saved) {
  forgetHistory();
  seal();
  state.boards = next.boards;
  state.active = next.active;
  state.links = next.links;
  state.settings = next.settings;
  emit('import');
  save();
}

/**
 * The one source of truth, plus undo/redo and saving to this device (IndexedDB).
 * Everything that changes the board goes through `commit`, so it is undoable and saved.
 */
import type { Board, State } from './types';

type Listener = (why: string) => void;

const DB = 'bug-scratchpad';
const STORE = 'kv';
const KEY = 'state';
const HISTORY_MAX = 100;

export let state: State;
const listeners = new Set<Listener>();

let past: string[] = [];
let future: string[] = [];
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

export function init(s: State) {
  state = s;
}

/**
 * Change the state. Board changes (notes, lists, ink) are undoable; pass `undo: false`
 * for things like the camera or settings. `merge` coalesces a burst of edits with the same
 * key (typing in one note) into a single undo step.
 */
export function commit(why: string, fn: (s: State) => void, opts: { undo?: boolean; merge?: string } = {}) {
  const undoable = opts.undo !== false;
  if (undoable) {
    const now = performance.now();
    const merging = opts.merge && opts.merge === lastKey && now - lastAt < 1500;
    if (!merging) {
      past.push(snapshot());
      if (past.length > HISTORY_MAX) past.shift();
    }
    future = [];
    lastKey = opts.merge ?? '';
    lastAt = now;
  }
  fn(state);
  emit(why);
  save();
}

/** Break any running merge, so the next edit starts its own undo step. */
export const seal = () => (lastKey = '');

export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

export function undo() {
  const snap = past.pop();
  if (!snap) return false;
  future.push(snapshot());
  restore(snap);
  seal();
  emit('history');
  save();
  return true;
}

export function redo() {
  const snap = future.pop();
  if (!snap) return false;
  past.push(snapshot());
  restore(snap);
  seal();
  emit('history');
  save();
  return true;
}

/* ── Saving to this device ── */

let dbp: Promise<IDBDatabase> | null = null;
function db() {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

export async function load(): Promise<unknown> {
  try {
    const d = await db();
    return await new Promise((resolve, reject) => {
      const req = d.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Private windows / blocked storage: fall back to localStorage.
    try {
      const raw = localStorage.getItem(DB);
      return raw ? JSON.parse(raw) : undefined;
    } catch {
      return undefined;
    }
  }
}

let saveTimer = 0;
let saving: Promise<void> = Promise.resolve();
export let onSaveError: () => void = () => {};
export const setSaveErrorHandler = (fn: () => void) => (onSaveError = fn);

function save() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flush, 350);
}

export function flush() {
  clearTimeout(saveTimer);
  const data = JSON.parse(JSON.stringify(state)) as State;
  saving = saving.then(async () => {
    try {
      const d = await db();
      await new Promise<void>((resolve, reject) => {
        const tx = d.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(data, KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch {
      try {
        localStorage.setItem(DB, JSON.stringify(data));
      } catch {
        onSaveError();
      }
    }
  });
  return saving;
}

/** Replace everything (backup import). Undoable for the board part. */
export function replaceAll(next: State) {
  commit('import', (s) => {
    s.items = next.items;
    s.ink = next.ink;
    s.links = next.links;
    s.settings = next.settings;
    s.camera = next.camera;
  });
}

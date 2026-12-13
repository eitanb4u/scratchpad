/**
 * Backup files and loading saved data. Anything read from disk or storage is checked and
 * cleaned here, so a damaged or hand-edited file can never break the page.
 */
import type { Ink, Item, LaunchLink, ListEntry, NoteColor, Settings, State } from './types';
import { normaliseAppLink, normaliseUrl, uid } from './util';

const COLORS: NoteColor[] = ['yellow', 'pink', 'blue', 'green', 'white'];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : '');
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const colour = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#ffffff');
const id = (v: unknown) => (typeof v === 'string' && v && v.length <= 64 ? v : uid());

function item(v: unknown): Item | null {
  if (!isObj(v)) return null;
  const base = {
    id: id(v.id),
    x: num(v.x),
    y: num(v.y),
    w: Math.min(640, Math.max(170, num(v.w, 240))),
    r: Math.max(-8, Math.min(8, num(v.r))),
    color: oneOf(v.color, COLORS, 'yellow'),
  };
  if (v.kind === 'note') return { ...base, kind: 'note', text: str(v.text) };
  if (v.kind === 'list') {
    const entries: ListEntry[] = (Array.isArray(v.entries) ? v.entries : [])
      .filter(isObj)
      .slice(0, 500)
      .map((e) => ({ id: id(e.id), text: str(e.text, 2000), done: e.done === true }));
    return { ...base, kind: 'list', title: str(v.title, 500), entries };
  }
  return null;
}

function ink(v: unknown): Ink | null {
  if (!isObj(v)) return null;
  const size = Math.max(1, Math.min(40, num(v.size, 4)));
  if (v.kind === 'stroke') {
    const pts = Array.isArray(v.points) ? v.points.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)) : [];
    if (pts.length < 2) return null;
    return { id: id(v.id), kind: 'stroke', tool: oneOf(v.tool, ['pen', 'marker'] as const, 'pen'), color: colour(v.color), size, points: pts.slice(0, pts.length - (pts.length % 2)) };
  }
  if (v.kind === 'shape')
    return {
      id: id(v.id),
      kind: 'shape',
      shape: oneOf(v.shape, ['rect', 'ellipse', 'arrow'] as const, 'rect'),
      color: colour(v.color),
      size,
      x1: num(v.x1),
      y1: num(v.y1),
      x2: num(v.x2),
      y2: num(v.y2),
    };
  return null;
}

function link(v: unknown): LaunchLink | null {
  if (!isObj(v)) return null;
  const url = normaliseUrl(str(v.url, 2000));
  if (!url) return null;
  const app = v.app ? normaliseAppLink(str(v.app, 2000)) : null;
  const icon = str(v.icon, 8).trim();
  return { id: id(v.id), name: str(v.name, 60).trim() || new URL(url).hostname, url, ...(app ? { app } : {}), ...(icon ? { icon } : {}) };
}

/** Turn anything into a valid State, or null if it clearly isn't one of ours. */
export function sanitize(raw: unknown, fallback: State): State | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  const s = isObj(raw.settings) ? raw.settings : {};
  const settings: Settings = {
    lang: oneOf(s.lang, ['en', 'he'] as const, fallback.settings.lang),
    mat: oneOf(s.mat, ['green', 'graphite', 'blue', 'clay'] as const, 'green'),
    bug: oneOf(s.bug, ['lively', 'calm', 'sit', 'away'] as const, 'lively'),
    siteIcons: s.siteIcons !== false,
  };
  const c = isObj(raw.camera) ? raw.camera : {};
  const list = <T>(v: unknown, fn: (x: unknown) => T | null) =>
    (Array.isArray(v) ? v : []).map(fn).filter((x): x is T => x !== null);
  return {
    v: 1,
    items: list(raw.items, item),
    ink: list(raw.ink, ink),
    links: Array.isArray(raw.links) ? list(raw.links, link) : fallback.links,
    camera: { x: num(c.x, fallback.camera.x), y: num(c.y, fallback.camera.y), z: Math.max(0.2, Math.min(4, num(c.z, 1))) },
    settings,
  };
}

export function download(state: State) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  a.href = URL.createObjectURL(blob);
  a.download = `scratchpad-backup-${stamp}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function pickFile(): Promise<unknown> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file || file.size > 50 * 1024 * 1024) return resolve(undefined);
      try {
        resolve(JSON.parse(await file.text()));
      } catch {
        resolve(null);
      }
    });
    input.click();
  });
}

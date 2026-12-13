/**
 * Backup files and loading saved data. Anything read from disk or storage is checked and
 * cleaned here, so a damaged or hand-edited file can never break the page.
 */
import type { BoardData, Camera, Ink, Item, LaunchLink, ListEntry, NoteColor, Saved, Settings } from './types';
import { normaliseAppLink, normaliseUrl, uid } from './util';
import { t } from './i18n';
import { exportImages, importImages } from './images';

const COLORS: NoteColor[] = ['yellow', 'pink', 'blue', 'green', 'white'];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : '');
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const colour = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#ffffff');
const id = (v: unknown) => (typeof v === 'string' && v && v.length <= 64 ? v : uid());

function item(v: unknown): Item | null {
  if (!isObj(v)) return null;
  const image = v.kind === 'image';
  const base = {
    id: id(v.id),
    x: num(v.x),
    y: num(v.y),
    w: image ? Math.min(1600, Math.max(120, num(v.w, 320))) : Math.min(640, Math.max(170, num(v.w, 240))),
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
  if (v.kind === 'text') {
    const ink = typeof v.ink === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.ink) ? v.ink : '#ffffff';
    const text = str(v.text, 5000);
    if (!text.trim()) return null;
    return { ...base, w: 0, r: 0, kind: 'text', color: 'white', text, ink, size: Math.round(Math.min(240, Math.max(12, num(v.size, 28)))) };
  }
  if (image && typeof v.image === 'string' && v.image)
    return { ...base, kind: 'image', color: 'white', image: v.image.slice(0, 64), aspect: Math.min(20, Math.max(0.05, num(v.aspect, 0.75))), caption: str(v.caption, 300) };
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

const list = <T>(v: unknown, fn: (x: unknown) => T | null) =>
  (Array.isArray(v) ? v : []).map(fn).filter((x): x is T => x !== null);

function camera(v: unknown): Camera {
  const c = isObj(v) ? v : {};
  return { x: num(c.x, innerWidth / 2), y: num(c.y, innerHeight / 2), z: Math.max(0.2, Math.min(4, num(c.z, 1))) };
}

function board(v: unknown): BoardData | null {
  if (!isObj(v)) return null;
  return {
    id: id(v.id),
    name: str(v.name, 40).trim() || t.boards.first,
    items: list(v.items, item),
    ink: list(v.ink, ink),
    camera: camera(v.camera),
  };
}

/**
 * Turn anything into valid saved data, or null if it clearly isn't one of ours.
 * Understands version 1 (one board, before boards existed) and version 2.
 */
export function sanitize(raw: unknown, fallback: Saved): Saved | null {
  if (!isObj(raw) || (raw.v !== 1 && raw.v !== 2)) return null;
  const s = isObj(raw.settings) ? raw.settings : {};
  const settings: Settings = {
    lang: oneOf(s.lang, ['en', 'he'] as const, fallback.settings.lang),
    mat: oneOf(s.mat, ['green', 'graphite', 'blue', 'clay'] as const, 'green'),
    bug: oneOf(s.bug, ['lively', 'calm', 'sit', 'away'] as const, 'lively'),
    siteIcons: s.siteIcons !== false,
  };
  let boards: BoardData[];
  if (raw.v === 1) boards = [board({ ...raw, id: uid(), name: t.boards.first })!];
  else {
    boards = list(raw.boards, board).slice(0, 200);
    // ids must be unique, or switching boards would get confused
    const seen = new Set<string>();
    for (const b of boards) {
      if (seen.has(b.id)) b.id = uid();
      seen.add(b.id);
    }
  }
  if (!boards.length) boards = [{ id: uid(), name: t.boards.first, items: [], ink: [], camera: camera(null) }];
  const active = typeof raw.active === 'string' && boards.some((b) => b.id === raw.active) ? raw.active : boards[0]!.id;
  return {
    v: 2,
    boards,
    active,
    links: Array.isArray(raw.links) ? list(raw.links, link) : fallback.links,
    settings,
  };
}

/** Image ids used anywhere on any board. */
export const usedImages = (s: Saved) =>
  new Set(s.boards.flatMap((b) => b.items.flatMap((i) => (i.kind === 'image' ? [i.image] : []))));

/** Bring a backup's pictures into this browser. Call before using the sanitized state. */
export async function restoreImages(raw: unknown) {
  if (isObj(raw) && isObj(raw.images)) await importImages(raw.images as Record<string, unknown>);
}

/** Save everything, pictures included, as one .json file in the downloads folder. */
export async function download(data: Saved) {
  const images = await exportImages([...usedImages(data)]);
  const blob = new Blob([JSON.stringify({ ...data, images })], { type: 'application/json' });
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
      if (!file || file.size > 1024 * 1024 * 1024) return resolve(undefined);
      try {
        resolve(JSON.parse(await file.text()));
      } catch {
        resolve(null);
      }
    });
    input.click();
  });
}

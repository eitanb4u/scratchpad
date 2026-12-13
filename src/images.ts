/**
 * Pictures on the mat. Files live in IndexedDB (store `images`), apart from the board data,
 * so undo snapshots and saves stay small. Big photos are scaled to 2000px on the long side.
 */
import * as idb from './idb';
import { uid } from './util';

export const MAX_SIDE = 2000;
const STORE = 'images';
const urls = new Map<string, Promise<string | null>>();

export interface Prepared {
  blob: Blob;
  w: number;
  h: number;
}

const isImage = (f: File) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(f.name);

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode'));
    img.src = src;
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Read a file, check it really is a picture, and shrink it if it's huge. */
export async function prepare(file: File): Promise<Prepared> {
  if (!isImage(file)) throw new Error('type');
  const src = URL.createObjectURL(file);
  try {
    const img = await loadImg(src);
    const svg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    let w = img.naturalWidth || 400;
    let h = img.naturalHeight || 300;
    // GIFs stay as they are (shrinking would stop the animation); SVGs are sharp at any size.
    if (svg || file.type === 'image/gif' || Math.max(w, h) <= MAX_SIDE) return { blob: file, w, h };

    const k = MAX_SIDE / Math.max(w, h);
    w = Math.round(w * k);
    h = Math.round(h * k);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    // WebP keeps transparency and is small. Browsers that can't write WebP hand back a PNG;
    // for photos a JPEG is much smaller then.
    let blob = await toBlob(canvas, 'image/webp', 0.9);
    if (!blob || blob.type !== 'image/webp') {
      const photo = /jpe?g/i.test(file.type);
      blob = await toBlob(canvas, photo ? 'image/jpeg' : 'image/png', 0.9);
    }
    if (!blob) throw new Error('encode');
    return { blob, w, h };
  } finally {
    URL.revokeObjectURL(src);
  }
}

let askedToPersist = false;

/** Store a picture and return its id. */
export async function store(blob: Blob): Promise<string> {
  const id = uid();
  await idb.put(STORE, id, blob);
  urls.set(id, Promise.resolve(URL.createObjectURL(blob)));
  // Ask the browser not to clear our storage when the disk gets full (no prompt in Chrome/Edge).
  if (!askedToPersist) {
    askedToPersist = true;
    void navigator.storage?.persist?.().catch(() => {});
  }
  return id;
}

/** A URL an <img> can show, or null if the picture is missing. */
export function url(id: string): Promise<string | null> {
  let p = urls.get(id);
  if (!p) {
    p = idb
      .get<Blob>(STORE, id)
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null);
    urls.set(id, p);
  }
  return p;
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** For backup files: the given pictures as data: URLs. */
export async function exportImages(ids: string[]) {
  const out: Record<string, string> = {};
  for (const id of ids) {
    const blob = await idb.get<Blob>(STORE, id).catch(() => undefined);
    if (blob) out[id] = await toDataUrl(blob);
  }
  return out;
}

/** From backup files: store each data: URL picture under its id. */
export async function importImages(map: Record<string, unknown>) {
  for (const [id, data] of Object.entries(map)) {
    if (!id || id.length > 64 || typeof data !== 'string' || !data.startsWith('data:image/')) continue;
    try {
      const blob = await (await fetch(data)).blob();
      await idb.put(STORE, id, blob);
      urls.delete(id);
    } catch {
      /* skip a broken picture, keep the rest */
    }
  }
}

/** Forget pictures no board uses any more (run at start-up, when no undo can bring them back). */
export async function cleanUp(keep: Set<string>) {
  try {
    const all = await idb.keys(STORE);
    await idb.del(STORE, all.filter((k) => !keep.has(k)));
  } catch {
    /* storage unavailable: nothing to clean */
  }
}

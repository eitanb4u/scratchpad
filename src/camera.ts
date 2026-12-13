/** The view onto the endless mat: pan, zoom, and converting screen ↔ world points. */
import { commit, state } from './store';
import { clamp } from './spring';

export const MIN_Z = 0.2;
export const MAX_Z = 4;

let mat: HTMLElement;
let world: HTMLElement;
const listeners = new Set<() => void>();

export function initCamera(matEl: HTMLElement, worldEl: HTMLElement) {
  mat = matEl;
  world = worldEl;
  apply();
}

export const onCamera = (fn: () => void) => listeners.add(fn);

export const toWorld = (sx: number, sy: number) => {
  const c = state.camera;
  return { x: (sx - c.x) / c.z, y: (sy - c.y) / c.z };
};
export const toScreen = (wx: number, wy: number) => {
  const c = state.camera;
  return { x: wx * c.z + c.x, y: wy * c.z + c.y };
};

export function apply() {
  const { x, y, z } = state.camera;
  world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
  // The cutting-mat grid moves and scales with the world.
  mat.style.setProperty('--gx', `${x}px`);
  mat.style.setProperty('--gy', `${y}px`);
  mat.style.setProperty('--gz', String(z));
  mat.style.setProperty('--minor', `${24 * z}px`);
  mat.style.setProperty('--major', `${120 * z}px`);
  mat.classList.toggle('is-far', z < 0.45);
  listeners.forEach((fn) => fn());
}

let persistTimer = 0;
function persist() {
  clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => commit('camera', () => {}, { undo: false }), 400);
}

export function panBy(dx: number, dy: number) {
  state.camera.x += dx;
  state.camera.y += dy;
  apply();
  persist();
}

export function zoomAt(sx: number, sy: number, nextZ: number) {
  const c = state.camera;
  const z = clamp(nextZ, MIN_Z, MAX_Z);
  const w = toWorld(sx, sy);
  c.z = z;
  c.x = sx - w.x * z;
  c.y = sy - w.y * z;
  apply();
  persist();
}

/** Smoothly move the camera (used by the zoom buttons and "show everything"). */
export function flyTo(x: number, y: number, z: number, ms = 380) {
  const from = { ...state.camera };
  const t0 = performance.now();
  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / ms);
    const k = ease(t);
    state.camera.x = from.x + (x - from.x) * k;
    state.camera.y = from.y + (y - from.y) * k;
    state.camera.z = from.z + (z - from.z) * k;
    apply();
    if (t < 1) requestAnimationFrame(step);
    else persist();
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) step(t0 + ms);
  else requestAnimationFrame(step);
}

export const viewSize = () => ({ w: mat.clientWidth, h: mat.clientHeight });

export function zoomBy(factor: number) {
  const { w, h } = viewSize();
  const c = state.camera;
  const z = clamp(c.z * factor, MIN_Z, MAX_Z);
  const wc = toWorld(w / 2, h / 2);
  flyTo(w / 2 - wc.x * z, h / 2 - wc.y * z, z, 220);
}

export function resetZoom() {
  zoomBy(1 / state.camera.z);
}

/** Centre the camera on a world point at the current zoom. */
export function centreOn(wx: number, wy: number, z = state.camera.z) {
  const { w, h } = viewSize();
  return { x: w / 2 - wx * z, y: h / 2 - wy * z, z };
}

/** Frame everything on the board, leaving room for the toolbar and the dock. */
export function fitAll(boxes: { l: number; t: number; r: number; b: number }[], animate = true) {
  const { w, h } = viewSize();
  if (!boxes.length) {
    const c = centreOn(0, 0, 1);
    if (animate) flyTo(c.x, c.y, 1);
    else {
      Object.assign(state.camera, c);
      apply();
    }
    return;
  }
  const l = Math.min(...boxes.map((b) => b.l));
  const t = Math.min(...boxes.map((b) => b.t));
  const r = Math.max(...boxes.map((b) => b.r));
  const b = Math.max(...boxes.map((bx) => bx.b));
  const padX = 80;
  const padTop = 110;
  const padBottom = 140;
  const z = clamp(Math.min((w - padX * 2) / (r - l || 1), (h - padTop - padBottom) / (b - t || 1)), MIN_Z, 1.25);
  const x = padX + (w - padX * 2 - (r - l) * z) / 2 - l * z;
  const y = padTop + (h - padTop - padBottom - (b - t) * z) / 2 - t * z;
  if (animate) flyTo(x, y, z);
  else {
    Object.assign(state.camera, { x, y, z });
    apply();
  }
}

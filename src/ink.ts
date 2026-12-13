/** The whiteboard layer: pen, highlighter, eraser, boxes, circles and arrows. */
import type { Ink, Shape, Stroke } from './types';
import { commit, state } from './store';
import { toWorld } from './camera';
import { keepOrder, uid } from './util';
import { isPicked, onSelection } from './selection';

export type DrawTool = 'pen' | 'marker' | 'eraser' | 'rect' | 'ellipse' | 'arrow';
export type Tool = 'hand' | 'select' | 'text' | DrawTool;
/** Tools that pick up and move cards (the rest draw or write). */
export const isPickTool = (t: Tool) => t === 'hand' || t === 'select';

export const INK_COLORS = ['#ffffff', '#1d1d1f', '#ffd43b', '#f5a352', '#ff5f57', '#4dabf7', '#f783ac', '#8ce99a'];
export const INK_SIZES = [2, 4, 8, 14];

export const brush = { color: INK_COLORS[0]!, size: INK_SIZES[1]! };

/** Font size for each pen size, from small label to title. */
export const TEXT_SIZES: Record<number, number> = { 2: 20, 4: 28, 8: 44, 14: 72 };
export const textSize = (penSize: number) => TEXT_SIZES[penSize] ?? 28;

const NS = 'http://www.w3.org/2000/svg';
let svg: SVGSVGElement;
let live: SVGElement | null = null;
const els = new Map<string, SVGElement>();

export function initInk(el: SVGSVGElement) {
  svg = el;
  render();
  onSelection(syncPicked);
}

/* ── Geometry → SVG ── */
const r1 = (n: number) => Math.round(n * 10) / 10;

function strokePath(p: number[]) {
  if (p.length < 4) {
    const [x = 0, y = 0] = p;
    return `M${x} ${y}l0.01 0`; // a dot
  }
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i]! + p[i + 2]!) / 2;
    const my = (p[i + 1]! + p[i + 3]!) / 2;
    d += `Q${p[i]} ${p[i + 1]} ${r1(mx)} ${r1(my)}`;
  }
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`;
}

function arrowPath(s: Shape) {
  const { x1, y1, x2, y2 } = s;
  const a = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const head = Math.min(len * 0.45, 10 + s.size * 2.6);
  const p = (ang: number) => `${r1(x2 - head * Math.cos(a + ang))} ${r1(y2 - head * Math.sin(a + ang))}`;
  return `M${x1} ${y1}L${x2} ${y2}M${p(0.48)}L${x2} ${y2}L${p(-0.48)}`;
}

function shapeD(s: Shape) {
  const l = Math.min(s.x1, s.x2);
  const t = Math.min(s.y1, s.y2);
  const w = Math.abs(s.x2 - s.x1);
  const hh = Math.abs(s.y2 - s.y1);
  if (s.shape === 'arrow') return arrowPath(s);
  if (s.shape === 'rect') {
    const rr = Math.min(10, w / 4, hh / 4);
    return `M${l + rr} ${t}H${l + w - rr}Q${l + w} ${t} ${l + w} ${t + rr}V${t + hh - rr}Q${l + w} ${t + hh} ${l + w - rr} ${t + hh}H${l + rr}Q${l} ${t + hh} ${l} ${t + hh - rr}V${t + rr}Q${l} ${t} ${l + rr} ${t}Z`;
  }
  const rx = w / 2;
  const ry = hh / 2;
  const cx = l + rx;
  const cy = t + ry;
  return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
}

function paint(path: SVGElement, ink: Ink) {
  path.setAttribute('d', ink.kind === 'stroke' ? strokePath(ink.points) : shapeD(ink));
  path.setAttribute('stroke', ink.color);
  const marker = ink.kind === 'stroke' && ink.tool === 'marker';
  path.setAttribute('stroke-width', String(marker ? ink.size * 3.2 : ink.size));
  path.classList.toggle('is-marker', marker);
}

/** Cheap fingerprint of where a drawing sits: it only changes when the drawing is moved. */
const where = (ink: Ink) =>
  ink.kind === 'stroke' ? `${ink.points[0]},${ink.points[1]},${ink.points.length}` : `${ink.x1},${ink.y1},${ink.x2},${ink.y2}`;

function make(ink: Ink) {
  const p = document.createElementNS(NS, 'path');
  p.dataset.id = ink.id;
  paint(p, ink);
  p.dataset.at = where(ink);
  return p;
}

/** Drawings only ever get added, removed or moved as a whole, so reconciling stays cheap. */
export function render() {
  const seen = new Set<string>();
  let prev: Element | null = null;
  for (const ink of state.ink) {
    seen.add(ink.id);
    let el = els.get(ink.id);
    if (!el) els.set(ink.id, (el = make(ink)));
    else if (el.dataset.at !== where(ink)) {
      paint(el, ink);
      el.dataset.at = where(ink);
    }
    el.removeAttribute('transform');
    el.classList.remove('is-erased');
    el.classList.toggle('is-picked', isPicked(ink.id));
    keepOrder(svg, el, prev);
    prev = el;
  }
  for (const [id, el] of els)
    if (!seen.has(id)) {
      el.remove();
      els.delete(id);
    }
  if (live && live !== svg.lastChild) svg.append(live);
}

/* ── Drawing ── */
type Session = { move: (e: PointerEvent) => void; end: (cancel?: boolean) => void };

const penEvent = (type: string, e: PointerEvent) =>
  document.dispatchEvent(new CustomEvent(type, { detail: { x: e.clientX, y: e.clientY } }));

export function begin(tool: DrawTool, e: PointerEvent): Session {
  if (tool === 'eraser') return erase(e);
  const start = toWorld(e.clientX, e.clientY);
  const id = uid();

  if (tool === 'pen' || tool === 'marker') {
    const stroke: Stroke = { id, kind: 'stroke', tool, color: brush.color, size: brush.size, points: [r1(start.x), r1(start.y)] };
    live = make(stroke);
    live.classList.add('is-live');
    svg.append(live);
    penEvent('pen:move', e);
    const minGap = 1.2 / state.camera.z;
    return {
      move(ev) {
        const events = ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev];
        if (ev.shiftKey) {
          const w = toWorld(ev.clientX, ev.clientY);
          stroke.points = [stroke.points[0]!, stroke.points[1]!, r1(w.x), r1(w.y)];
        } else
          for (const ce of events) {
            const w = toWorld(ce.clientX, ce.clientY);
            const px = stroke.points[stroke.points.length - 2]!;
            const py = stroke.points[stroke.points.length - 1]!;
            if (Math.hypot(w.x - px, w.y - py) < minGap) continue;
            stroke.points.push(r1(w.x), r1(w.y));
          }
        paint(live!, stroke);
        penEvent('pen:move', ev);
      },
      end(cancel) {
        live?.remove();
        live = null;
        document.dispatchEvent(new CustomEvent('pen:up'));
        if (!cancel) commit('ink', (s) => s.ink.push(stroke));
      },
    };
  }

  const shape: Shape = { id, kind: 'shape', shape: tool, color: brush.color, size: brush.size, x1: r1(start.x), y1: r1(start.y), x2: r1(start.x), y2: r1(start.y) };
  live = make(shape);
  live.classList.add('is-live');
  svg.append(live);
  return {
    move(ev) {
      const w = toWorld(ev.clientX, ev.clientY);
      let dx = w.x - shape.x1;
      let dy = w.y - shape.y1;
      if (ev.shiftKey) {
        if (tool === 'arrow') {
          const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(dx, dy);
          dx = Math.cos(a) * len;
          dy = Math.sin(a) * len;
        } else {
          const m = Math.max(Math.abs(dx), Math.abs(dy));
          dx = Math.sign(dx || 1) * m;
          dy = Math.sign(dy || 1) * m;
        }
      }
      shape.x2 = r1(shape.x1 + dx);
      shape.y2 = r1(shape.y1 + dy);
      paint(live!, shape);
    },
    end(cancel) {
      live?.remove();
      live = null;
      const big = Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) * state.camera.z > 6;
      if (!cancel && big) commit('ink', (s) => s.ink.push(shape));
    },
  };
}

/* ── Eraser: removes whole strokes/shapes it touches; one undo step per swipe ── */
function polyline(ink: Ink): number[] {
  if (ink.kind === 'stroke') return ink.points;
  const { x1, y1, x2, y2 } = ink;
  if (ink.shape === 'arrow') return [x1, y1, x2, y2];
  const l = Math.min(x1, x2);
  const t = Math.min(y1, y2);
  const r = Math.max(x1, x2);
  const b = Math.max(y1, y2);
  if (ink.shape === 'rect') return [l, t, r, t, r, b, l, b, l, t];
  const out: number[] = [];
  const cx = (l + r) / 2;
  const cy = (t + b) / 2;
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    out.push(cx + Math.cos(a) * (r - l) / 2, cy + Math.sin(a) * (b - t) / 2);
  }
  return out;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const k = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + k * dx), py - (ay + k * dy));
}

function hits(ink: Ink, x: number, y: number, radius: number) {
  const p = polyline(ink);
  const reach = radius + (ink.kind === 'stroke' && ink.tool === 'marker' ? ink.size * 1.6 : ink.size / 2);
  if (p.length === 2) return Math.hypot(x - p[0]!, y - p[1]!) <= reach;
  for (let i = 0; i < p.length - 2; i += 2) if (segDist(x, y, p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!) <= reach) return true;
  return false;
}

function erase(e: PointerEvent): Session {
  const gone = new Set<string>();
  const radius = 9 / state.camera.z;
  let last = toWorld(e.clientX, e.clientY);
  const at = (x: number, y: number) => {
    for (const ink of state.ink)
      if (!gone.has(ink.id) && hits(ink, x, y, radius)) {
        gone.add(ink.id);
        els.get(ink.id)?.classList.add('is-erased');
      }
  };
  at(last.x, last.y);
  return {
    move(ev) {
      const w = toWorld(ev.clientX, ev.clientY);
      // sample along fast swipes so nothing slips between events
      const steps = Math.max(1, Math.ceil(Math.hypot(w.x - last.x, w.y - last.y) / radius));
      for (let i = 1; i <= steps; i++) at(last.x + ((w.x - last.x) * i) / steps, last.y + ((w.y - last.y) * i) / steps);
      last = w;
    },
    end(cancel) {
      if (cancel || !gone.size) {
        gone.forEach((id) => els.get(id)?.classList.remove('is-erased'));
        return;
      }
      commit('ink', (s) => (s.ink = s.ink.filter((i) => !gone.has(i.id))));
    },
  };
}

export function inkBoxes() {
  return state.ink.map((ink) => {
    const p = polyline(ink);
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      l = Math.min(l, p[i]!);
      r = Math.max(r, p[i]!);
      t = Math.min(t, p[i + 1]!);
      b = Math.max(b, p[i + 1]!);
    }
    return { l, t, r, b };
  });
}

/* ── For the Select tool ── */
/** Show picked drawings as picked. */
export function syncPicked() {
  for (const [id, el] of els) el.classList.toggle('is-picked', isPicked(id));
}

/** Slide drawings on screen while a group is dragged (the saved position changes on drop). */
export function previewOffset(ids: Iterable<string>, dx: number, dy: number) {
  for (const id of ids) els.get(id)?.setAttribute('transform', `translate(${dx} ${dy})`);
}

/** The topmost drawing under a world point, if any. `slop` is extra reach in world units. */
export function inkAt(x: number, y: number, slop: number) {
  for (let i = state.ink.length - 1; i >= 0; i--) if (hits(state.ink[i]!, x, y, slop)) return state.ink[i]!.id;
  return null;
}

/** Does any line of this drawing touch the world rectangle? (Liang–Barsky per segment.) */
export function inkInRect(ink: Ink, x1: number, y1: number, x2: number, y2: number) {
  const pad = ink.kind === 'stroke' && ink.tool === 'marker' ? ink.size * 1.6 : ink.size / 2;
  const l = Math.min(x1, x2) - pad;
  const r = Math.max(x1, x2) + pad;
  const t = Math.min(y1, y2) - pad;
  const b = Math.max(y1, y2) + pad;
  const p = polyline(ink);
  const inside = (x: number, y: number) => x >= l && x <= r && y >= t && y <= b;
  if (p.length === 2) return inside(p[0]!, p[1]!);
  for (let i = 0; i < p.length - 2; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, bx = p[i + 2]!, by = p[i + 3]!;
    if (inside(ax, ay) || inside(bx, by)) return true;
    const dx = bx - ax;
    const dy = by - ay;
    let lo = 0;
    let hi = 1;
    const clip = (q: number, d: number) => {
      if (d === 0) return q >= 0;
      const k = q / d;
      if (d < 0) {
        if (k > hi) return false;
        if (k > lo) lo = k;
      } else {
        if (k < lo) return false;
        if (k < hi) hi = k;
      }
      return true;
    };
    if (clip(ax - l, -dx) && clip(r - ax, dx) && clip(ay - t, -dy) && clip(b - ay, dy) && lo <= hi) return true;
  }
  return false;
}

export const inkElement = (id: string) => els.get(id);

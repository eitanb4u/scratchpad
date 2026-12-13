/** Routes pointer, wheel and touch input on the mat to panning, zooming and drawing. */
import { panBy, zoomAt, apply } from './camera';
import { begin, type Tool } from './ink';
import { addText, select } from './items';
import { state } from './store';
import { typing } from './util';

let mat: HTMLElement;
let tool: Tool = 'select';
let spaceHeld = false;
const toolListeners = new Set<(t: Tool) => void>();

export const currentTool = () => tool;
export const onTool = (fn: (t: Tool) => void) => toolListeners.add(fn);

export function setTool(next: Tool) {
  tool = next;
  mat.className = mat.className.replace(/\btool-\S+/g, '').trim() + ` tool-${next}`;
  if (next !== 'select') {
    select(null);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }
  toolListeners.forEach((fn) => fn(next));
}

export function initBoard(el: HTMLElement) {
  mat = el;
  setTool('select');

  const touches = new Map<number, { x: number; y: number }>();
  let session: { move: (e: PointerEvent) => void; end: (cancel?: boolean) => void } | null = null;
  let panning: { id: number; x: number; y: number } | null = null;
  let pinch: { d: number; cx: number; cy: number; z: number } | null = null;

  const endSession = (cancel = false) => {
    session?.end(cancel);
    session = null;
  };

  mat.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        // Second finger: switch to pinch-zoom, drop whatever the first finger started.
        endSession(true);
        panning = null;
        const [a, b] = [...touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, z: state.camera.z };
        return;
      }
    }
    const onItem = (e.target as HTMLElement).closest('.item');
    // Text tool: click an empty spot to start writing there; click away to finish.
    if (tool === 'text' && e.button === 0 && !spaceHeld) {
      if (onItem) return; // a text card: its own field takes the click
      e.preventDefault();
      const active = document.activeElement as HTMLElement | null;
      if (active?.closest('.mat .item')) active.blur();
      else addText(e.clientX, e.clientY);
      return;
    }
    const wantsPan = e.button === 1 || spaceHeld || (tool === 'select' && !onItem && e.button === 0);
    if (wantsPan) {
      if (onItem && !spaceHeld && e.button !== 1) return;
      e.preventDefault();
      if (!onItem) {
        select(null);
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
      panning = { id: e.pointerId, x: e.clientX, y: e.clientY };
      mat.classList.add('is-panning');
      mat.setPointerCapture(e.pointerId);
      return;
    }
    if (tool !== 'select' && tool !== 'text' && e.button === 0) {
      e.preventDefault();
      mat.setPointerCapture(e.pointerId);
      session = begin(tool, e);
    }
  });

  mat.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size >= 2) {
        const [a, b] = [...touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        panBy(cx - pinch.cx, cy - pinch.cy);
        zoomAt(cx, cy, pinch.z * (d / (pinch.d || 1)));
        pinch.cx = cx;
        pinch.cy = cy;
        return;
      }
    }
    if (panning && e.pointerId === panning.id) {
      panBy(e.clientX - panning.x, e.clientY - panning.y);
      panning.x = e.clientX;
      panning.y = e.clientY;
      return;
    }
    session?.move(e);
  });

  const up = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (panning && e.pointerId === panning.id) {
      panning = null;
      mat.classList.remove('is-panning');
    }
    if (session) endSession(e.type === 'pointercancel');
  };
  mat.addEventListener('pointerup', up);
  mat.addEventListener('pointercancel', up);
  mat.addEventListener('lostpointercapture', (e) => {
    if (session && !touches.size) endSession(false);
    if (panning && e.pointerId === panning.id) {
      panning = null;
      mat.classList.remove('is-panning');
    }
  });

  // Mouse wheel zooms toward the pointer; trackpad pinches (ctrl+wheel) zoom too;
  // sideways trackpad swipes pan.
  mat.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (!e.ctrlKey && (Math.abs(dx) > 0.5 || e.shiftKey)) {
        panBy(-(e.shiftKey ? dy : dx), e.shiftKey ? 0 : -dy);
        return;
      }
      const speed = e.ctrlKey ? 0.01 : 0.0018;
      zoomAt(e.clientX, e.clientY, state.camera.z * Math.exp(-dy * speed));
    },
    { passive: false },
  );

  // Hold space to pan with any tool.
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || typing(e) || e.repeat) return;
    e.preventDefault();
    spaceHeld = true;
    mat.classList.add('is-space');
  });
  addEventListener('keyup', (e) => {
    if (e.code !== 'Space') return;
    spaceHeld = false;
    mat.classList.remove('is-space');
  });
  addEventListener('blur', () => {
    spaceHeld = false;
    mat.classList.remove('is-space');
  });

  addEventListener('resize', apply);
}

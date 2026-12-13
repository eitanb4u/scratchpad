/** Routes pointer, wheel and touch input on the mat to panning, zooming and drawing. */
import { panBy, zoomAt, apply, toWorld } from './camera';
import { begin, inkAt, isPickTool, type Tool } from './ink';
import { addText, dragGroup, select } from './items';
import { startMarquee } from './picker';
import { clearSelection, isPicked, setSelection, togglePicked } from './selection';
import { state } from './store';
import { typing } from './util';

let mat: HTMLElement;
let tool: Tool = 'hand';
let spaceHeld = false;
const toolListeners = new Set<(t: Tool) => void>();

export const currentTool = () => tool;
export const onTool = (fn: (t: Tool) => void) => toolListeners.add(fn);

export function setTool(next: Tool) {
  tool = next;
  mat.className = mat.className.replace(/\btool-\S+/g, '').trim() + ` tool-${next}`;
  mat.classList.toggle('can-pick', isPickTool(next));
  if (!isPickTool(next)) {
    clearSelection();
    (document.activeElement as HTMLElement | null)?.blur?.();
  }
  toolListeners.forEach((fn) => fn(next));
}

export function initBoard(el: HTMLElement) {
  mat = el;
  setTool('hand');

  // Hand and Select: a press on a drawing's line picks that drawing up, the same way a card is
  // picked up. Drawings sit above the cards, so they get the press first.
  mat.addEventListener(
    'pointerdown',
    (e) => {
      if (!isPickTool(tool) || e.button !== 0 || spaceHeld || (e.pointerType === 'touch' && touches.size)) return;
      const target = e.target as HTMLElement;
      if (target.closest('button, .sel-bar, textarea:focus, input:focus')) return;
      const w = toWorld(e.clientX, e.clientY);
      const id = inkAt(w.x, w.y, (e.pointerType === 'touch' ? 12 : 6) / state.camera.z);
      if (!id) return;
      e.stopPropagation();
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur?.();
      if (tool === 'select' && (e.shiftKey || e.ctrlKey || e.metaKey)) return togglePicked(id);
      if (!isPicked(id)) setSelection([id]);
      dragGroup(e, () => setSelection([id]));
    },
    { capture: true },
  );

  // Show a grab hand over a drawing you could pick up (checked once per frame at most).
  let hoverRaf = 0;
  let hoverAt = { x: 0, y: 0 };
  const clearHover = () => mat.classList.remove('over-ink');
  mat.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !isPickTool(tool) || e.buttons) return;
    hoverAt = { x: e.clientX, y: e.clientY };
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      const w = toWorld(hoverAt.x, hoverAt.y);
      mat.classList.toggle('over-ink', isPickTool(tool) && !!inkAt(w.x, w.y, 6 / state.camera.z));
    });
  });
  mat.addEventListener('pointerleave', clearHover);
  onTool(clearHover);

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
    const wantsPan = e.button === 1 || spaceHeld || (tool === 'hand' && !onItem && e.button === 0);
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
    // Select tool on an empty spot: drag out a selection box.
    if (tool === 'select' && e.button === 0) {
      if (onItem) return; // the card handles its own press
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur?.();
      mat.setPointerCapture(e.pointerId);
      session = startMarquee(e);
      return;
    }
    if (!isPickTool(tool) && tool !== 'text' && e.button === 0) {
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

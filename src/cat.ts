/**
 * Bug, the house cat. Ported from eitanmakes.com, where he lives on the desk; this is his home.
 *  - wanders the mat, tail flicking, legs in diagonal pairs
 *  - sizes up a note, taps it, crouches and shoves it; the note wobbles and drifts back
 *  - chases your pen while you draw and bats at it (new)
 *  - when you've been away a while he curls up on a note for a nap (new)
 *  - greets you when you come home, comments when you tick things off or delete them (new)
 *  - pick him up by the scruff, he dangles, and lands with a squash
 * Modes (menu → Bug): lively, calm (no pushing/chasing), sits still, out exploring (hidden).
 * Small screens and reduced motion: he sits in the corner and blinks.
 */
import { animate, clamp, reducedMotion } from './spring';
import { t } from './i18n';
import { state } from './store';
import { elements, nudge } from './items';
import { onCamera, toScreen, toWorld } from './camera';
import { pick } from './util';

const FEET = 70 / 80; // where his paws touch the mat, as a share of his height
const NAP_AFTER = 45000;
const BOTTOM = 104; // clear of the dock

type Box = { l: number; t: number; r: number; b: number };

const SVG = `<svg class="cat-svg" viewBox="0 0 100 80" aria-hidden="true">
<g class="cat-all">
  <g class="cat-tail">
    <path d="M24 50 C 10 49 6 34 13 23" fill="none" stroke="#ea8a3c" stroke-width="7" stroke-linecap="round" />
    <path d="M10.6 30.5 l5.6 1.2 M9.6 38.5 l5.8 -0.6" stroke="#cf6f27" stroke-width="2.6" stroke-linecap="round" />
  </g>
  <g class="leg leg-a"><rect x="25" y="55" width="7.5" height="15" rx="3.75" fill="#e3833a" /><rect x="25" y="66" width="7.5" height="4.5" rx="2.25" fill="#fff1dc" /></g>
  <g class="leg leg-b"><rect x="36" y="55" width="7.5" height="15" rx="3.75" fill="#e3833a" /><rect x="36" y="66" width="7.5" height="4.5" rx="2.25" fill="#fff1dc" /></g>
  <g class="leg leg-b"><rect x="55" y="55" width="7.5" height="15" rx="3.75" fill="#e3833a" /><rect x="55" y="66" width="7.5" height="4.5" rx="2.25" fill="#fff1dc" /></g>
  <rect x="19" y="39" width="54" height="25" rx="12.5" fill="#f5a352" />
  <path d="M30 57 q16 7 34 0" fill="none" stroke="#fff1dc" stroke-width="6" stroke-linecap="round" opacity="0.9" />
  <path d="M36 41 q3 4.5 0.5 8.5 M44.5 40.5 q3 4.5 0.5 8.5 M53 41 q3 4.5 0.5 8.5" fill="none" stroke="#e07f33" stroke-width="3" stroke-linecap="round" />
  <g class="leg leg-a cat-paw" data-cat-paw><rect x="64" y="55" width="7.5" height="15" rx="3.75" fill="#f09a4b" /><rect x="64" y="66" width="7.5" height="4.5" rx="2.25" fill="#fff1dc" /></g>
  <g class="cat-head">
    <path d="M63 28 L64.5 11.5 L74.5 21.5 Z" fill="#f09a4b" stroke="#f09a4b" stroke-width="2.5" stroke-linejoin="round" />
    <path d="M66 24.5 L66.8 16.5 L71.5 21.5 Z" fill="#f7b9a6" />
    <path d="M80 21 L89.5 11 L91 28 Z" fill="#f5a352" stroke="#f5a352" stroke-width="2.5" stroke-linejoin="round" />
    <path d="M83.5 21.5 L88.6 16 L89.2 24.5 Z" fill="#f7b9a6" />
    <circle cx="77" cy="35" r="16" fill="#f5a352" />
    <path d="M72.5 21.5 v4 M77 20.5 v4.5 M81.5 21.5 v4" stroke="#e07f33" stroke-width="2.4" stroke-linecap="round" />
    <ellipse cx="80" cy="42" rx="7.5" ry="5" fill="#fff1dc" />
    <g class="cat-eyes" data-cat-eyes>
      <g class="cat-eye"><ellipse cx="72.5" cy="34.5" rx="2.5" ry="3.3" fill="#2b2420" /><circle cx="73.3" cy="33.3" r="0.9" fill="#fff" /></g>
      <g class="cat-eye"><ellipse cx="84" cy="34.5" rx="2.5" ry="3.3" fill="#2b2420" /><circle cx="84.8" cy="33.3" r="0.9" fill="#fff" /></g>
    </g>
    <g class="cat-eyes-shut" fill="none" stroke="#2b2420" stroke-width="1.8" stroke-linecap="round">
      <path d="M69.8 35 q2.7 2.4 5.4 0" /><path d="M81.3 35 q2.7 2.4 5.4 0" />
    </g>
    <path d="M78.6 39.3 h3.4 l-1.7 2.1 z" fill="#ef8597" stroke="#ef8597" stroke-width="0.8" stroke-linejoin="round" />
    <path d="M80.3 41.4 q-0.6 2.2 -2.8 1.6 M80.3 41.4 q0.6 2.2 2.8 1.6" fill="none" stroke="#7a4f3a" stroke-width="1" stroke-linecap="round" />
    <path d="M86 41 l9 -2 M86 43 l9 1.2" stroke="#fff" stroke-width="0.9" stroke-linecap="round" opacity="0.85" />
  </g>
  <g class="cat-zzz" fill="#fff" font-family="var(--font)" font-weight="800">
    <text x="86" y="14" font-size="9">z</text><text x="93" y="6" font-size="7">z</text>
  </g>
</g>
</svg>`;

let relabel = () => {};
let restart = () => {};

/** Call after the language or Bug's mode changes. */
export function refreshBug() {
  relabel();
  restart();
}

export function initBug(layer: HTMLElement) {
  layer.innerHTML = `<div class="cat" data-cat>
    <span class="cat-bubble" aria-live="polite"></span>
    <button class="cat-btn" type="button">
      <span class="cat-flip"><span class="cat-shadow" aria-hidden="true"></span><span class="cat-pose">${SVG}</span></span>
    </button>
  </div>`;
  const cat = layer.querySelector<HTMLElement>('.cat')!;
  const btn = cat.querySelector<HTMLButtonElement>('.cat-btn')!;
  const pose = cat.querySelector<HTMLElement>('.cat-pose')!;
  const paw = cat.querySelector<SVGGElement>('[data-cat-paw]')!;
  const eyes = cat.querySelector<SVGGElement>('[data-cat-eyes]')!;
  const bubble = cat.querySelector<HTMLElement>('.cat-bubble')!;
  const narrow = matchMedia('(max-width: 760px)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

  let x = 0; // paws, in screen pixels
  let y = 0;
  let w = 96;
  let h = 77;
  let facing = 1; // 1 → right, -1 → left
  let gen = 0; // bump to cancel whatever he's doing
  let mode: 'off' | 'roam' | 'static' = 'off';
  let entered = false;
  let napping = false;
  let held = false;
  let chasing = false;
  let pushing = '';
  let lastPush = '';
  let lastActivity = performance.now();
  let line = 0;
  let hideTimer = 0;
  let perch: { id: string; wx: number; wy: number } | null = null; // napping on a note
  const pen = { x: 0, y: 0 };

  relabel = () => btn.setAttribute('aria-label', t.bug.label);
  relabel();

  const setting = () => state.settings.bug;
  const lively = () => setting() === 'lively';

  /* ── Geometry ── */
  const measure = () => {
    w = cat.offsetWidth || 96;
    h = cat.offsetHeight || 77;
  };
  const place = () => {
    cat.style.transform = `translate3d(${(x - w / 2).toFixed(1)}px, ${(y - h * FEET).toFixed(1)}px, 0)`;
  };
  const face = (dir: number) => {
    if (dir === facing) return;
    facing = dir;
    cat.classList.toggle('is-left', dir < 0);
  };
  // Stay clear of the top bar (one or two rows, depending on the window width).
  const top = () => (document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 60) + 14;
  const bounds = () => ({
    minX: w / 2 + 8,
    maxX: innerWidth - w / 2 - 8,
    minY: top() + h * FEET,
    maxY: innerHeight - BOTTOM,
  });
  const rect = (el: Element): Box => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  };

  /* ── Timing that can be cancelled ── */
  const wait = (ms: number, g: number) => new Promise<boolean>((done) => setTimeout(() => done(g === gen), ms));
  const cancel = () => {
    gen++;
    pushing = '';
    cat.classList.remove('is-walking', 'is-crouch', 'is-look');
  };

  /* ── Speech ── */
  const say = (text: string, ms = 2600) => {
    bubble.textContent = text;
    bubble.classList.add('is-on');
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => bubble.classList.remove('is-on'), ms);
  };

  /* ── Little body animations ── */
  const hop = () => {
    if (reducedMotion()) return;
    pose.animate(
      [
        { transform: 'translateY(0) scale(1, 1)' },
        { transform: 'translateY(0) scale(1.14, 0.84)', offset: 0.16 },
        { transform: 'translateY(-20px) scale(0.9, 1.12)', offset: 0.42 },
        { transform: 'translateY(0) scale(1.1, 0.9)', offset: 0.68 },
        { transform: 'translateY(0) scale(0.98, 1.02)', offset: 0.84 },
        { transform: 'translateY(0) scale(1, 1)' },
      ],
      { duration: 700, easing: 'cubic-bezier(.3,.7,.4,1)' },
    );
  };
  const land = () =>
    pose.animate(
      [{ transform: 'scale(1, 1)' }, { transform: 'scale(1.14, 0.84)', offset: 0.35 }, { transform: 'scale(0.97, 1.03)', offset: 0.7 }, { transform: 'scale(1, 1)' }],
      { duration: 420, easing: 'ease-out' },
    );
  const tap = (big = false) =>
    paw.animate(
      [
        { rotate: '0deg' },
        { rotate: big ? '-88deg' : '-70deg', offset: 0.42 },
        { rotate: big ? '-88deg' : '-70deg', offset: 0.6 },
        { rotate: '0deg' },
      ],
      { duration: big ? 460 : 380, easing: 'cubic-bezier(.3,.7,.4,1)' },
    );
  const lunge = () =>
    pose.animate(
      [{ transform: 'translateX(0) scale(1, 1)' }, { transform: 'translateX(5px) scale(1.05, 0.95)', offset: 0.32 }, { transform: 'translateX(0) scale(1, 1)' }],
      { duration: 460, easing: 'cubic-bezier(.3,.7,.4,1)' },
    );
  const stretch = () =>
    pose.animate([{ transform: 'scale(1, 1)' }, { transform: 'scale(1.16, 0.88) translateY(2px)', offset: 0.45 }, { transform: 'scale(1, 1)' }], {
      duration: 900,
      easing: 'ease-in-out',
    });

  /* ── Walking ── */
  function walkTo(tx: number, ty: number, g: number, speedK = 1): Promise<boolean> {
    const b = bounds();
    tx = clamp(tx, b.minX, b.maxX);
    ty = clamp(ty, b.minY, b.maxY);
    return new Promise((done) => {
      if (Math.hypot(tx - x, ty - y) < 2) return done(g === gen);
      cat.classList.add('is-walking');
      const speed = 125 * speedK;
      animate((dt) => {
        if (g !== gen) {
          cat.classList.remove('is-walking');
          done(false);
          return false;
        }
        const dx = tx - x;
        const dy = ty - y;
        const d = Math.hypot(dx, dy);
        if (Math.abs(dx) > 3) face(dx > 0 ? 1 : -1);
        const step = speed * dt;
        if (d <= step) {
          x = tx;
          y = ty;
          place();
          cat.classList.remove('is-walking');
          done(true);
          return false;
        }
        x += (dx / d) * step;
        y += (dy / d) * step;
        place();
        return true;
      });
    });
  }

  /* ── Choosing what to do ── */
  const onScreen = (r: Box) => r.l >= 0 && r.r <= innerWidth && r.t >= top() - 24 && r.b <= innerHeight - 40;
  const editingIn = (el: HTMLElement) => el.contains(document.activeElement);

  function pickNote(): { id: string; el: HTMLElement } | null {
    const pool = elements().filter(({ id, el }) => {
      if (id === lastPush || el.classList.contains('is-dragging') || editingIn(el)) return false;
      const r = rect(el);
      return onScreen(r) && r.r - r.l > 60;
    });
    return pool.length ? pick(pool) : null;
  }

  function freeSpot(from = x, reach = 420): [number, number] {
    const b = bounds();
    for (let i = 0; i < 12; i++) {
      const px = clamp(from + (Math.random() - 0.5) * 2 * reach, b.minX, b.maxX);
      const py = b.minY + Math.random() * (b.maxY - b.minY);
      if (Math.hypot(px - x, py - y) > w * 0.8) return [px, py];
    }
    return [x, y];
  }

  async function push(target: { id: string; el: HTMLElement }, g: number) {
    pushing = target.id;
    const r = rect(target.el);
    const dir = x < (r.l + r.r) / 2 ? 1 : -1; // push it away from where he's coming from
    const edge = dir > 0 ? r.l : r.r;
    const tx = edge - dir * w * 0.36;
    const ty = clamp(r.t + (r.b - r.t) * 0.6 + h * 0.12, r.t + h * 0.4, r.b + h * 0.08);
    if (!(await walkTo(tx, ty, g))) return;
    face(dir);
    if (!(await wait(380 + Math.random() * 520, g))) return; // sizes it up

    const taps = Math.random() < 0.6 ? 2 : 1;
    for (let i = 0; i < taps; i++) {
      tap();
      setTimeout(() => g === gen && nudge(target.id, dir * 5, 1400), 160);
      if (!(await wait(480 + Math.random() * 300, g))) return;
    }

    cat.classList.add('is-crouch'); // wind-up
    const ok = await wait(220, g);
    cat.classList.remove('is-crouch');
    if (!ok) return;
    lunge();
    tap(true);
    setTimeout(() => g === gen && nudge(target.id, dir * (28 + Math.random() * 16), 2600 + Math.random() * 1400), 150);
    lastPush = target.id;
    pushing = '';
    if (!(await wait(650, g))) return;

    // "Wasn't me."
    cat.classList.add('is-look');
    eyes.style.transform = '';
    if (Math.random() < 0.25) say(pick(t.bug.push), 2200);
    await wait(1200, g);
    cat.classList.remove('is-look');
  }

  /** Curl up on a note if there's one in view, otherwise right here. */
  async function goNap(g: number): Promise<void> {
    const spot = elements().find(({ el }) => el.dataset.kind !== 'text' && onScreen(rect(el)) && !editingIn(el));
    if (spot) {
      const r = rect(spot.el);
      const tx = clamp((r.l + r.r) / 2 + (Math.random() - 0.5) * (r.r - r.l) * 0.3, r.l + w / 2, r.r - w / 2);
      const ty = r.t + Math.min(r.b - r.t, h) * 0.75;
      if (!(await walkTo(tx, ty, g, 0.8))) return;
      if (performance.now() - lastActivity < NAP_AFTER) return life(g); // you came back on the way
      const world = toWorld(x, y);
      perch = { id: spot.id, wx: world.x, wy: world.y };
    }
    napping = true;
    cat.classList.add('is-napping');
  }

  async function life(g: number): Promise<void> {
    while (g === gen && !paused()) {
      if (performance.now() - lastActivity > NAP_AFTER) return goNap(g); // wake() starts a new life
      if (!(await wait(1800 + Math.random() * 3200, g))) return;
      const target = lively() && Math.random() < 0.55 ? pickNote() : null;
      if (target) await push(target, g);
      else {
        const [tx, ty] = freeSpot();
        await walkTo(tx, ty, g);
      }
    }
  }

  function wake(quiet = false) {
    if (!napping) return;
    napping = false;
    perch = null;
    cat.classList.remove('is-napping');
    if (quiet || mode !== 'roam' || paused()) return;
    stretch();
    const g = ++gen;
    void wait(900, g).then((ok) => {
      if (ok) void life(g);
    });
  }

  /* ── Start / stop with the mode, screen size, visibility and motion settings ── */
  const paused = () => document.hidden;

  function greeting() {
    const hr = new Date().getHours();
    if (hr >= 5 && hr < 10) return t.bug.morning;
    if (hr >= 23 || hr < 4) return t.bug.night;
    return pick(t.bug.hello);
  }

  function enter() {
    measure();
    const b = bounds();
    const rtl = document.documentElement.dir === 'rtl';
    y = clamp(innerHeight * 0.7, b.minY, b.maxY);
    x = rtl ? innerWidth + w : -w; // walks in from the side text starts on
    face(rtl ? -1 : 1);
    place();
    cat.classList.add('is-ready');
    entered = true;
    const g = ++gen;
    const [tx, ty] = freeSpot(rtl ? b.maxX - 220 : b.minX + 220, 160);
    void walkTo(tx, ty, g).then(async (ok) => {
      if (!ok) return;
      try {
        if (!sessionStorage.getItem('bug-hi')) {
          sessionStorage.setItem('bug-hi', '1');
          cat.classList.add('is-look');
          say(greeting(), 3200);
          await wait(1500, g);
          cat.classList.remove('is-look');
        }
      } catch {
        /* storage blocked: skip the hello */
      }
      if (g === gen) void life(g);
    });
  }

  function sitInCorner() {
    measure();
    const rtl = document.documentElement.dir === 'rtl';
    x = rtl ? innerWidth - w / 2 - 22 : w / 2 + 22;
    y = innerHeight - BOTTOM + 6;
    face(rtl ? -1 : 1);
    place();
  }

  function start() {
    cancel();
    wake(true);
    chasing = false;
    const s = setting();
    cat.hidden = s === 'away';
    if (s === 'away') {
      mode = 'off';
      return;
    }
    if (s === 'sit' || narrow.matches || reducedMotion()) {
      mode = 'static';
      cat.classList.add('is-ready');
      sitInCorner();
      return;
    }
    mode = 'roam';
    if (paused()) return;
    if (!entered) {
      const g = gen;
      void wait(900, g).then((ok) => ok && !paused() && enter());
      return;
    }
    measure();
    const b = bounds();
    x = clamp(x, b.minX, b.maxX);
    y = clamp(y, b.minY, b.maxY);
    place();
    const g = ++gen;
    void life(g);
  }
  restart = start;

  narrow.addEventListener('change', start);
  document.addEventListener('visibilitychange', () => {
    if (mode !== 'roam') return;
    if (document.hidden) cancel();
    else start();
  });

  let resizeRaf = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      if (mode === 'static') return sitInCorner();
      if (mode !== 'roam' || !entered) return;
      measure();
      const b = bounds();
      x = clamp(x, b.minX, b.maxX);
      y = clamp(y, b.minY, b.maxY);
      place();
    });
  });

  // Napping on a note: he rides along when you pan or zoom the mat.
  onCamera(() => {
    if (!perch) return;
    const p = toScreen(perch.wx, perch.wy);
    x = p.x;
    y = p.y;
    place();
  });

  /* ── Chasing the pen (lively only) ── */
  let lastSwat = 0;
  let chaseEnd = 0;
  document.addEventListener('pen:move', (e) => {
    const d = (e as CustomEvent<{ x: number; y: number }>).detail;
    pen.x = d.x;
    pen.y = d.y;
    if (mode !== 'roam' || !lively() || held || chasing) return;
    startChase();
  });
  document.addEventListener('pen:up', () => {
    if (!chasing) return;
    clearTimeout(chaseEnd);
    chaseEnd = window.setTimeout(() => {
      if (!chasing) return;
      chasing = false;
      cat.classList.remove('is-walking');
      const g = ++gen;
      if (Math.random() < 0.35) say(pick(t.bug.chase), 1800);
      void wait(1400, g).then((ok) => {
      if (ok) void life(g);
    });
    }, 900);
  });

  function startChase() {
    cancel();
    wake(true);
    chasing = true;
    clearTimeout(chaseEnd);
    const g = gen;
    animate((dt) => {
      if (g !== gen || !chasing) {
        cat.classList.remove('is-walking');
        return false;
      }
      const b = bounds();
      const dir = pen.x >= x ? 1 : -1;
      const tx = clamp(pen.x - dir * w * 0.42, b.minX, b.maxX);
      const ty = clamp(pen.y + h * 0.22, b.minY, b.maxY);
      const dx = tx - x;
      const dy = ty - y;
      const dist = Math.hypot(dx, dy);
      const step = 210 * dt;
      if (dist > 6) {
        cat.classList.add('is-walking');
        if (Math.abs(dx) > 3) face(dx > 0 ? 1 : -1);
        x += (dx / dist) * Math.min(step, dist);
        y += (dy / dist) * Math.min(step, dist);
        place();
      } else {
        cat.classList.remove('is-walking');
        face(dir);
        const now = performance.now();
        if (now - lastSwat > 700) {
          lastSwat = now;
          tap(Math.random() < 0.3);
        }
      }
      return true;
    });
  }

  /* ── Reactions to what you do ── */
  document.addEventListener('bug:react', (e) => {
    if (mode === 'off' || held) return;
    const what = (e as CustomEvent<string>).detail;
    if (what === 'deleted' && Math.random() < 0.5) say(pick(t.bug.deleted), 1800);
    if (what === 'checked' && Math.random() < 0.45) {
      hop();
      say(pick(t.bug.checked), 1800);
    }
    if (what === 'launch' && Math.random() < 0.3) say(t.bug.launch, 1800);
    if (what === 'photo' && Math.random() < 0.5) {
      hop();
      say(pick(t.bug.photo), 2000);
    }
  });
  // A different board: whatever he was napping on or shoving is gone. He follows you over.
  document.addEventListener('board:switch', (e) => {
    if (mode === 'off') return;
    perch = null;
    lastPush = '';
    const created = (e as CustomEvent<{ created: boolean }>).detail?.created;
    if (mode === 'roam' && !held) {
      chasing = false;
      start();
    } else wake(true);
    if (created && Math.random() < 0.6) say(pick(t.bug.newBoard), 2000);
  });
  // You grabbed the note he was about to shove: he gives up on it.
  document.addEventListener('item:grab', (e) => {
    if (mode === 'roam' && pushing === (e as CustomEvent<string>).detail) {
      cancel();
      const g = gen;
      void wait(1600, g).then((ok) => {
      if (ok) void life(g);
    });
    }
  });

  /* ── He notices you ── */
  let px = 0;
  let py = 0;
  let lookRaf = 0;
  const lookAtPointer = () => {
    lookRaf = 0;
    if (napping || paused()) return;
    const r = cat.getBoundingClientRect();
    if (!r.width) return;
    const hx = r.left + r.width * (facing > 0 ? 0.77 : 0.23);
    const hy = r.top + r.height * 0.43;
    const dx = px - hx;
    const dy = py - hy;
    const d = Math.hypot(dx, dy) || 1;
    const m = Math.min(1, d / 220) * 1.7;
    eyes.style.transform = `translate(${((dx / d) * m * facing).toFixed(2)}px, ${((dy / d) * m).toFixed(2)}px)`;
  };
  const activity = () => {
    lastActivity = performance.now();
    if (napping) wake();
  };
  addEventListener(
    'pointermove',
    (e) => {
      activity();
      if (e.pointerType === 'touch') return;
      px = e.clientX;
      py = e.clientY;
      if (!lookRaf) lookRaf = requestAnimationFrame(lookAtPointer);
    },
    { passive: true },
  );
  addEventListener('keydown', activity);
  addEventListener('wheel', activity, { passive: true });

  // Blinks (and the odd double blink)
  const blink = () => {
    cat.classList.add('is-blinking');
    setTimeout(() => cat.classList.remove('is-blinking'), 120);
  };
  const scheduleBlink = () =>
    setTimeout(() => {
      if (!napping && !paused() && !reducedMotion()) {
        blink();
        if (Math.random() < 0.25) setTimeout(blink, 220);
      }
      scheduleBlink();
    }, 2200 + Math.random() * 4000);
  scheduleBlink();

  /* ── Pick him up by the scruff / click to say hi ── */
  let suppressClick = false;
  btn.addEventListener('pointerdown', (e) => {
    if (mode !== 'roam' || e.button !== 0 || e.pointerType === 'touch' || !finePointer.matches) return;
    const sx = e.clientX;
    const sy = e.clientY;
    const ox = x;
    const oy = y;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!moved) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        moved = true;
        held = true;
        chasing = false;
        cancel();
        wake(true);
        cat.classList.add('is-held');
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          /* fine without capture */
        }
      }
      x = ox + ev.clientX - sx;
      y = oy + ev.clientY - sy;
      if (Math.abs(ev.movementX) > 1) face(ev.movementX > 0 ? 1 : -1);
      place();
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      if (!moved) return;
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 60);
      held = false;
      cat.classList.remove('is-held');
      const b = bounds();
      x = clamp(x, b.minX, b.maxX);
      y = clamp(y, b.minY, b.maxY);
      place();
      land();
      const g = ++gen;
      void wait(1400, g).then((ok) => {
      if (ok) void life(g);
    });
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  });
  btn.addEventListener('dragstart', (e) => e.preventDefault());

  btn.addEventListener('click', () => {
    if (suppressClick || held) return;
    activity();
    hop();
    say(t.bug.lines[line % t.bug.lines.length]!);
    line++;
  });

  start();
}

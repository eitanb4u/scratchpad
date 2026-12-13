/**
 * A tiny damped-spring integrator and one shared animation loop.
 * Springs keep their velocity between targets, so motion never snaps.
 * (Same helpers Bug uses on eitanmakes.com.)
 */
export class Spring {
  value: number;
  target: number;
  velocity = 0;

  constructor(
    value: number,
    public stiffness = 260,
    public damping = 24,
  ) {
    this.value = value;
    this.target = value;
  }

  /** Advance by dt seconds (semi-implicit Euler, sub-stepped for stability). */
  step(dt: number) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const force = -this.stiffness * (this.value - this.target) - this.damping * this.velocity;
      this.velocity += force * h;
      this.value += this.velocity * h;
    }
  }

  get settled() {
    return Math.abs(this.velocity) < 0.02 && Math.abs(this.value - this.target) < 0.02;
  }
}

type Tick = (dt: number) => boolean; // return true while still animating
const ticks = new Set<Tick>();
let raf = 0;
let last = 0;

function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 1 / 60);
  last = now;
  for (const t of ticks) if (!t(dt)) ticks.delete(t);
  raf = ticks.size ? requestAnimationFrame(loop) : 0;
}

/** Run `tick` every frame until it returns false. */
export function animate(tick: Tick) {
  ticks.add(tick);
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

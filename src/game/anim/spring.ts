/** Frame-rate independent smoothing and springs shared by every animation in the lobby. */

/** Largest step a single update may take; longer frames (a hidden tab) are clamped to this. */
export const MAX_DT = 0.1;
const SUBSTEP = 1 / 240;

/** Exponential smoothing toward `target`; `lambda` is the rate (higher = snappier). */
export function damp(current: number, target: number, lambda: number, dt: number) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export interface Spring1 {
  value: number;
  velocity: number;
}

export function createSpring(value = 0): Spring1 {
  return { value, velocity: 0 };
}

/** Damped spring toward `target`. Mutates `s` and returns its new value. */
export function stepSpring(s: Spring1, target: number, stiffness: number, damping: number, dt: number) {
  let remaining = Math.min(Math.max(dt, 0), MAX_DT);
  while (remaining > 0) {
    const h = remaining < SUBSTEP ? remaining : SUBSTEP;
    s.velocity += (stiffness * (target - s.value) - damping * s.velocity) * h;
    s.value += s.velocity * h;
    remaining -= h;
  }
  return s.value;
}

import { describe, expect, it, vi } from "vitest";
import { ParticlePool } from "./particles";

describe("ParticlePool", () => {
  it("applies gravity", () => {
    const p = new ParticlePool(4);
    const i = p.spawn(0, 1, 0, 0, 0, 0, 1);
    p.step(0.1, -9.8, null, 0);
    expect(p.vy[i]).toBeCloseTo(-0.98, 5);
    expect(p.py[i]).toBeLessThan(1);
  });

  it("bounces off the floor and reports the impact speed", () => {
    const p = new ParticlePool(4);
    const i = p.spawn(0, 0.01, 0, 0, -3, 0, 1);
    const onBounce = vi.fn();
    p.step(0.01, 0, 0, 0.4, onBounce);
    expect(p.py[i]).toBeGreaterThanOrEqual(0);
    expect(p.vy[i]).toBeCloseTo(1.2, 5);
    expect(onBounce).toHaveBeenCalledTimes(1);
    expect(onBounce.mock.calls[0][1]).toBeCloseTo(3, 5);
  });

  it("expires particles at the end of their life", () => {
    const p = new ParticlePool(4);
    const i = p.spawn(0, 0, 0, 0, 0, 0, 0.2);
    p.step(0.1, 0, null, 0);
    expect(p.alive[i]).toBe(1);
    p.step(0.1, 0, null, 0);
    p.step(0.05, 0, null, 0);
    expect(p.alive[i]).toBe(0);
  });

  it("reuses the oldest slot when full", () => {
    const p = new ParticlePool(2);
    p.spawn(0, 0, 0, 0, 0, 0, 1);
    p.spawn(0, 0, 0, 0, 0, 0, 1);
    expect(p.spawn(0, 0, 0, 0, 0, 0, 1)).toBe(0);
  });

  it("clamps huge time steps", () => {
    const a = new ParticlePool(1);
    const b = new ParticlePool(1);
    a.spawn(0, 5, 0, 1, 0, 0, 10);
    b.spawn(0, 5, 0, 1, 0, 0, 10);
    a.step(5, -9.8, null, 0);
    b.step(0.1, -9.8, null, 0);
    expect(a.px[0]).toBeCloseTo(b.px[0], 6);
    expect(a.py[0]).toBeCloseTo(b.py[0], 6);
  });
});

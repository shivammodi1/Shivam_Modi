import { describe, expect, it } from "vitest";
import { createSpring, damp, stepSpring } from "./spring";

describe("damp", () => {
  it("converges", () => {
    expect(damp(0, 1, 10, 1)).toBeGreaterThan(0.9999);
  });

  it("is frame-rate independent", () => {
    let a = 0;
    for (let i = 0; i < 10; i++) a = damp(a, 1, 7, 0.01);
    const b = damp(0, 1, 7, 0.1);
    expect(Math.abs(a - b)).toBeLessThan(1e-9);
  });
});

describe("stepSpring", () => {
  it("settles on the target", () => {
    const s = createSpring(0);
    for (let i = 0; i < 120; i++) stepSpring(s, 1, 170, 26, 1 / 120);
    expect(Math.abs(s.value - 1)).toBeLessThan(0.01);
    expect(Math.abs(s.velocity)).toBeLessThan(0.05);
  });

  it("stays stable at a huge dt", () => {
    const s = createSpring(0);
    const v = stepSpring(s, 1, 400, 20, 5);
    expect(Number.isFinite(v)).toBe(true);
    expect(Math.abs(v)).toBeLessThan(2);
  });

  it("overshoots when underdamped", () => {
    const s = createSpring(0);
    let max = 0;
    for (let i = 0; i < 120; i++) max = Math.max(max, stepSpring(s, 1, 300, 8, 1 / 120));
    expect(max).toBeGreaterThan(1.05);
  });
});

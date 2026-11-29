import { describe, expect, it } from "vitest";
import { CameraFeel, type CameraFeelInput, type CameraOffsets } from "./camera";

const STEP = 1 / 120;
const base: Omit<CameraFeelInput, "dt"> = { side: 0, speed01: 0, grounded: true, reduced: false };

function run(c: CameraFeel, seconds: number, input: Partial<CameraFeelInput> = {}) {
  const out: CameraOffsets[] = [];
  for (let t = STEP; t <= seconds + 1e-9; t += STEP) out.push({ ...c.update({ ...base, ...input, dt: STEP }) });
  return out;
}

describe("CameraFeel", () => {
  it("rolls slightly into a strafe", () => {
    const f = run(new CameraFeel(), 0.5, { side: 1 });
    const roll = f[f.length - 1].roll;
    expect(roll).toBeGreaterThanOrEqual(-0.0262);
    expect(roll).toBeLessThan(-0.01);
  });

  it("dips on landing and recovers", () => {
    const c = new CameraFeel();
    c.land(8);
    const f = run(c, 0.6);
    const min = Math.min(...f.map((x) => x.dy));
    expect(min).toBeGreaterThanOrEqual(-0.08);
    expect(min).toBeLessThanOrEqual(-0.04);
    expect(Math.abs(f[f.length - 1].dy)).toBeLessThan(0.002);
  });

  it("keeps the fire kick tiny", () => {
    const c = new CameraFeel();
    for (let i = 0; i < 10; i++) c.fireKick();
    const f = run(c, 0.05);
    expect(Math.max(...f.map((x) => x.fovKick))).toBeLessThanOrEqual(1.2);
  });

  it("settles the intro", () => {
    const c = new CameraFeel();
    c.intro();
    const f = run(c, 1.3);
    expect(f[0].dy).toBeCloseTo(0.35, 1);
    expect(f[0].pitch).toBeCloseTo(-0.12, 1);
    expect(Math.abs(f[f.length - 1].dy)).toBeLessThan(0.003);
    expect(Math.abs(f[f.length - 1].pitch)).toBeLessThan(0.003);
  });

  it("does nothing under reduced motion", () => {
    const c = new CameraFeel();
    c.intro();
    c.land(8);
    c.fireKick();
    for (const o of run(c, 0.3, { side: 1, speed01: 1, reduced: true })) {
      expect(o).toEqual({ dy: 0, roll: 0, pitch: 0, fovKick: 0 });
    }
  });

  it("stays finite on a huge time step", () => {
    const c = new CameraFeel();
    c.land(50);
    c.fireKick();
    const o = c.update({ ...base, dt: 5, side: 1, speed01: 1 });
    for (const v of Object.values(o)) expect(Number.isFinite(v)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { walkPose } from "./walk";

describe("walkPose", () => {
  it("is still when idle", () => {
    expect(walkPose(1.3, 0)).toEqual({ legL: 0, legR: 0, armL: 0, armR: 0, bobY: 0 });
  });

  it("swings the legs in opposition", () => {
    const p = walkPose(0.7, 1);
    expect(p.legL).toBeCloseTo(-p.legR, 9);
    expect(p.legL).not.toBe(0);
  });

  it("swings each arm against its leg", () => {
    const p = walkPose(0.7, 1);
    expect(Math.sign(p.armL)).toBe(-Math.sign(p.legL));
  });

  it("caps the swing", () => {
    for (let ph = 0; ph < 7; ph += 0.1) {
      const p = walkPose(ph, 1);
      expect(Math.abs(p.legL)).toBeLessThanOrEqual(0.6);
      expect(Math.abs(p.armL)).toBeLessThanOrEqual(0.45);
    }
  });
});

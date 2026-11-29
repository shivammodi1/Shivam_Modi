import { beforeEach, describe, expect, it } from "vitest";
import { getQuality, reportFrame, resetQuality, setQualitySetting, TierController, type Tier } from "./quality";

/** Feeds `seconds` of frames of `ms` each, starting at `t0`; returns the end time and every tier change. */
function run(c: TierController, ms: number, seconds: number, t0 = 0) {
  const changes: { t: number; tier: Tier }[] = [];
  let t = t0;
  while (t < t0 + seconds) {
    t += ms / 1000;
    const next = c.sample(ms, t);
    if (next) changes.push({ t, tier: next });
  }
  return { t, changes };
}

describe("TierController", () => {
  it("starts at medium", () => {
    expect(new TierController().tier).toBe("medium");
  });

  it("steps down after a slow window", () => {
    const { changes } = run(new TierController(), 25, 2.1);
    expect(changes.map((c) => c.tier)).toEqual(["low"]);
  });

  it("steps up after sustained headroom", () => {
    const { changes } = run(new TierController(), 14, 5.1);
    expect(changes.map((c) => c.tier)).toEqual(["high"]);
  });

  it("never returns to a tier it fell from", () => {
    const c = new TierController("high");
    const slow = run(c, 25, 2.1);
    expect(slow.changes.map((x) => x.tier)).toEqual(["medium"]);
    const fast = run(c, 14, 10, slow.t);
    expect(fast.changes).toEqual([]);
    expect(c.tier).toBe("medium");
  });

  it("waits out a cooldown between changes", () => {
    const c = new TierController("high");
    const { changes } = run(c, 25, 8);
    expect(changes.map((x) => x.tier)).toEqual(["medium", "low"]);
    expect(changes[1].t - changes[0].t).toBeGreaterThanOrEqual(3);
  });

  it("steps down on a machine where every frame is long", () => {
    const { changes } = run(new TierController(), 300, 6);
    expect(changes.map((x) => x.tier)).toEqual(["low"]);
  });

  it("steps down when frames hover around a quarter second", () => {
    const c = new TierController();
    let t = 0;
    const changes: Tier[] = [];
    for (let i = 0; i < 30; i++) {
      const ms = i % 2 ? 300 : 200;
      t += ms / 1000;
      const next = c.sample(ms, t);
      if (next) changes.push(next);
    }
    expect(changes).toEqual(["low"]);
  });

  it("ignores long frames from a hidden tab or GC pause", () => {
    const c = new TierController();
    let t = 0;
    for (let i = 0; i < 30; i++) {
      t += 5;
      expect(c.sample(5000, t)).toBeNull();
      t += 0.016;
      expect(c.sample(16, t)).toBeNull();
    }
    expect(c.tier).toBe("medium");
  });
});

describe("quality store", () => {
  beforeEach(() => {
    setQualitySetting("auto");
    resetQuality();
  });

  it("pins the tier when set manually", () => {
    setQualitySetting("low");
    for (let t = 0; t < 8; t += 0.014) reportFrame(14, t);
    expect(getQuality()).toEqual({ setting: "low", tier: "low" });
  });

  it("restarts auto at medium on reset but keeps the setting", () => {
    for (let t = 0; t < 6; t += 0.014) reportFrame(14, t);
    expect(getQuality().tier).toBe("high");
    resetQuality();
    expect(getQuality()).toEqual({ setting: "auto", tier: "medium" });

    setQualitySetting("high");
    resetQuality();
    expect(getQuality()).toEqual({ setting: "high", tier: "high" });
  });
});

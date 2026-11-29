import { describe, expect, it } from "vitest";
import { BOT_TIMINGS, createBotBrain } from "./botBrain";

const kill = () => {
  const b = createBotBrain();
  b.damage(160, true, 0, -1);
  return b;
};

describe("botBrain", () => {
  it("dies to three body shots", () => {
    const b = createBotBrain();
    expect(b.damage(40, false, 0, -1)).toEqual({ killed: false });
    expect(b.damage(40, false, 0, -1)).toEqual({ killed: false });
    expect(b.damage(40, false, 0, -1)).toEqual({ killed: true });
    expect(b.phase).toBe("dying");
  });

  it("dies to one headshot", () => {
    expect(kill().phase).toBe("dying");
  });

  it("ignores damage unless alive", () => {
    const b = kill();
    expect(b.damage(40, false, 0, -1)).toBeNull();
  });

  it("dissolves, waits, then materialises back", () => {
    const b = kill();
    b.update(0.3);
    expect(b.dissolve).toBeCloseTo(0.5, 2);
    b.update(0.3);
    expect(b.phase).toBe("dead");
    expect(b.dissolve).toBe(1);
    b.update(BOT_TIMINGS.respawnAfter - BOT_TIMINGS.dying);
    expect(b.phase).toBe("spawning");
    b.update(BOT_TIMINGS.spawning);
    expect(b.phase).toBe("alive");
    expect(b.hp).toBe(100);
    expect(b.dissolve).toBe(0);
  });

  it("flinches away from the shooter and recovers", () => {
    const b = createBotBrain();
    b.damage(40, false, 0, -1);
    expect(b.flinchZ).toBeLessThan(0);
    b.update(0.5);
    expect(Math.abs(b.flinchZ)).toBeLessThan(0.01);
  });

  it("snaps the head back on a headshot", () => {
    const b = createBotBrain();
    b.damage(10, true, 0, -1);
    expect(b.headSnap).toBeGreaterThan(0.2);
  });

  it("survives a huge time step", () => {
    const b = kill();
    b.update(10);
    expect(["alive", "dying", "dead", "spawning"]).toContain(b.phase);
    for (const v of [b.dissolve, b.flinchX, b.flinchZ, b.headSnap, b.t]) expect(Number.isFinite(v)).toBe(true);
  });
});

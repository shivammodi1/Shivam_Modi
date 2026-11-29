import { afterEach, describe, expect, it } from "vitest";
import { BOT_RADIUS, collide, CRATES, HOLOGRAM, ROOM } from "./layout";
import { runtime, type BotHandle } from "./store";

const R = 0.42;

function fakeBot(x: number, z: number, alive: boolean): BotHandle {
  return { name: "BOT_T", alive, x, z, damage: () => undefined };
}

afterEach(() => runtime.bots.clear());

describe("collide", () => {
  it("clamps to the room walls", () => {
    expect(collide(100, 0, R).x).toBe(ROOM.halfX - R);
    expect(collide(0, -100, R).z).toBe(-ROOM.halfZ + R);
  });

  it("pushes out of a crate", () => {
    const c = CRATES[3];
    const p = collide(c.x, c.z, R);
    const half = c.s / 2;
    const dx = Math.max(Math.abs(p.x - c.x) - half, 0);
    const dz = Math.max(Math.abs(p.z - c.z) - half, 0);
    expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(R - 1e-9);
  });

  it("pushes out of the hologram circle", () => {
    const p = collide(HOLOGRAM.x + 0.1, HOLOGRAM.z, R);
    expect(Math.hypot(p.x - HOLOGRAM.x, p.z - HOLOGRAM.z)).toBeCloseTo(HOLOGRAM.r + R, 6);
  });

  it("pushes out of live bots only", () => {
    runtime.bots.set(1, fakeBot(5, 5, true));
    const blocked = collide(5.1, 5, R);
    expect(Math.hypot(blocked.x - 5, blocked.z - 5)).toBeCloseTo(BOT_RADIUS + R, 6);

    runtime.bots.set(1, fakeBot(5, 5, false));
    const free = collide(5.1, 5, R);
    expect(free).toEqual({ x: 5.1, z: 5 });
  });
});

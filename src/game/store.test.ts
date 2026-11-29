import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { game, pushKill, runtime } from "./store";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("kill feed", () => {
  it("drops pending feed timers on reset", () => {
    pushKill("BOT_01", false);
    game.reset();
    const set = vi.spyOn(game, "set");
    vi.advanceTimersByTime(6000);
    expect(set).not.toHaveBeenCalled();
    expect(game.get().feed).toEqual([]);
    expect(game.get().kills).toBe(0);
  });
});

describe("lobby re-entry", () => {
  it("starts with a fresh weapon and head motion", () => {
    runtime.weapon.setAds(true);
    runtime.weapon.startReload();
    runtime.cameraFeel.land(8);
    runtime.look.dx = 50;
    game.reset();
    expect(runtime.weapon.state).toBe("idle");
    expect(runtime.weapon.aiming).toBe(false);
    expect(runtime.look.dx).toBe(0);
    const o = runtime.cameraFeel.update({ dt: 1 / 60, side: 0, speed01: 0, grounded: true, reduced: false });
    expect(o.dy).toBe(0);
  });
});

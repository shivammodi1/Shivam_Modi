import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { game, pushKill } from "./store";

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

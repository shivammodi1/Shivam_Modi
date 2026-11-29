import { describe, expect, it } from "vitest";
import { REST, RELOAD_S, WeaponAnimator, type WeaponInput, type WeaponPose } from "./weapon";

const STEP = 1 / 120;
const still: Omit<WeaponInput, "dt"> = { speed01: 0, grounded: true, lookDX: 0, lookDY: 0, reduced: false };

/** Advances `seconds` in 1/120 s steps; returns every pose with its time. */
function run(w: WeaponAnimator, seconds: number, input: Partial<WeaponInput> = {}) {
  const out: { t: number; pose: WeaponPose }[] = [];
  for (let t = STEP; t <= seconds + 1e-9; t += STEP) out.push({ t, pose: { ...w.update({ ...still, ...input, dt: STEP }) } });
  return out;
}

const at = (frames: { t: number; pose: WeaponPose }[], t: number) => frames.reduce((best, f) => (Math.abs(f.t - t) < Math.abs(best.t - t) ? f : best)).pose;

describe("WeaponAnimator reload", () => {
  it("detaches the mag at 0.15 s and seats the new one at 0.85 s", () => {
    const w = new WeaponAnimator();
    w.startReload();
    const f = run(w, RELOAD_S);
    expect(at(f, 0.1).magAttached).toBe(true);
    expect(at(f, 0.2).magAttached).toBe(false);
    expect(at(f, 0.3).magDrop).toBeGreaterThan(at(f, 0.2).magDrop);
    expect(at(f, 0.6).magFade).toBe(0);
    expect(at(f, 0.9).magAttached).toBe(true);
  });

  it("racks the bolt around 1.45 s", () => {
    const w = new WeaponAnimator();
    w.startReload();
    const f = run(w, RELOAD_S);
    const peak = Math.max(...f.filter((x) => x.t >= 1.35 && x.t <= 1.6).map((x) => x.pose.bolt));
    expect(peak).toBeGreaterThanOrEqual(0.9);
    expect(at(f, 1.0).bolt).toBe(0);
    expect(at(f, 1.9).bolt).toBe(0);
  });

  it("returns to idle when the reload time is up", () => {
    const w = new WeaponAnimator();
    w.startReload();
    run(w, 1.95);
    expect(w.state).toBe("idle");
  });
});

describe("WeaponAnimator recoil and aim", () => {
  it("settles back to rest after a spray", () => {
    const w = new WeaponAnimator();
    for (let i = 0; i < 10; i++) {
      w.fire();
      run(w, 0.1);
    }
    const f = run(w, 0.5);
    const last = f[f.length - 1].pose;
    expect(Math.abs(last.pz - REST.pz)).toBeLessThan(0.002);
    expect(Math.abs(last.rx)).toBeLessThan(0.002);
  });

  it("centres the gun when aiming down sights", () => {
    const w = new WeaponAnimator();
    w.setAds(true);
    const f = run(w, 0.4);
    const last = f[f.length - 1].pose;
    expect(last.adsT).toBeGreaterThan(0.95);
    expect(Math.abs(last.px)).toBeLessThan(0.01);
  });

  it("sways much less while aiming", () => {
    const peak = (ads: boolean) => {
      const w = new WeaponAnimator();
      w.setAds(ads);
      return Math.max(...run(w, 0.1, { lookDX: 40 }).map((x) => Math.abs(x.pose.ry)));
    };
    expect(peak(true)).toBeLessThanOrEqual(peak(false) * 0.4);
  });
});

describe("WeaponAnimator draw and inspect", () => {
  it("draws from low and settles", () => {
    const w = new WeaponAnimator();
    w.draw();
    const f = run(w, 0.5);
    expect(f[0].pose.py).toBeLessThan(REST.py - 0.1);
    expect(Math.abs(f[f.length - 1].pose.py - REST.py)).toBeLessThan(0.003);
  });

  it("refuses to inspect while reloading", () => {
    const w = new WeaponAnimator();
    w.startReload();
    expect(w.startInspect()).toBe(false);
    expect(w.state).toBe("reload");
  });

  it("cancels an inspect when firing", () => {
    const w = new WeaponAnimator();
    expect(w.startInspect()).toBe(true);
    run(w, 0.3);
    w.fire();
    expect(w.state).toBe("idle");
  });

  it("release drops aim and inspect but keeps a reload going", () => {
    const w = new WeaponAnimator();
    w.setAds(true);
    w.startInspect();
    w.release();
    expect(w.state).toBe("idle");
    const f = run(w, 0.4);
    expect(f[f.length - 1].pose.adsT).toBeLessThan(0.05);

    w.startReload();
    run(w, 0.2);
    w.release();
    expect(w.state).toBe("reload");
  });
});

describe("WeaponAnimator robustness", () => {
  it("has no walk bob under reduced motion", () => {
    const moving = new WeaponAnimator();
    const standing = new WeaponAnimator();
    const a = run(moving, 0.5, { speed01: 1, reduced: true });
    const b = run(standing, 0.5, { speed01: 0, reduced: true });
    expect(a[a.length - 1].pose.py).toBeCloseTo(b[b.length - 1].pose.py, 6);
  });

  it("stays finite on a huge time step", () => {
    const w = new WeaponAnimator();
    w.fire();
    w.startReload();
    const p = w.update({ ...still, dt: 5, lookDX: 300 });
    for (const v of [p.px, p.py, p.pz, p.rx, p.ry, p.rz, p.magDrop, p.bolt, p.adsT]) expect(Number.isFinite(v)).toBe(true);
  });
});

import { useSyncExternalStore } from "react";

export type Tier = "low" | "medium" | "high";
export type QualitySetting = "auto" | Tier;

export interface TierSettings {
  /** Upper bound for the canvas pixel ratio. */
  dprCap: number;
  bloom: boolean;
  /** Bloom render-target scale (fraction of the canvas). */
  bloomScale: number;
  grain: boolean;
  dust: boolean;
  lightCones: boolean;
  /** Sparks per bullet impact. */
  sparks: number;
  envIntensity: number;
}

/** SMAA and vignette run on every tier; everything else scales. */
export const TIER_SETTINGS: Record<Tier, TierSettings> = {
  low: { dprCap: 1, bloom: false, bloomScale: 0, grain: false, dust: false, lightCones: false, sparks: 8, envIntensity: 0.6 },
  medium: { dprCap: 1.25, bloom: true, bloomScale: 0.5, grain: true, dust: true, lightCones: false, sparks: 16, envIntensity: 0.8 },
  high: { dprCap: 1.75, bloom: true, bloomScale: 1, grain: true, dust: true, lightCones: true, sparks: 24, envIntensity: 1 },
};

const ORDER: Tier[] = ["low", "medium", "high"];
/** Longer than this is a pause (hidden tab, debugger), not a frame. Slower frames still count. */
const SPIKE_MS = 1000;
/** This many long frames in a row means the machine is slow, not paused. */
const SPIKE_RUN = 4;
const WINDOW_S = 2;
const SLOW_MS = 20; // under 50 fps
const FAST_MS = 17.2; // over 58 fps
const FAST_HOLD_S = 5;
const COOLDOWN_S = 3;
const CAPACITY = 1024;

/**
 * Picks a tier from frame times. Steps down when the last 2 s average under 50 fps, steps up after 5 s of
 * headroom, never climbs back to a tier it fell from, and treats long frames (hidden tab, GC) as a restart.
 */
export class TierController {
  tier: Tier;
  ceiling: Tier = "high";
  private times = new Float64Array(CAPACITY);
  private ms = new Float32Array(CAPACITY);
  private head = 0;
  private count = 0;
  private sum = 0;
  private windowStart = -1;
  private fastSince = -1;
  private changedAt = -Infinity;
  private longRun = 0;

  constructor(start: Tier = "medium") {
    this.tier = start;
  }

  sample(frameMs: number, nowS: number): Tier | null {
    if (frameMs > SPIKE_MS) {
      // An isolated long frame (hidden tab, GC) restarts measurement; a run of them is a slow machine.
      if (++this.longRun < SPIKE_RUN) {
        this.restart(nowS);
        return null;
      }
      frameMs = SPIKE_MS;
    } else {
      this.longRun = 0;
    }
    if (this.windowStart < 0) this.windowStart = nowS;
    this.push(frameMs, nowS);
    if (nowS - this.changedAt < COOLDOWN_S) return null;

    const avg = this.sum / this.count;
    const idx = ORDER.indexOf(this.tier);

    if (avg > SLOW_MS) {
      this.fastSince = -1;
      if (nowS - this.windowStart >= WINDOW_S && idx > 0) {
        this.tier = ORDER[idx - 1];
        this.ceiling = this.tier;
        return this.changed(nowS);
      }
      return null;
    }

    if (avg < FAST_MS) {
      if (this.fastSince < 0) this.fastSince = nowS;
      if (nowS - this.fastSince >= FAST_HOLD_S && idx < ORDER.indexOf(this.ceiling)) {
        this.tier = ORDER[idx + 1];
        return this.changed(nowS);
      }
    } else {
      this.fastSince = -1;
    }
    return null;
  }

  private changed(nowS: number) {
    this.changedAt = nowS;
    this.restart(nowS);
    return this.tier;
  }

  private restart(nowS: number) {
    this.head = 0;
    this.count = 0;
    this.sum = 0;
    this.windowStart = nowS;
    this.fastSince = -1;
  }

  /** Ring buffer of the last WINDOW_S seconds of frames. */
  private push(frameMs: number, nowS: number) {
    const i = (this.head + this.count) % CAPACITY;
    if (this.count === CAPACITY) {
      this.sum -= this.ms[this.head];
      this.head = (this.head + 1) % CAPACITY;
      this.count--;
    }
    this.times[i] = nowS;
    this.ms[i] = frameMs;
    this.sum += frameMs;
    this.count++;
    while (this.count > 1 && nowS - this.times[this.head] > WINDOW_S) {
      this.sum -= this.ms[this.head];
      this.head = (this.head + 1) % CAPACITY;
      this.count--;
    }
  }
}

// --- store

const STORAGE_KEY = "sm-quality";
const SETTINGS: QualitySetting[] = ["auto", "high", "medium", "low"];
export const QUALITY_SETTINGS = SETTINGS;

let setting: QualitySetting = readSetting();
let controller = new TierController();
let snapshot = makeSnapshot();
const listeners = new Set<() => void>();

function readSetting(): QualitySetting {
  try {
    const v = localStorage.getItem(STORAGE_KEY) as QualitySetting | null;
    return v && SETTINGS.includes(v) ? v : "auto";
  } catch {
    return "auto";
  }
}

function makeSnapshot() {
  return { setting, tier: setting === "auto" ? controller.tier : setting };
}

function emit() {
  snapshot = makeSnapshot();
  listeners.forEach((l) => l());
}

export function getQuality() {
  return snapshot;
}

export function useQuality() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

export function setQualitySetting(next: QualitySetting) {
  if (next === setting) return;
  setting = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
  // Switching back to Auto starts from the tier that was showing, with a fresh ceiling.
  if (next === "auto") controller = new TierController(snapshot.tier);
  emit();
}

/** Feed every rendered frame; only Auto listens. */
export function reportFrame(frameMs: number, nowS: number) {
  if (setting !== "auto") return;
  if (controller.sample(frameMs, nowS)) emit();
}

export function targetDpr(tier: Tier) {
  return Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, TIER_SETTINGS[tier].dprCap);
}

/** Called when the lobby unmounts: the next visit starts Auto at medium again. */
export function resetQuality() {
  controller = new TierController();
  emit();
}

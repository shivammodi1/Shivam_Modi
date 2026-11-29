import { createSpring, stepSpring } from "./anim/spring";

export type BotPhase = "alive" | "dying" | "dead" | "spawning";

/** Seconds. `respawnAfter` counts from the kill. */
export const BOT_TIMINGS = { dying: 0.6, respawnAfter: 2.2, spawning: 0.5 };

const MAX_HP = 100;
const FLINCH = 0.3; // radians of lean per hit
const HEAD_SNAP = 0.5;
const STEP = 0.05;
const MAX_UPDATE = 3; // longer gaps (hidden tab) are clamped; enough to finish any phase
const EPS = 1e-9;

export interface BotBrain {
  hp: number;
  phase: BotPhase;
  /** Seconds spent in the current phase. */
  t: number;
  /** Lean of the body, in radians, along world x and z. */
  flinchX: number;
  flinchZ: number;
  /** Head tilt back after a headshot, radians. */
  headSnap: number;
  /** 0 = solid, 1 = fully dissolved. */
  readonly dissolve: number;
  damage(amount: number, head: boolean, dirX: number, dirZ: number): { killed: boolean } | null;
  update(dt: number): void;
}

/** Range bot state: health, hit reactions and the death → respawn timeline. Pure, so it can be tested. */
export function createBotBrain(): BotBrain {
  const fx = createSpring();
  const fz = createSpring();
  const head = createSpring();

  const step = (b: BotBrain, h: number) => {
    b.flinchX = stepSpring(fx, 0, 160, 25, h);
    b.flinchZ = stepSpring(fz, 0, 160, 25, h);
    b.headSnap = stepSpring(head, 0, 120, 16, h);
    b.t += h;
    if (b.phase === "dying" && b.t >= BOT_TIMINGS.dying - EPS) next(b, "dead", BOT_TIMINGS.dying);
    else if (b.phase === "dead" && b.t >= BOT_TIMINGS.respawnAfter - BOT_TIMINGS.dying - EPS) next(b, "spawning", BOT_TIMINGS.respawnAfter - BOT_TIMINGS.dying);
    else if (b.phase === "spawning" && b.t >= BOT_TIMINGS.spawning - EPS) {
      next(b, "alive", BOT_TIMINGS.spawning);
      b.hp = MAX_HP;
    }
  };

  const next = (b: BotBrain, phase: BotPhase, spent: number) => {
    b.phase = phase;
    b.t = Math.max(0, b.t - spent);
  };

  const brain: BotBrain = {
    hp: MAX_HP,
    phase: "alive",
    t: 0,
    flinchX: 0,
    flinchZ: 0,
    headSnap: 0,
    get dissolve() {
      if (this.phase === "alive") return 0;
      if (this.phase === "dying") return Math.min(1, this.t / BOT_TIMINGS.dying);
      if (this.phase === "dead") return 1;
      return Math.max(0, 1 - this.t / BOT_TIMINGS.spawning);
    },
    damage(amount, isHead, dirX, dirZ) {
      if (this.phase !== "alive") return null;
      this.hp -= amount;
      // Lean away from the shooter: the shot's direction is where the body goes.
      fx.value = clamp(fx.value + dirX * FLINCH, -0.45, 0.45);
      fz.value = clamp(fz.value + dirZ * FLINCH, -0.45, 0.45);
      this.flinchX = fx.value;
      this.flinchZ = fz.value;
      if (isHead) {
        head.value = HEAD_SNAP;
        this.headSnap = HEAD_SNAP;
      }
      const killed = this.hp <= 0;
      if (killed) {
        this.phase = "dying";
        this.t = 0;
      }
      return { killed };
    },
    update(dt) {
      let left = Math.min(Math.max(dt, 0), MAX_UPDATE);
      while (left > EPS) {
        const h = Math.min(left, STEP);
        step(this, h);
        left -= h;
      }
    },
  };
  return brain;
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

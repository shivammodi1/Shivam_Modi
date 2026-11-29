import { createSpring, MAX_DT, stepSpring } from "./spring";

const MAX_ROLL = 0.022; // ~1.3°
const DIP_PER_SPEED = 0.245; // critically damped: peak ≈ speed × 0.0075 m
const MAX_LAND_SPEED = 10;
const FOV_KICK = 0.35; // degrees per shot
const MAX_FOV_KICK = 1.2;
const BOB = 0.016;
const INTRO_S = 1.2;
const INTRO_RISE = 0.35;
const INTRO_PITCH = -0.12;

export interface CameraFeelInput {
  dt: number;
  /** Strafe input, -1 (left) to 1 (right). */
  side: number;
  speed01: number;
  grounded: boolean;
  reduced: boolean;
}

export interface CameraOffsets {
  /** Metres added to eye height. */
  dy: number;
  /** Radians around the view axis. */
  roll: number;
  /** Radians added to pitch. */
  pitch: number;
  /** Degrees added to the field of view. */
  fovKick: number;
}

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/** Head motion: landing dip, strafe roll, a tiny FOV kick per shot, stride bob and the lobby intro settle. */
export class CameraFeel {
  private roll = createSpring();
  private dip = createSpring();
  private kick = createSpring();
  private bobPhase = 0;
  private introT = -1;
  private out: CameraOffsets = { dy: 0, roll: 0, pitch: 0, fovKick: 0 };

  land(impactSpeed: number) {
    this.dip.velocity -= Math.min(Math.max(impactSpeed, 0), MAX_LAND_SPEED) * DIP_PER_SPEED;
  }

  fireKick() {
    this.kick.value = Math.min(this.kick.value + FOV_KICK, MAX_FOV_KICK);
  }

  /** Starts the entry settle: from a little above and looking slightly down, easing into place. */
  intro() {
    this.introT = 0;
  }

  update(i: CameraFeelInput): CameraOffsets {
    const dt = Math.min(Math.max(i.dt, 0), MAX_DT);
    const o = this.out;
    const roll = stepSpring(this.roll, -i.side * MAX_ROLL, 60, 14, i.dt);
    const dip = stepSpring(this.dip, 0, 144, 24, i.dt);
    const kick = stepSpring(this.kick, 0, 200, 28, i.dt);
    this.bobPhase += (i.grounded ? i.speed01 : 0) * dt * 9;

    let introRise = 0;
    let introPitch = 0;
    if (this.introT >= 0) {
      this.introT += dt;
      const k = 1 - easeOut(this.introT / INTRO_S);
      introRise = INTRO_RISE * k;
      introPitch = INTRO_PITCH * k;
      if (this.introT >= INTRO_S) this.introT = -1;
    }

    if (i.reduced) {
      this.introT = -1;
      o.dy = 0;
      o.roll = 0;
      o.pitch = 0;
      o.fovKick = 0;
      return o;
    }
    const bob = i.grounded ? -Math.abs(Math.sin(this.bobPhase)) * BOB * i.speed01 : 0;
    o.dy = dip + bob + introRise;
    o.roll = roll;
    o.pitch = introPitch;
    o.fovKick = kick;
    return o;
  }
}

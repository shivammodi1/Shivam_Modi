import { createSpring, damp, MAX_DT, stepSpring } from "./spring";

/** Reload length; the stages below line up with the cues in `sound.reload()` (0, 0.85, 1.45, 1.56 s). */
export const RELOAD_S = 1.9;
const MAG_OUT = 0.15;
const MAG_IN_START = 0.55;
const MAG_SEATED = 0.85;
const DROP_FADE = [0.35, 0.6] as const;
const BOLT = [1.35, 1.45, 1.6] as const;
const DRAW_S = 0.45;
const INSPECT_S = 2.2;

/** Hip and aim-down-sights positions of the gun holder, in camera space. */
export const REST = { px: 0.19, py: -0.18, pz: -0.52 };
// py puts the rear sight (gun-local y 0.108, scaled 0.5) just under screen centre, where bullets go.
export const ADS_POSE = { px: 0, py: -0.062, pz: -0.38 };

export interface WeaponInput {
  dt: number;
  /** Horizontal speed as a fraction of run speed. */
  speed01: number;
  grounded: boolean;
  /** Mouse movement this frame, in pixels. */
  lookDX: number;
  lookDY: number;
  /** prefers-reduced-motion: no walk bob. */
  reduced: boolean;
}

export interface WeaponPose {
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
  /** False while the magazine is out of the gun. */
  magAttached: boolean;
  /** Insertion progress of the fresh magazine while detached: 0 hidden → 1 seated. */
  magIn: number;
  /** How far the dropped magazine has fallen (gun-local metres). */
  magDrop: number;
  /** Opacity of the dropped magazine. */
  magFade: number;
  /** Charging handle travel, 0..1. */
  bolt: number;
  /** Muzzle flash strength, 0..1. */
  flash: number;
  /** 0 = hip, 1 = aiming down sights. */
  adsT: number;
}

export type WeaponState = "idle" | "draw" | "reload" | "inspect";

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/**
 * First-person weapon motion: spring recoil and sway, walk bob, aim down sights, draw, staged reload and
 * inspect. Pure state in, pose out; the Viewmodel applies the pose to the meshes.
 */
export class WeaponAnimator {
  state: WeaponState = "idle";
  private t = 0;
  private ads = false;
  private adsT = 0;
  private flash = 0;
  private bobPhase = 0;
  private recoilZ = createSpring();
  private recoilX = createSpring();
  private swayX = createSpring();
  private swayY = createSpring();
  private pose: WeaponPose = {
    ...REST,
    rx: 0,
    ry: 0,
    rz: 0,
    magAttached: true,
    magIn: 1,
    magDrop: 0,
    magFade: 0,
    bolt: 0,
    flash: 0,
    adsT: 0,
  };

  get aiming() {
    return this.ads;
  }

  get aimT() {
    return this.adsT;
  }

  /** Current muzzle-flash strength (0..1), for lights outside the viewmodel. */
  get flashLevel() {
    return this.flash;
  }

  setAds(on: boolean) {
    this.ads = on;
    if (on && this.state === "inspect") this.state = "idle";
  }

  fire() {
    if (this.state === "inspect") this.state = "idle";
    const k = this.ads ? 0.4 : 1;
    this.recoilZ.value = Math.min(this.recoilZ.value + 0.028 * k, 0.09);
    this.recoilZ.velocity += 1.1 * k;
    this.recoilX.value = Math.min(this.recoilX.value + 0.045 * k, 0.16);
    this.recoilX.velocity += 1.8 * k;
    this.flash = 1;
  }

  startReload() {
    if (this.state === "reload") return;
    this.state = "reload";
    this.t = 0;
  }

  startInspect() {
    if (this.state === "reload" || this.state === "draw" || this.ads) return false;
    this.state = "inspect";
    this.t = 0;
    return true;
  }

  draw() {
    if (this.state === "reload") return;
    this.state = "draw";
    this.t = 0;
  }

  /** Pointer lock lost: stop aiming and inspecting. A reload in progress carries on. */
  release() {
    this.ads = false;
    if (this.state === "inspect") this.state = "idle";
  }

  update(input: WeaponInput): WeaponPose {
    const dt = Math.min(Math.max(input.dt, 0), MAX_DT);
    const p = this.pose;

    this.adsT = damp(this.adsT, this.ads ? 1 : 0, 14, dt);
    this.flash = Math.max(0, this.flash - dt * 28);

    // Recoil kicks back and up, then springs home.
    const rz = stepSpring(this.recoilZ, 0, 220, 24, input.dt);
    const rxKick = stepSpring(this.recoilX, 0, 220, 24, input.dt);

    // Sway lags behind the mouse; aiming steadies it.
    const swayK = this.ads ? 0.35 : 1;
    const sx = stepSpring(this.swayX, clamp(-input.lookDX * 0.00035 * swayK, -0.04, 0.04), 160, 20, input.dt);
    const sy = stepSpring(this.swayY, clamp(input.lookDY * 0.00025 * swayK, -0.03, 0.03), 160, 20, input.dt);

    // Walk bob, synced to stride.
    const moving = input.grounded ? input.speed01 : 0;
    this.bobPhase += moving * dt * 9;
    const bobK = input.reduced ? 0 : (this.ads ? 0.3 : 1) * 0.014 * moving;
    const bobX = Math.sin(this.bobPhase) * bobK;
    const bobY = Math.abs(Math.cos(this.bobPhase)) * bobK;

    // Timeline states.
    if (this.state !== "idle") this.t += dt;
    let dip = 0;
    let tiltX = 0;
    let tiltZ = 0;
    let yaw = 0;
    let lift = 0;
    let side = 0;
    p.magAttached = true;
    p.magIn = 1;
    p.magDrop = 0;
    p.magFade = 0;
    p.bolt = 0;

    if (this.state === "reload") {
      const t = this.t;
      const env = smooth(0, 0.3, t) * (1 - smooth(1.6, RELOAD_S, t));
      // Cant the rifle left so its underside (and the magazine swap) turns toward the player.
      dip = 0.04 * env;
      tiltX = 0.12 * env;
      tiltZ = -0.55 * env;
      side = -0.06 * env;
      if (t >= MAG_OUT && t < MAG_SEATED) {
        p.magAttached = false;
        const fall = t - MAG_OUT;
        p.magDrop = Math.min(0.5 * 9.8 * fall * fall, 1.2);
        p.magFade = 1 - smooth(DROP_FADE[0], DROP_FADE[1], t);
        p.magIn = t < MAG_IN_START ? 0 : easeOut((t - MAG_IN_START) / (MAG_SEATED - MAG_IN_START));
      }
      if (t >= BOLT[0] && t < BOLT[2]) p.bolt = t < BOLT[1] ? (t - BOLT[0]) / (BOLT[1] - BOLT[0]) : 1 - (t - BOLT[1]) / (BOLT[2] - BOLT[1]);
      if (t >= RELOAD_S) this.state = "idle";
    } else if (this.state === "inspect") {
      const t = this.t;
      // Roll to show the left side, flip to the right side, then back.
      const left = smooth(0, 0.4, t) * (1 - smooth(0.9, 1.3, t));
      const right = smooth(0.9, 1.3, t) * (1 - smooth(1.7, INSPECT_S, t));
      const out = smooth(0, 0.4, t) * (1 - smooth(1.7, INSPECT_S, t));
      tiltZ = 0.9 * left - 0.9 * right;
      yaw = 0.5 * left - 0.4 * right;
      tiltX = 0.12 * out;
      side = -0.07 * out;
      lift = 0.04 * out;
      if (t >= INSPECT_S) this.state = "idle";
    } else if (this.state === "draw") {
      const k = 1 - easeOut(this.t / DRAW_S);
      dip = 0.25 * k;
      tiltX = -0.6 * k;
      if (this.t >= DRAW_S) this.state = "idle";
    }

    const a = this.adsT;
    p.px = lerp(REST.px, ADS_POSE.px, a) + sx + bobX + side;
    p.py = lerp(REST.py, ADS_POSE.py, a) + sy - bobY - dip + lift;
    p.pz = lerp(REST.pz, ADS_POSE.pz, a) + rz;
    p.rx = rxKick + tiltX;
    p.ry = -sx * 0.6 + yaw;
    p.rz = tiltZ;
    p.flash = this.flash;
    p.adsT = a;
    return p;
  }
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

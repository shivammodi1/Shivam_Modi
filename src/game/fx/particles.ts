const MAX_DT = 0.1;
const FLOOR_FRICTION = 0.7;

/**
 * Fixed-size particle store in flat typed arrays: no allocation per spark or casing.
 * When full, a new spawn overwrites the oldest slot.
 */
export class ParticlePool {
  readonly capacity: number;
  readonly px: Float32Array;
  readonly py: Float32Array;
  readonly pz: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly vz: Float32Array;
  readonly age: Float32Array;
  readonly life: Float32Array;
  readonly size: Float32Array;
  readonly spin: Float32Array;
  readonly alive: Uint8Array;
  private next = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    const f = () => new Float32Array(capacity);
    this.px = f();
    this.py = f();
    this.pz = f();
    this.vx = f();
    this.vy = f();
    this.vz = f();
    this.age = f();
    this.life = f();
    this.size = f();
    this.spin = f();
    this.alive = new Uint8Array(capacity);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size = 1, spin = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.spin[i] = spin;
    this.alive[i] = 1;
    return i;
  }

  /** Semi-implicit Euler with an optional floor; `onBounce` gets the impact speed (for clink sounds). */
  step(dt: number, gravity: number, floorY: number | null, restitution: number, onBounce?: (i: number, speed: number) => void) {
    const h = Math.min(Math.max(dt, 0), MAX_DT);
    for (let i = 0; i < this.capacity; i++) {
      if (!this.alive[i]) continue;
      this.age[i] += h;
      if (this.age[i] >= this.life[i]) {
        this.alive[i] = 0;
        continue;
      }
      this.vy[i] += gravity * h;
      this.px[i] += this.vx[i] * h;
      this.py[i] += this.vy[i] * h;
      this.pz[i] += this.vz[i] * h;
      if (floorY !== null && this.py[i] < floorY && this.vy[i] < 0) {
        const speed = -this.vy[i];
        this.py[i] = floorY;
        this.vy[i] = speed * restitution;
        this.vx[i] *= FLOOR_FRICTION;
        this.vz[i] *= FLOOR_FRICTION;
        this.spin[i] *= FLOOR_FRICTION;
        onBounce?.(i, speed);
      }
    }
  }
}

const LEG = 0.55;
const ARM = 0.4;
const BOB = 0.04;

/** Procedural walk cycle for remote avatars: limb swing angles (radians) and body bob (metres). */
export function walkPose(phase: number, speed01: number) {
  const k = Math.min(Math.max(speed01, 0), 1);
  if (k === 0) return { legL: 0, legR: 0, armL: 0, armR: 0, bobY: 0 };
  const swing = Math.sin(phase);
  return {
    legL: swing * LEG * k,
    legR: -swing * LEG * k,
    armL: -swing * ARM * k,
    armR: swing * ARM * k,
    bobY: Math.abs(Math.cos(phase)) * BOB * k,
  };
}

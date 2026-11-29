import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { STATIONS, type StationId } from "./data";
import { collide, SPAWN } from "./layout";
import { game, MAG_SIZE, openPanel, RELOAD_S, RESERVE_START, runtime, toggleMute } from "./store";
import { damp } from "./anim/spring";
import { sound } from "./sound";
import { sendMove, sendShot } from "./net";
import { castFirst } from "./raycast";
import { getAgentTheme } from "./theme";
import { prefersReducedMotion } from "./device";

const EYE = 1.65;
const RUN_SPEED = 5.6;
const WALK_SPEED = 2.8;
const JUMP_SPEED = 6.2;
const GRAVITY = 18;
const RADIUS = 0.42;
const SENSITIVITY = 0.0021;
const FIRE_INTERVAL = 1 / 9.75; // ~585 rounds a minute
const BURST_GAP_S = 0.25;
const BODY_DAMAGE = 40;
const HEAD_DAMAGE = 160;
const INTERACT_RANGE = 6;
const STRIDE_M = 2.1;
const HIP_FOV = 78;
const ADS_FOV = 58;
const ADS_SPREAD = 0.4;

const raycaster = new THREE.Raycaster();
const tmpDir = new THREE.Vector3();
const tmpFrom = new THREE.Vector3();
const tmpTo = new THREE.Vector3();
const tmpNormal = new THREE.Vector3();
const camRight = new THREE.Vector3();
const camUp = new THREE.Vector3();
const camFwd = new THREE.Vector3();
const hitTint = new THREE.Color();

type Hit = THREE.Intersection<THREE.Object3D>;

function findUserData<T>(obj: THREE.Object3D | null, key: string): T | undefined {
  for (let o = obj; o; o = o.parent) if (o.userData[key] !== undefined) return o.userData[key] as T;
  return undefined;
}

function isLocked() {
  return !!runtime.canvas && document.pointerLockElement === runtime.canvas;
}

export function Player() {
  const camera = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  const keys = useRef(new Set<string>()).current;
  const s = useRef({
    x: SPAWN.x,
    z: SPAWN.z,
    y: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    yaw: 0,
    pitch: 0,
    recoil: 0,
    grounded: true,
    stride: 0,
    nextShotAt: 0,
    firing: false,
    spray: 0,
    reloadEnd: 0,
    frame: 0,
    baseFov: HIP_FOV,
    burstShots: 0,
  }).current;

  useLayoutEffect(() => {
    camera.rotation.order = "YXZ";
    camera.position.set(s.x, EYE, s.z);
  }, [camera, s]);

  const startReload = () => {
    const st = game.get();
    if (st.reloading || st.ammo === MAG_SIZE) return;
    game.set({ reloading: true });
    s.reloadEnd = performance.now() / 1000 + RELOAD_S;
    runtime.weapon.startReload();
    sound.reload();
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isLocked()) return;
      // Some browsers emit a huge spike on the first event after locking.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      // Zoomed in, the same mouse movement turns less, so aim feels the same.
      const sens = SENSITIVITY * (camera.fov / HIP_FOV);
      s.yaw -= e.movementX * sens;
      s.pitch = Math.max(-1.45, Math.min(1.45, s.pitch - e.movementY * sens));
      runtime.look.dx += e.movementX;
      runtime.look.dy += e.movementY;
    };
    const setAds = (on: boolean) => {
      if (runtime.weapon.aiming === on) return;
      runtime.weapon.setAds(on);
      game.set({ ads: on });
      sound.ads(on);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!isLocked() || game.get().chatOpen) return;
      if (e.button === 0) s.firing = true;
      if (e.button === 2) setAds(true);
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) s.firing = false;
      if (e.button === 2) setAds(false);
    };
    const onContextMenu = (e: MouseEvent) => {
      // Right mouse aims; never open the browser menu over the game.
      if (e.target === runtime.canvas || isLocked()) e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "KeyM") {
        toggleMute();
        return;
      }
      if (!isLocked() || game.get().chatOpen) return;
      if (e.code === "Space" || e.code === "Tab") e.preventDefault();
      if ((e.code === "Enter" || e.code === "KeyT") && !e.repeat) {
        e.preventDefault();
        keys.clear();
        s.firing = false;
        game.set({ chatOpen: true });
        return;
      }
      keys.add(e.code);
      if (e.repeat) return;
      if (e.code === "KeyR") startReload();
      if (e.code === "KeyV" && runtime.weapon.startInspect()) sound.inspect();
      if (e.code === "KeyE" || e.code === "KeyF") {
        const p = game.get().prompt;
        if (p) openPanel(p.station, p.item);
      }
      const digit = /^Digit([1-7])$/.exec(e.code);
      if (digit) openPanel(STATIONS[Number(digit[1]) - 1].id);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onLockChange = () => {
      const locked = isLocked();
      game.set(locked ? { locked } : { locked, chatOpen: false, ads: false });
      if (locked) {
        // Raise the gun each time play (re)starts: first click, back from a panel or the pause menu.
        runtime.weapon.draw();
      } else {
        keys.clear();
        s.firing = false;
        runtime.weapon.release();
      }
    };
    const onBlur = () => {
      keys.clear();
      s.firing = false;
      if (runtime.weapon.aiming) setAds(false);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("pointerlockchange", onLockChange);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("pointerlockchange", onLockChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, s]);

  const fire = (speed01: number) => {
    // Scheduled in real time so the fire rate holds on slow frames; a fresh burst starts from now.
    const now = performance.now() / 1000;
    const freshBurst = now - s.nextShotAt > BURST_GAP_S;
    s.burstShots = freshBurst ? 1 : s.burstShots + 1;
    s.nextShotAt = (freshBurst ? now : s.nextShotAt) + FIRE_INTERVAL;
    s.spray += 1;
    game.set((st) => ({ ammo: st.ammo - 1, shots: st.shots + 1 }));
    sound.shoot();
    runtime.weapon.fire();
    runtime.cameraFeel.fireKick();

    // First bullet is accurate; spray, running and jumping all bloom, like the real thing.
    let spread = s.spray <= 1 ? 0 : Math.min(0.0045 * s.spray, 0.04);
    spread += speed01 > 0.55 ? 0.03 * speed01 : 0;
    if (!s.grounded) spread += 0.06;
    if (runtime.weapon.aiming) spread *= ADS_SPREAD;

    s.recoil += s.spray <= 8 ? 0.011 : 0.004;
    if (s.spray > 8) s.yaw += (Math.random() - 0.5) * 0.012;

    camera.getWorldDirection(tmpDir);
    tmpDir.x += (Math.random() - 0.5) * spread;
    tmpDir.y += (Math.random() - 0.5) * spread;
    tmpDir.z += (Math.random() - 0.5) * spread;
    tmpDir.normalize();

    if (runtime.muzzle) runtime.muzzle.getWorldPosition(tmpFrom);
    else tmpFrom.copy(camera.position);

    raycaster.set(camera.position, tmpDir);
    raycaster.far = 200;
    const hit: Hit | undefined = castFirst(raycaster, runtime.targets, true);

    if (!hit) {
      tmpTo.copy(camera.position).addScaledVector(tmpDir, 80);
    } else {
      tmpTo.copy(hit.point);
      const botId = findUserData<number>(hit.object, "botId");
      const bot = botId !== undefined ? runtime.bots.get(botId) : undefined;
      if (bot) {
        if (bot.alive) {
          game.set((st) => ({ hits: st.hits + 1 }));
          const head = hit.object.userData.part === "head";
          const flat = Math.hypot(tmpDir.x, tmpDir.z) || 1;
          bot.damage(head ? HEAD_DAMAGE : BODY_DAMAGE, head, tmpDir.x / flat, tmpDir.z / flat);
          runtime.fx?.sparks(hit.point, tmpNormal.copy(tmpDir).negate(), hitTint.set(getAgentTheme().accent));
        }
      } else if (hit.face && !findUserData(hit.object, "noDecal")) {
        tmpNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        runtime.spawnImpact?.(hit.point, tmpNormal);
        runtime.fx?.sparks(hit.point, tmpNormal);
        sound.impact();
      }
    }
    runtime.spawnTracer?.(tmpFrom, tmpTo);
    sendShot(tmpTo);

    // Brass out of the ejection port (right of the gun), and smoke once a spray gets going.
    camRight.setFromMatrixColumn(camera.matrixWorld, 0);
    camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.getWorldDirection(camFwd);
    // The viewmodel's ejection port in camera space (holder offset + receiver, at the 0.5 viewmodel scale).
    tmpFrom.copy(camera.position).addScaledVector(camRight, 0.22).addScaledVector(camUp, -0.14).addScaledVector(camFwd, 0.52);
    runtime.fx?.casing(tmpFrom, camRight, camUp);
    if (s.burstShots >= 5 && s.burstShots % 3 === 0 && runtime.muzzle) runtime.fx?.smoke(runtime.muzzle.getWorldPosition(tmpTo));
  };

  // Debug-only: lets the ?debug harness fire without pointer lock.
  runtime.debugFire = () => fire(0);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now() / 1000;
    const st = game.get();
    const active = st.locked && !st.panel && !st.chatOpen;

    // --- movement
    const fwd = active ? (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0) : 0;
    const side = active ? (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) : 0;
    const walking = keys.has("ShiftLeft") || keys.has("ShiftRight");
    const speed = walking ? WALK_SPEED : RUN_SPEED;
    const sin = Math.sin(s.yaw);
    const cos = Math.cos(s.yaw);
    let wx = -sin * fwd + cos * side;
    let wz = -cos * fwd - sin * side;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) {
      wx = (wx / wl) * speed;
      wz = (wz / wl) * speed;
    }
    const accel = Math.min(1, dt * (s.grounded ? 14 : 2.5));
    s.vx += (wx - s.vx) * accel;
    s.vz += (wz - s.vz) * accel;

    const next = collide(s.x + s.vx * dt, s.z + s.vz * dt, RADIUS);
    s.x = next.x;
    s.z = next.z;

    if (active && s.grounded && keys.has("Space")) {
      s.vy = JUMP_SPEED;
      s.grounded = false;
      sound.jump();
    }
    s.vy -= GRAVITY * dt;
    s.y += s.vy * dt;
    if (s.y <= 0) {
      if (!s.grounded) {
        if (s.vy < -4) sound.land();
        runtime.cameraFeel.land(-s.vy);
      }
      s.y = 0;
      s.vy = 0;
      s.grounded = true;
    }

    const horiz = Math.hypot(s.vx, s.vz);
    const speed01 = horiz / RUN_SPEED;
    if (s.grounded && !walking && horiz > 2) {
      s.stride += horiz * dt;
      if (s.stride > STRIDE_M) {
        s.stride = 0;
        sound.step();
      }
    }
    runtime.move.speed01 = speed01;
    runtime.move.grounded = s.grounded;

    // --- reload
    if (st.reloading) {
      if (now >= s.reloadEnd) {
        const take = Math.min(MAG_SIZE - st.ammo, st.reserve);
        // The range never runs dry: an empty reserve refills.
        game.set({ ammo: st.ammo + take, reserve: st.reserve - take || RESERVE_START, reloading: false });
      }
    }

    // --- firing
    // At low frame rates a single frame may owe more than one bullet.
    // No shooting while the gun is still coming up.
    const ready = runtime.weapon.state !== "draw";
    for (let shots = 0; shots < 3 && active && ready && s.firing && now >= s.nextShotAt && !game.get().reloading; shots++) {
      if (game.get().ammo <= 0) {
        sound.dryFire();
        s.nextShotAt = now + 0.3;
        startReload();
        break;
      }
      fire(speed01);
    }
    if (!s.firing) {
      s.spray = Math.max(0, s.spray - dt * 10);
      s.recoil -= s.recoil * Math.min(1, dt * 7);
    }

    // Head motion: landing dip, strafe roll, stride bob, fire kick, intro settle.
    const feel = runtime.cameraFeel.update({ dt, side, speed01, grounded: s.grounded, reduced: prefersReducedMotion() });

    // Aim-down-sights zoom, plus the tiny kick per shot.
    s.baseFov = damp(s.baseFov, runtime.weapon.aiming ? ADS_FOV : HIP_FOV, 14, dt);
    const fov = s.baseFov + feel.fovKick;
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(s.x, s.y + EYE + feel.dy, s.z);
    camera.rotation.set(Math.min(1.5, s.pitch + s.recoil + feel.pitch), s.yaw, feel.roll);
    runtime.player.x = s.x;
    runtime.player.z = s.z;
    runtime.player.yaw = s.yaw;
    sendMove(s.x, s.y, s.z, s.yaw, s.pitch);

    // --- what is the crosshair on? (every 4th frame is plenty)
    if (++s.frame % 4 === 0) {
      let prompt: { station: StationId; item?: number; label: string } | null = null;
      if (active) {
        camera.getWorldDirection(tmpDir);
        raycaster.set(camera.position, tmpDir);
        raycaster.far = INTERACT_RANGE;
        const first = castFirst(raycaster, runtime.targets, false);
        prompt = first ? findUserData(first.object, "interact") ?? null : null;
      }
      const cur = st.prompt;
      if (cur?.station !== prompt?.station || cur?.item !== prompt?.item) game.set({ prompt });
    }
  });

  return null;
}

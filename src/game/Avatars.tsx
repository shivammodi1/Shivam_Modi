import { useEffect, useRef } from "react";
import { useDisposable } from "./disposable";
import { walkPose } from "./anim/walk";
import { ContactShadow } from "./Atmosphere";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { netEvents, remotes, useNet, type RemotePlayer } from "./net";
import { runtime } from "./store";
import { sound } from "./sound";

const EYE = 1.65;
const EASE = 12;
const HEARING_M = 40;

/** Other visitors in the lobby. They are outside runtime.world, so bullets pass through them. */
export function RemotePlayers() {
  const ids = useNet((s) => s.playerIds);
  const rev = useNet((s) => s.profileRev);

  useEffect(() => {
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    netEvents.onShot = (p, hit) => {
      from.set(p.x, p.y + EYE - 0.2, p.z);
      to.set(hit.x, hit.y, hit.z);
      runtime.spawnTracer?.(from, to);
      const d = Math.hypot(p.x - runtime.player.x, p.z - runtime.player.z);
      if (d < HEARING_M) sound.shoot(0.45 * (1 - d / HEARING_M));
    };
    return () => {
      netEvents.onShot = null;
    };
  }, []);

  return (
    <group>
      {ids.map((id) => {
        const p = remotes.get(id);
        // Keyed by id only: a profile change (rev) re-renders here, and the plate rebuilds without a remount.
        return p ? <Avatar key={id} player={p} /> : null;
      })}
    </group>
  );
}

function nameplate(name: string, color: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 112;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(11,17,24,0.78)";
  g.fillRect(0, 16, 512, 80);
  g.fillStyle = color;
  g.fillRect(0, 16, 10, 80);
  g.fillStyle = "#ece8e1";
  g.font = '64px "Bebas Neue", Impact, sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(name.toUpperCase(), 261, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const RUN_SPEED = 5.6;
const STRIDE_RATE = 9;

function Avatar({ player }: { player: RemotePlayer }) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const gait = useRef({ phase: 0, speed: 0 }).current;
  // `player` is mutated in place by net.ts; reading name/colour at render picks up profile changes.
  const { name, color } = player;
  const plate = useDisposable(() => nameplate(name, color), [name, color]);
  const mat = useDisposable(() => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.2 }), [color]);
  const dark = useDisposable(() => new THREE.MeshStandardMaterial({ color: "#1b232c", roughness: 0.6 }), []);
  const glow = useDisposable(() => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2 }), [color]);

  useFrame((_, dt) => {
    const r = root.current;
    if (!r || dt <= 0) return;
    const k = 1 - Math.exp(-EASE * dt);
    const px = r.position.x;
    const pz = r.position.z;
    r.position.x += (player.x - r.position.x) * k;
    r.position.y += (player.y - r.position.y) * k;
    r.position.z += (player.z - r.position.z) * k;
    // Shortest way round, so turning past ±π doesn't spin the avatar.
    let dy = player.yaw - r.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    r.rotation.y += dy * k;
    if (head.current) head.current.rotation.x += (player.pitch - head.current.rotation.x) * k;

    // Gait from how fast the eased body actually moved; smoothed so network jitter doesn't twitch the legs.
    const measured = Math.min(1, Math.hypot(r.position.x - px, r.position.z - pz) / dt / RUN_SPEED);
    gait.speed += (measured - gait.speed) * (1 - Math.exp(-8 * dt));
    gait.phase += gait.speed * dt * STRIDE_RATE;
    const w = walkPose(gait.phase, gait.speed < 0.03 ? 0 : gait.speed);
    if (legL.current) legL.current.rotation.x = w.legL;
    if (legR.current) legR.current.rotation.x = w.legR;
    if (armL.current) armL.current.rotation.x = w.armL;
    if (armR.current) armR.current.rotation.x = w.armR * 0.35 - 0.5; // gun arm stays raised
    if (body.current) body.current.position.y = w.bobY;
  });

  return (
    <group ref={root} position={[player.x, player.y, player.z]} rotation-y={player.yaw}>
      <ContactShadow x={0} z={0} radius={0.5} opacity={0.5} />
      <group ref={body}>
        {/* legs pivot at the hip */}
        {[
          [legL, -0.13],
          [legR, 0.13],
        ].map(([ref, x]) => (
          <group key={x as number} ref={ref as React.RefObject<THREE.Group>} position={[x as number, 0.85, 0]}>
            <mesh position-y={-0.42} material={dark}>
              <capsuleGeometry args={[0.1, 0.62, 4, 8]} />
            </mesh>
          </group>
        ))}
        <mesh position-y={1.12} material={mat}>
          <capsuleGeometry args={[0.27, 0.42, 6, 12]} />
        </mesh>
        <mesh position={[0, 1.32, 0]} material={dark}>
          <boxGeometry args={[0.72, 0.14, 0.28]} />
        </mesh>
        {/* arms pivot at the shoulder; the rifle rides on the right arm */}
        <group ref={armL} position={[-0.38, 1.32, 0]}>
          <mesh position-y={-0.3} material={mat}>
            <capsuleGeometry args={[0.07, 0.46, 4, 8]} />
          </mesh>
        </group>
        <group ref={armR} position={[0.38, 1.32, 0]}>
          <mesh position-y={-0.3} material={mat}>
            <capsuleGeometry args={[0.07, 0.46, 4, 8]} />
          </mesh>
          <mesh position={[-0.1, -0.52, -0.3]} rotation-x={0.5} material={dark}>
            <boxGeometry args={[0.07, 0.1, 0.7]} />
          </mesh>
        </group>
        <group ref={head} position-y={1.62}>
          <mesh material={mat}>
            <sphereGeometry args={[0.19, 16, 12]} />
          </mesh>
          <mesh position={[0, 0.02, -0.16]} material={glow}>
            <boxGeometry args={[0.26, 0.06, 0.06]} />
          </mesh>
        </group>
      </group>
      <sprite position-y={2.2} scale={[1.3, 0.285, 1]}>
        <spriteMaterial map={plate} transparent depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  );
}

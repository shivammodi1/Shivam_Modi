import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { createBotBrain } from "./botBrain";
import { useDisposable } from "./disposable";
import { applyDissolve, type DissolveUniforms } from "./shaders";
import { game, pushKill, runtime, type BotHandle } from "./store";
import { sound } from "./sound";
import { COLORS } from "./textures";
import { useAgentTheme } from "./theme";
import { ContactShadow } from "./Atmosphere";

/** A range target that strafes, flinches from hits, dissolves on death and materialises back in. */
export function Bot({ id, x, z, speed, amp, phase }: { id: number; x: number; z: number; speed: number; amp: number; phase: number }) {
  const theme = useAgentTheme();
  const root = useRef<THREE.Group>(null);
  const pivot = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Group>(null);
  const brain = useMemo(createBotBrain, []);
  const hitFlash = useRef(0);
  const clock = useRef(phase);

  const dissolve = useMemo<DissolveUniforms>(() => ({ uProgress: { value: 0 }, uEdge: { value: new THREE.Color() } }), []);
  useEffect(() => {
    dissolve.uEdge.value.set(theme.accent);
  }, [dissolve, theme.accent]);

  const bodyMat = useDisposable(() => {
    const m = new THREE.MeshStandardMaterial({ color: COLORS.bone, emissive: theme.accent, emissiveIntensity: 0, roughness: 0.45, metalness: 0.15 });
    applyDissolve(m, dissolve);
    return m;
  }, [theme.accent, dissolve]);
  const visorMat = useDisposable(() => {
    const m = new THREE.MeshStandardMaterial({ color: "#ff7a2f", emissive: "#ff7a2f", emissiveIntensity: 1.8 });
    applyDissolve(m, dissolve);
    return m;
  }, [dissolve]);

  const handle = useMemo<BotHandle>(() => {
    const h: BotHandle = {
      name: `BOT_${String(id).padStart(2, "0")}`,
      alive: true,
      x,
      z,
      damage(amount, isHead, dirX, dirZ) {
        const res = brain.damage(amount, isHead, dirX, dirZ);
        if (!res) return;
        hitFlash.current = 1;
        game.set({ hitmarker: { at: performance.now(), kill: res.killed, head: isHead } });
        if (isHead) sound.headshot();
        else if (!res.killed) sound.hit();
        if (res.killed) {
          h.alive = false;
          if (!isHead) sound.kill();
          pushKill(h.name, isHead);
        }
      },
    };
    return h;
  }, [id, x, z, brain]);

  useEffect(() => {
    runtime.bots.set(id, handle);
    return () => {
      runtime.bots.delete(id);
    };
  }, [id, handle]);

  useFrame((_, dt) => {
    brain.update(dt);
    handle.alive = brain.phase === "alive";
    if (brain.phase === "alive") {
      clock.current += dt * speed;
      handle.x = x + Math.sin(clock.current) * amp;
    }
    const d = brain.dissolve;
    dissolve.uProgress.value = d;
    hitFlash.current = Math.max(0, hitFlash.current - dt * 8);
    bodyMat.emissiveIntensity = hitFlash.current * 1.5;

    if (root.current) {
      root.current.position.x = handle.x;
      root.current.visible = brain.phase !== "dead";
    }
    if (pivot.current) {
      // Lean with the hit; while dying the body also folds backwards as it dissolves.
      const collapse = brain.phase === "dying" ? d * (Math.PI / 2) * 0.5 : 0;
      pivot.current.rotation.x = brain.flinchZ - collapse;
      pivot.current.rotation.z = -brain.flinchX;
    }
    if (head.current) head.current.rotation.x = -brain.headSnap;
    if (shadow.current) shadow.current.scale.setScalar(1 - d * 0.6);
  });

  const tag = { botId: id };
  return (
    <group ref={root} position={[x, 0, z]}>
      <group ref={shadow}>
        <ContactShadow x={0} z={0} radius={0.6} opacity={0.55} />
      </group>
      <mesh rotation-x={-Math.PI / 2} position-y={0.015} raycast={() => null}>
        <ringGeometry args={[0.5, 0.56, 32]} />
        <meshBasicMaterial color={theme.accent} transparent opacity={0.45} />
      </mesh>
      <group ref={pivot}>
        <mesh position-y={0.82} material={bodyMat} userData={{ ...tag, part: "body" }}>
          <capsuleGeometry args={[0.3, 0.85, 6, 12]} />
        </mesh>
        <mesh position={[0, 1.25, 0]} material={bodyMat} userData={{ ...tag, part: "body" }}>
          <boxGeometry args={[0.85, 0.18, 0.32]} />
        </mesh>
        <group ref={head} position-y={1.6}>
          <mesh material={bodyMat} userData={{ ...tag, part: "head" }}>
            <sphereGeometry args={[0.19, 16, 12]} />
          </mesh>
          <mesh position={[0, 0.02, 0.15]} material={visorMat} userData={{ ...tag, part: "head" }}>
            <boxGeometry args={[0.26, 0.07, 0.08]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

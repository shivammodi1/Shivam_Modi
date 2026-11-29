import { useEffect, useRef } from "react";
import { useDisposable } from "./disposable";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { radialTexture } from "./textures";
import { runtime } from "./store";

const DECALS = 48;
const SPARKS = 12;
const TRACERS = 12;
const TRACER_LIFE = 0.07;
const SPARK_LIFE = 0.09;
const DECAL_HOLD = 8;
const DECAL_FADE = 2;

export function Effects() {
  const decalTex = useDisposable(() => radialTexture("rgba(10,10,10,0.95)"), []);
  const sparkTex = useDisposable(() => radialTexture("rgba(255,170,70,0.9)"), []);
  const decals = useRef<THREE.Mesh[]>([]);
  const sparks = useRef<THREE.Mesh[]>([]);
  const tracers = useRef<THREE.Mesh[]>([]);
  const life = useRef({
    decal: 0,
    spark: 0,
    tracer: 0,
    decalAge: new Float32Array(DECALS),
    sparkAge: new Float32Array(SPARKS).fill(9),
    tracerAge: new Float32Array(TRACERS).fill(9),
  }).current;

  useEffect(() => {
    const tmp = new THREE.Vector3();
    runtime.spawnImpact = (point, normal) => {
      const di = life.decal++ % DECALS;
      const d = decals.current[di];
      if (d) {
        life.decalAge[di] = 0;
        (d.material as THREE.MeshBasicMaterial).opacity = 1;
        d.position.copy(point).addScaledVector(normal, 0.01);
        d.lookAt(tmp.copy(d.position).add(normal));
        d.rotation.z = Math.random() * Math.PI;
        d.visible = true;
      }
      const i = life.spark++ % SPARKS;
      const s = sparks.current[i];
      if (s) {
        s.position.copy(point).addScaledVector(normal, 0.04);
        s.lookAt(tmp.copy(s.position).add(normal));
        s.visible = true;
        life.sparkAge[i] = 0;
      }
    };
    runtime.spawnTracer = (from, to) => {
      const i = life.tracer++ % TRACERS;
      const t = tracers.current[i];
      if (!t) return;
      const len = from.distanceTo(to);
      t.position.copy(from).lerp(to, 0.5);
      t.lookAt(to);
      t.scale.set(1, 1, len);
      t.visible = true;
      life.tracerAge[i] = 0;
    };
    return () => {
      runtime.spawnImpact = null;
      runtime.spawnTracer = null;
    };
  }, [life]);

  useFrame((_, dt) => {
    // Bullet holes hold for a while, then fade out instead of popping.
    for (let i = 0; i < DECALS; i++) {
      const d = decals.current[i];
      if (!d || !d.visible) continue;
      life.decalAge[i] += dt;
      const k = (life.decalAge[i] - DECAL_HOLD) / DECAL_FADE;
      if (k >= 1) d.visible = false;
      else if (k > 0) (d.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    }
    for (let i = 0; i < TRACERS; i++) {
      const t = tracers.current[i];
      if (!t || !t.visible) continue;
      life.tracerAge[i] += dt;
      const k = life.tracerAge[i] / TRACER_LIFE;
      if (k >= 1) t.visible = false;
      else (t.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - k);
    }
    for (let i = 0; i < SPARKS; i++) {
      const s = sparks.current[i];
      if (!s || !s.visible) continue;
      life.sparkAge[i] += dt;
      const k = life.sparkAge[i] / SPARK_LIFE;
      if (k >= 1) s.visible = false;
      else s.scale.setScalar(0.25 + k * 0.35);
    }
  });

  return (
    <group>
      {Array.from({ length: DECALS }, (_, i) => (
        <mesh key={`d${i}`} ref={(m) => (decals.current[i] = m)} visible={false} raycast={() => null} userData={{ warm: true }}>
          <planeGeometry args={[0.09, 0.09]} />
          <meshBasicMaterial map={decalTex} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-4} />
        </mesh>
      ))}
      {Array.from({ length: SPARKS }, (_, i) => (
        <mesh key={`s${i}`} ref={(m) => (sparks.current[i] = m)} visible={false} raycast={() => null} userData={{ warm: true }}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={sparkTex} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      {Array.from({ length: TRACERS }, (_, i) => (
        <mesh key={`t${i}`} ref={(m) => (tracers.current[i] = m)} visible={false} raycast={() => null} userData={{ warm: true }}>
          <boxGeometry args={[0.012, 0.012, 1]} />
          <meshBasicMaterial color="#ffe3a8" transparent opacity={0.75} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

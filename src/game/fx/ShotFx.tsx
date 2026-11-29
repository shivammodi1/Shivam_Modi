import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useDisposable } from "../disposable";
import { getQuality, TIER_SETTINGS } from "../quality";
import { runtime } from "../store";
import { sound } from "../sound";
import { ParticlePool } from "./particles";

const SPARKS = 160;
const CASINGS = 40;
const SMOKE = 24;
const GRAVITY = -9.8;
const CASING_LIFE = 2.5;
const SPARK_COLOR = new THREE.Color(4, 2.3, 0.9); // HDR, so bloom picks it up

const noRaycast = () => null;
const Z = new THREE.Vector3(0, 0, 1);
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const v = new THREE.Vector3();
const s = new THREE.Vector3();
const e = new THREE.Euler();
const c = new THREE.Color();

/**
 * Pooled shot effects in three instanced draws: spark bursts on impact, brass casings that bounce and clink,
 * and muzzle smoke during long sprays. Also lights the room for a frame on every shot.
 */
export function ShotFx() {
  const sparkMesh = useRef<THREE.InstancedMesh>(null);
  const casingMesh = useRef<THREE.InstancedMesh>(null);
  const smokeMesh = useRef<THREE.InstancedMesh>(null);
  const muzzleLight = useRef<THREE.PointLight>(null);
  const pools = useMemo(() => ({ sparks: new ParticlePool(SPARKS), casings: new ParticlePool(CASINGS), smoke: new ParticlePool(SMOKE) }), []);
  const sparkTint = useMemo(() => new Float32Array(SPARKS * 3), []);
  const casingBounces = useMemo(() => new Uint8Array(CASINGS), []);

  const sparkGeo = useDisposable(() => new THREE.BoxGeometry(0.01, 0.01, 1), []);
  const sparkMat = useDisposable(() => new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), []);
  const casingGeo = useDisposable(() => new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 8), []);
  const casingMat = useDisposable(() => new THREE.MeshStandardMaterial({ color: "#c9a24a", metalness: 0.9, roughness: 0.32 }), []);
  const smokeGeo = useDisposable(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute("aAlpha", new THREE.InstancedBufferAttribute(new Float32Array(SMOKE), 1));
    return g;
  }, []);
  const smokeMat = useDisposable(() => createSmokeMaterial(), []);

  useEffect(() => {
    const tier = () => TIER_SETTINGS[getQuality().tier];
    runtime.fx = {
      sparks(point, normal, color) {
        const n = tier().sparks;
        for (let k = 0; k < n; k++) {
          // A cone around the surface normal.
          v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.4).add(normal).normalize();
          const speed = 2 + Math.random() * 3;
          const i = pools.sparks.spawn(point.x, point.y, point.z, v.x * speed, v.y * speed, v.z * speed, 0.12 + Math.random() * 0.13);
          (color ?? SPARK_COLOR).toArray(sparkTint, i * 3);
          if (color) for (let j = 0; j < 3; j++) sparkTint[i * 3 + j] *= 3; // theme colours pushed into HDR too
        }
      },
      casing(origin, right, up) {
        const out = 1.8 + Math.random() * 0.6;
        const lift = 1.2 + Math.random() * 0.6;
        const i = pools.casings.spawn(
          origin.x,
          origin.y,
          origin.z,
          right.x * out + up.x * lift + (Math.random() - 0.5) * 0.4,
          right.y * out + up.y * lift,
          right.z * out + up.z * lift + (Math.random() - 0.5) * 0.4,
          CASING_LIFE,
          1,
          18 + Math.random() * 14,
        );
        casingBounces[i] = 0;
      },
      smoke(origin) {
        pools.smoke.spawn(origin.x, origin.y, origin.z, (Math.random() - 0.5) * 0.1, 0.3 + Math.random() * 0.15, (Math.random() - 0.5) * 0.1, 0.9 + Math.random() * 0.5, 0.08, Math.random() * Math.PI);
      },
    };
    return () => {
      runtime.fx = null;
    };
  }, [pools, sparkTint, casingBounces]);

  useFrame(({ camera }, dt) => {
    // --- sparks: stretched along their velocity, dimming (additive) as they die
    pools.sparks.step(dt, GRAVITY, 0, 0.2);
    const sp = sparkMesh.current;
    if (sp) {
      let n = 0;
      const P = pools.sparks;
      for (let i = 0; i < P.capacity; i++) {
        if (!P.alive[i]) continue;
        v.set(P.vx[i], P.vy[i], P.vz[i]);
        const speed = v.length();
        q.setFromUnitVectors(Z, v.divideScalar(speed || 1));
        const k = 1 - P.age[i] / P.life[i];
        s.set(1, 1, Math.max(0.02, speed * 0.018));
        m4.compose(v.set(P.px[i], P.py[i], P.pz[i]), q, s);
        sp.setMatrixAt(n, m4);
        c.fromArray(sparkTint, i * 3).multiplyScalar(k);
        sp.setColorAt(n, c);
        n++;
      }
      sp.count = n;
      sp.instanceMatrix.needsUpdate = true;
      if (sp.instanceColor) sp.instanceColor.needsUpdate = true;
    }

    // --- casings: tumble, bounce with a clink, shrink away at the end
    pools.casings.step(dt, GRAVITY, 0.003, 0.35, (i, speed) => {
      if (speed > 0.6 && casingBounces[i] < 3) {
        casingBounces[i]++;
        sound.casing(Math.min(1, speed / 4));
      }
    });
    const cm = casingMesh.current;
    if (cm) {
      let n = 0;
      const P = pools.casings;
      for (let i = 0; i < P.capacity; i++) {
        if (!P.alive[i]) continue;
        const spin = P.spin[i] * P.age[i];
        // Lying on the floor once it stops bouncing, so it doesn't stand on end.
        const resting = P.py[i] <= 0.004 && Math.abs(P.vy[i]) < 0.3;
        e.set(resting ? Math.PI / 2 : spin, spin * 0.6, resting ? 0 : spin * 0.3);
        q.setFromEuler(e);
        const fade = Math.min(1, (P.life[i] - P.age[i]) / 0.4);
        s.setScalar(fade);
        m4.compose(v.set(P.px[i], P.py[i], P.pz[i]), q, s);
        cm.setMatrixAt(n++, m4);
      }
      cm.count = n;
      cm.instanceMatrix.needsUpdate = true;
    }

    // --- smoke: rising, growing billboards (the shader faces them to the camera)
    pools.smoke.step(dt, 0, null, 0);
    const sm = smokeMesh.current;
    if (sm) {
      let n = 0;
      const P = pools.smoke;
      const alpha = sm.geometry.getAttribute("aAlpha") as THREE.InstancedBufferAttribute;
      for (let i = 0; i < P.capacity; i++) {
        if (!P.alive[i]) continue;
        const k = P.age[i] / P.life[i];
        const size = P.size[i] * (1 + k * 5);
        m4.compose(v.set(P.px[i], P.py[i], P.pz[i]), q.identity(), s.setScalar(size));
        sm.setMatrixAt(n, m4);
        alpha.setX(n, 0.22 * Math.sin(Math.PI * Math.min(1, k * 1.3)) * (1 - k));
        n++;
      }
      sm.count = n;
      sm.instanceMatrix.needsUpdate = true;
      alpha.needsUpdate = true;
      smokeMat.uniforms.uCamQuat.value.copy(camera.quaternion);
    }

    // --- one-frame room light from the muzzle
    const light = muzzleLight.current;
    if (light) {
      const flash = runtime.weapon.flashLevel;
      light.intensity = flash * 14;
      if (flash > 0 && runtime.muzzle) runtime.muzzle.getWorldPosition(light.position);
    }
  });

  return (
    <>
      <instancedMesh ref={sparkMesh} args={[sparkGeo, sparkMat, SPARKS]} frustumCulled={false} raycast={noRaycast} count={0} userData={{ warm: true }}>
        <instancedBufferAttribute attach="instanceColor" args={[new Float32Array(SPARKS * 3), 3]} />
      </instancedMesh>
      <instancedMesh ref={casingMesh} args={[casingGeo, casingMat, CASINGS]} frustumCulled={false} raycast={noRaycast} count={0} />
      <instancedMesh ref={smokeMesh} args={[smokeGeo, smokeMat, SMOKE]} frustumCulled={false} raycast={noRaycast} count={0} renderOrder={2} />
      <pointLight ref={muzzleLight} color="#ffb35a" intensity={0} distance={7} decay={1.8} />
    </>
  );
}

/** Soft grey puffs; billboarded in the vertex shader, per-instance opacity from `aAlpha`. */
function createSmokeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uCamQuat: { value: new THREE.Quaternion() } },
    vertexShader: /* glsl */ `
      uniform vec4 uCamQuat;
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      vec3 rotate(vec3 p, vec4 q) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }
      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        float size = length(instanceMatrix[0].xyz);
        vec3 center = instanceMatrix[3].xyz;
        vec3 world = center + rotate(position * size, uCamQuat);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float d = length(vUv - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vAlpha;
        gl_FragColor = vec4(vec3(0.62, 0.62, 0.64), a);
      }
    `,
  });
}

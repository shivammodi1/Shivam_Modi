import { useMemo } from "react";
import * as THREE from "three";
import { useDisposable } from "./disposable";
import { TIER_SETTINGS, useQuality } from "./quality";
import { ROOM } from "./layout";
import { shaderTime } from "./shaders";
import { contactShadowTexture } from "./textures";

const noRaycast = () => null;

/** Soft blob under a prop so it sits on the floor. `w`/`d` stretch it for long or square footprints. */
export function ContactShadow({ x, z, radius, opacity = 0.55, y = 0.005, w, d }: { x: number; z: number; radius: number; opacity?: number; y?: number; w?: number; d?: number }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, y, z]} raycast={noRaycast} renderOrder={1}>
      <planeGeometry args={[w ?? radius * 2, d ?? radius * 2]} />
      <meshBasicMaterial map={contactShadowTexture()} color="#000" transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

const DUST = 600;
const CEILING_BARS: [number, number][] = [-12, -4, 4, 12].flatMap((z) => [-10, 0, 10].map((x) => [x, z] as [number, number]));

/** Dust drifting through the light (medium/high) and faint light cones under the ceiling bars (high). */
export function Atmosphere() {
  const { tier } = useQuality();
  const t = TIER_SETTINGS[tier];
  return (
    <>
      {t.dust && <Dust />}
      {t.lightCones && <LightCones />}
    </>
  );
}

function Dust() {
  const geometry = useDisposable(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(DUST * 3);
    const seed = new Float32Array(DUST);
    for (let i = 0; i < DUST; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * (ROOM.halfX - 1);
      pos[i * 3 + 1] = Math.random() * ROOM.height;
      pos[i * 3 + 2] = (Math.random() * 2 - 1) * (ROOM.halfZ - 1);
      seed[i] = Math.random();
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
    return g;
  }, []);

  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: shaderTime, uHeight: { value: ROOM.height }, uPixel: { value: Math.min(window.devicePixelRatio, 2) } },
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uHeight;
          uniform float uPixel;
          attribute float seed;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            p.y = mod(p.y + uTime * (0.04 + seed * 0.06), uHeight);
            p.x += sin(uTime * 0.21 + seed * 40.0) * 0.35;
            p.z += cos(uTime * 0.17 + seed * 25.0) * 0.35;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = (1.2 + seed * 2.2) * uPixel * (6.0 / -mv.z);
            // Fade near the floor/ceiling and up close so motes never pop.
            float edge = smoothstep(0.0, 0.8, p.y) * smoothstep(uHeight, uHeight - 1.2, p.y);
            vAlpha = edge * smoothstep(0.4, 2.0, -mv.z) * (0.25 + 0.35 * seed);
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            gl_FragColor = vec4(vec3(1.0, 0.96, 0.88), vAlpha * smoothstep(0.5, 0.0, d));
          }
        `,
      }),
    [],
  );

  return <points geometry={geometry} material={material} frustumCulled={false} raycast={noRaycast} />;
}

function LightCones() {
  const geometry = useDisposable(() => {
    // Open cone, narrow at the ceiling bar and wide at the floor; shifted so its top sits at y = 0.
    const g = new THREE.CylinderGeometry(0.35, 1.5, 4.2, 20, 1, true);
    g.translate(0, -2.1, 0);
    return g;
  }, []);
  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        // Front faces only: these cover a lot of screen, and fill rate is what they cost.
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying float vFade;
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            vFade = uv.y;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vView = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vFade;
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            // Strongest near the bar, and soft at the silhouette so the cone has no hard edge.
            float facing = abs(dot(normalize(vNormal), normalize(vView)));
            float a = vFade * vFade * smoothstep(0.0, 0.6, facing) * 0.08;
            gl_FragColor = vec4(vec3(0.92, 0.96, 1.0), a);
          }
        `,
      }),
    [],
  );
  const cones = useMemo(() => CEILING_BARS, []);
  return (
    <group>
      {cones.map(([x, z]) => (
        <mesh key={`${x},${z}`} geometry={geometry} material={material} position={[x, ROOM.height - 0.1, z]} scale={[1.9, 1, 0.55]} raycast={noRaycast} />
      ))}
    </group>
  );
}

import * as THREE from "three";

/** Shared clock for every custom shader; advanced once per frame by RenderPipeline. */
export const shaderTime = { value: 0 };

/**
 * Hologram portrait: scanlines scrolling up, a soft flicker, a glowing border and, when `uGlitch` is
 * pulsed, horizontal slices that jump sideways.
 */
export function createHologramMaterial(map: THREE.Texture, color: THREE.ColorRepresentation) {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uMap: { value: map },
      uColor: { value: new THREE.Color(color) },
      uTime: shaderTime,
      uGlitch: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uGlitch;
      varying vec2 vUv;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        vec2 uv = vUv;
        float row = floor(uv.y * 28.0);
        float jump = step(0.55, hash(row * 7.13 + floor(uTime * 24.0)));
        uv.x += (hash(row + floor(uTime * 24.0)) - 0.5) * 0.08 * jump * uGlitch;
        vec4 tex = texture2D(uMap, uv);
        float scan = 0.82 + 0.18 * sin((vUv.y - uTime * 0.12) * 240.0);
        float flicker = 0.94 + 0.06 * sin(uTime * 37.0) * sin(uTime * 11.0);
        vec2 e = abs(vUv - 0.5);
        float border = max(smoothstep(0.46, 0.5, e.x), smoothstep(0.47, 0.5, e.y));
        vec3 col = mix(tex.rgb, uColor, 0.16) * scan * flicker + uColor * border * 1.3;
        gl_FragColor = vec4(col, (0.9 + 0.1 * border) * tex.a);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Subtle CRT scanlines and a slow refresh shimmer on a sign or screen. Safe to call more than once. */
export function applyScreenEffect(mat: THREE.MeshBasicMaterial | null) {
  if (!mat || mat.userData.screenFx) return;
  mat.userData.screenFx = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shaderTime;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float uTime;\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        #ifdef USE_MAP
          diffuseColor.rgb *= (0.93 + 0.07 * sin(vMapUv.y * 800.0)) * (0.97 + 0.03 * sin(uTime * 1.7 + vMapUv.y * 9.0));
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => "screen-fx";
  mat.needsUpdate = true;
}

export interface DissolveUniforms {
  uProgress: { value: number };
  uEdge: { value: THREE.Color };
}

/** Noise cut-out with a glowing edge, driven by `uProgress` (0 solid → 1 gone). */
export function applyDissolve(mat: THREE.MeshStandardMaterial, uniforms: DissolveUniforms) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uProgress = uniforms.uProgress;
    shader.uniforms.uEdge = uniforms.uEdge;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vDissolvePos;\nvoid main() {")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvDissolvePos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `uniform float uProgress;
        uniform vec3 uEdge;
        varying vec3 vDissolvePos;
        float dHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float dNoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(dHash(i), dHash(i + vec3(1, 0, 0)), f.x), mix(dHash(i + vec3(0, 1, 0)), dHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(dHash(i + vec3(0, 0, 1)), dHash(i + vec3(1, 0, 1)), f.x), mix(dHash(i + vec3(0, 1, 1)), dHash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
        }
        void main() {
          float dn = dNoise(vDissolvePos * 7.0) * 0.7 + dNoise(vDissolvePos * 19.0) * 0.3;
          if (dn < uProgress) discard;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uEdge * 3.0 * step(0.001, uProgress) * (1.0 - smoothstep(uProgress, uProgress + 0.06, dn));`,
      );
  };
  mat.customProgramCacheKey = () => "dissolve";
  mat.needsUpdate = true;
}

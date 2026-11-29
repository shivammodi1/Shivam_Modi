import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BlendFunction,
  BloomEffect,
  ClearPass,
  EffectComposer,
  type Effect,
  EffectPass,
  FXAAEffect,
  NoiseEffect,
  RenderPass,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { TIER_SETTINGS, useQuality } from "./quality";
import { game, runtime } from "./store";
import { shaderTime } from "./shaders";

/** Frames rendered with every `userData.warm` object shown, so their shaders compile behind the loading screen. */
const WARM_FRAMES = 2;

/**
 * Owns the render loop: world → depth clear → first-person gun → bloom, tone mapping, vignette, grain, SMAA.
 * The gun is drawn after a depth clear so it never sinks into walls. While a station panel covers the
 * screen the scene stops redrawing (the panel's blur over a live canvas was a large GPU cost).
 */
export function RenderPipeline({ onReady, onMounted }: { onReady: () => void; onMounted?: () => void }) {
  const { gl, scene, camera, size, viewport } = useThree();
  const { tier } = useQuality();
  const composer = useRef<EffectComposer | null>(null);
  const st = useRef({ warm: 0, ready: false, frozen: false }).current;

  // The scene graph is up (everything suspended has loaded); shaders compile next.
  useEffect(() => onMounted?.(), [onMounted]);

  useEffect(() => {
    const gunScene = runtime.gunScene;
    const t = TIER_SETTINGS[tier];
    gl.info.autoReset = false;

    const c = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType });
    c.addPass(new RenderPass(scene, camera));
    if (gunScene) {
      c.addPass(new ClearPass(false, true, false));
      const gunPass = new RenderPass(gunScene, camera);
      gunPass.clear = false;
      gunPass.ignoreBackground = true;
      c.addPass(gunPass);
    }

    const graded: Effect[] = [];
    if (t.bloom) {
      // Only HDR values glow: emissive strips, screens, muzzle flash. Bright screenshots stay crisp.
      graded.push(new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1, luminanceSmoothing: 0.12, intensity: 0.9, radius: 0.75, levels: t.bloomScale >= 1 ? 8 : 6 }));
    }
    // Neutral keeps signage and screenshots true to colour while rolling off highlights.
    graded.push(new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }));
    graded.push(new VignetteEffect({ darkness: 0.45, offset: 0.3 }));

    if (tier === "low") {
      // One merged pass with FXAA: the cheapest chain, for the weakest GPUs.
      c.addPass(new EffectPass(camera, ...graded, new FXAAEffect()));
    } else {
      c.addPass(new EffectPass(camera, ...graded));
      const finish: Effect[] = [new SMAAEffect()];
      if (t.grain) {
        const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: true });
        noise.blendMode.opacity.value = 0.06;
        finish.push(noise);
      }
      c.addPass(new EffectPass(camera, ...finish));
    }

    c.setSize(size.width, size.height);
    composer.current = c;
    st.frozen = false;
    return () => {
      composer.current = null;
      c.dispose();
    };
    // size changes are handled below without rebuilding the chain
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier, gl, scene, camera, st]);

  // Window resize, or the pixel ratio changing (tier change, dragging to another monitor).
  useEffect(() => {
    composer.current?.setSize(size.width, size.height);
    st.frozen = false;
  }, [size.width, size.height, viewport.dpr, st]);

  useFrame((_, dt) => {
    const c = composer.current;
    if (!c) return;
    shaderTime.value += Math.min(dt, 0.1);

    // Station panel open: draw one more frame, then hold the image.
    if (game.get().panel) {
      if (st.frozen) return;
      st.frozen = true;
    } else {
      st.frozen = false;
    }

    const warming = st.warm < WARM_FRAMES;
    if (warming) setWarm(scene, runtime.gunScene, true);
    gl.info.reset();
    c.render(dt);
    if (warming) {
      setWarm(scene, runtime.gunScene, false);
      st.warm++;
    } else if (!st.ready) {
      st.ready = true;
      onReady();
    }
  }, 1);

  return null;
}

const warmed: THREE.Object3D[] = [];

/** Temporarily shows hidden pooled effects (flash, decals, sparks) so their programs exist before first use. */
function setWarm(scene: THREE.Scene, gunScene: THREE.Scene | null, on: boolean) {
  if (on) {
    warmed.length = 0;
    const visit = (o: THREE.Object3D) => {
      if (o.userData.warm && !o.visible) {
        o.visible = true;
        warmed.push(o);
      }
    };
    scene.traverse(visit);
    gunScene?.traverse(visit);
  } else {
    warmed.forEach((o) => (o.visible = false));
    warmed.length = 0;
  }
}

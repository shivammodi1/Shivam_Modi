import { useEffect } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { TIER_SETTINGS, useQuality } from "./quality";
import { runtime } from "./store";

/** Pre-filtered reflections (PMREM of a soft studio room) so metal and polished floor pick up highlights. */
export function SceneEnvironment() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const { tier } = useQuality();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    scene.environment = target.texture;
    // The first-person gun lives in its own scene; give it the same reflections.
    const gun = runtime.gunScene;
    if (gun) gun.environment = target.texture;
    return () => {
      scene.environment = null;
      if (gun) gun.environment = null;
      target.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    scene.environmentIntensity = TIER_SETTINGS[tier].envIntensity;
    if (runtime.gunScene) runtime.gunScene.environmentIntensity = TIER_SETTINGS[tier].envIntensity;
  }, [scene, tier]);

  return null;
}

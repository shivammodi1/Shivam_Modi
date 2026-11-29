import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { disposeEach, useDisposable } from "./disposable";
import { dark, metal, polymer } from "./gunMaterials";
import { COLORS, flashTextures } from "./textures";
import { runtime } from "./store";
import { useAgentTheme } from "./theme";
import { prefersReducedMotion } from "./device";

/** Where the magazine sits in the gun, so the viewmodel can pull it out and slide a fresh one in. */
const MAG_SEAT = { y: -0.13, z: -0.07, tilt: 0.22 };

interface GunModelProps {
  accent?: string;
  muzzleRef?: React.Ref<THREE.Object3D>;
  magRef?: React.Ref<THREE.Group>;
  boltRef?: React.Ref<THREE.Mesh>;
}

/** Box-built rifle, pointing down -z. Used for the viewmodel and the arsenal racks. */
export function GunModel({ accent = COLORS.red, muzzleRef, magRef, boltRef }: GunModelProps) {
  const accentMat = useDisposable(() => new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.4 }), [accent]);
  return (
    <group>
      <mesh material={polymer} position={[0, 0, 0]}>
        <boxGeometry args={[0.07, 0.1, 0.42]} />
      </mesh>
      <mesh material={metal} position={[0, 0.058, -0.02]}>
        <boxGeometry args={[0.05, 0.02, 0.4]} />
      </mesh>
      <mesh material={dark} position={[0, -0.004, -0.29]}>
        <boxGeometry args={[0.062, 0.075, 0.2]} />
      </mesh>
      <mesh material={metal} position={[0, 0.012, -0.47]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.012, 0.012, 0.22, 10]} />
      </mesh>
      <mesh material={metal} position={[0, 0.012, -0.585]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.019, 0.016, 0.05, 8]} />
      </mesh>
      <group ref={magRef} position={[0, MAG_SEAT.y, MAG_SEAT.z]} rotation-x={MAG_SEAT.tilt}>
        <mesh material={dark}>
          <boxGeometry args={[0.045, 0.18, 0.075]} />
        </mesh>
      </group>
      <mesh material={dark} position={[0, -0.1, 0.11]} rotation-x={-0.35}>
        <boxGeometry args={[0.042, 0.12, 0.055]} />
      </mesh>
      <mesh material={polymer} position={[0, -0.015, 0.31]}>
        <boxGeometry args={[0.05, 0.095, 0.2]} />
      </mesh>
      <mesh material={dark} position={[0, -0.02, 0.415]}>
        <boxGeometry args={[0.055, 0.11, 0.02]} />
      </mesh>
      <mesh material={dark} position={[0, 0.088, -0.03]}>
        <boxGeometry args={[0.032, 0.04, 0.09]} />
      </mesh>
      {/* charging handle on the right side */}
      <mesh ref={boltRef} material={metal} position={[0.041, 0.03, -0.05]}>
        <boxGeometry args={[0.014, 0.018, 0.045]} />
      </mesh>
      <mesh material={accentMat} position={[0, 0.02, -0.06]}>
        <boxGeometry args={[0.072, 0.012, 0.3]} />
      </mesh>
      <object3D ref={muzzleRef} position={[0, 0.012, -0.62]} />
    </group>
  );
}

const VIEWMODEL_SCALE = 0.5;
const FLASH_HDR = new THREE.Color(2.4, 2.1, 1.8); // pushed past 1 so bloom catches the flash
const BOLT_Z = -0.05;

/**
 * First-person weapon. It lives in its own scene, which RenderPipeline draws after the world with the
 * depth buffer cleared, so it never sinks into walls. All motion comes from `runtime.weapon`.
 */
export function Viewmodel() {
  const gunScene = useMemo(() => new THREE.Scene(), []);
  const rig = useRef<THREE.Group>(null);
  const holder = useRef<THREE.Group>(null);
  const muzzle = useRef<THREE.Object3D>(null);
  const mag = useRef<THREE.Group>(null);
  const bolt = useRef<THREE.Mesh>(null);
  const dropped = useRef<THREE.Mesh>(null);
  const flash = useRef<THREE.Mesh>(null);
  const flashMat = useRef<THREE.MeshBasicMaterial>(null);
  const lastFlash = useRef(0);
  const flashLight = useRef<THREE.PointLight>(null);
  const flashTex = useDisposable(() => flashTextures(4), [], disposeEach);
  const droppedMat = useDisposable(() => Object.assign(dark.clone(), { transparent: true }), []);
  const { camera, gl } = useThree();
  const theme = useAgentTheme();

  // Upload every flash variant now; the first time each one showed it cost a frame.
  useEffect(() => flashTex.forEach((t) => gl.initTexture(t)), [flashTex, gl]);

  useEffect(() => {
    runtime.muzzle = muzzle.current;
    return () => {
      runtime.muzzle = null;
    };
  }, []);

  // Layout effect: RenderPipeline and SceneEnvironment read this in their own (passive) effects.
  useLayoutEffect(() => {
    runtime.gunScene = gunScene;
    return () => {
      runtime.gunScene = null;
    };
  }, [gunScene]);

  useFrame((_, dt) => {
    const look = runtime.look;
    const p = runtime.weapon.update({
      dt,
      speed01: runtime.move.speed01,
      grounded: runtime.move.grounded,
      lookDX: look.dx,
      lookDY: look.dy,
      reduced: prefersReducedMotion(),
    });
    look.dx = 0;
    look.dy = 0;

    if (rig.current) {
      rig.current.position.copy(camera.position);
      rig.current.quaternion.copy(camera.quaternion);
    }
    if (holder.current) {
      holder.current.position.set(p.px, p.py, p.pz);
      holder.current.rotation.set(p.rx, p.ry, p.rz);
    }
    if (mag.current) {
      // While detached, the fresh magazine rises from below into the seat.
      mag.current.visible = p.magAttached || p.magIn > 0;
      mag.current.position.y = MAG_SEAT.y - (1 - p.magIn) * 0.22;
    }
    if (dropped.current) {
      dropped.current.visible = !p.magAttached && p.magFade > 0;
      dropped.current.position.y = MAG_SEAT.y - p.magDrop;
      dropped.current.rotation.x = MAG_SEAT.tilt + p.magDrop * 1.6;
      droppedMat.opacity = p.magFade;
    }
    if (bolt.current) bolt.current.position.z = BOLT_Z + p.bolt * 0.05;
    if (flash.current) {
      // A new shot: pick a starburst and an angle, and hold them for that flash.
      if (p.flash > lastFlash.current + 0.01 && flashMat.current) {
        flashMat.current.map = flashTex[(Math.random() * flashTex.length) | 0];
        flash.current.rotation.z = Math.random() * Math.PI * 2;
        const s = 0.16 + Math.random() * 0.1;
        flash.current.scale.set(s, s, s);
      }
      flash.current.visible = p.flash > 0.25;
    }
    lastFlash.current = p.flash;
    if (flashLight.current) flashLight.current.intensity = p.flash * 6;
  });

  return createPortal(
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[1, 2, 1]} intensity={1.6} />
      <directionalLight position={[-2, 0.5, -1]} intensity={0.5} color="#9fb4ff" />
      <group ref={rig}>
        <group ref={holder} scale={VIEWMODEL_SCALE}>
          <GunModel accent={theme.accent} muzzleRef={muzzle} magRef={mag} boltRef={bolt} />
          <mesh ref={dropped} material={droppedMat} position={[0, MAG_SEAT.y, MAG_SEAT.z]} visible={false} userData={{ warm: true }}>
            <boxGeometry args={[0.045, 0.18, 0.075]} />
          </mesh>
          <mesh ref={flash} position={[0, 0.012, -0.66]} visible={false} userData={{ warm: true }}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial ref={flashMat} map={flashTex[0]} color={FLASH_HDR} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
          <pointLight ref={flashLight} position={[0, 0.03, -0.7]} color="#ffb35a" distance={2} intensity={0} />
        </group>
      </group>
    </>,
    gunScene,
  );
}

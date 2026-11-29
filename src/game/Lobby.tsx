import { Suspense, useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { World } from "./World";
import { Player } from "./Player";
import { Viewmodel } from "./Gun";
import { disposeGunMaterials } from "./gunMaterials";
import { Effects } from "./Effects";
import { ShotFx } from "./fx/ShotFx";
import { Hud, PauseMenu } from "./Hud";
import { PanelOverlay } from "./Panels";
import { game, runtime } from "./store";
import { sound } from "./sound";
import { isTouchOnly } from "./device";
import { RemotePlayers } from "./Avatars";
import { connect, disconnect, getCallsign, updateProfile } from "./net";
import { getAgentTheme, themeVars, useAgentTheme } from "./theme";
import { FrameMonitor, PerfOverlay } from "./PerfOverlay";
import { RenderPipeline } from "./Renderer";
import { SceneEnvironment } from "./environment";
import { Atmosphere } from "./Atmosphere";
import { getQuality, resetQuality, targetDpr } from "./quality";
import "./game.css";

const FONT_WAIT_MS = 2500;

export default function Lobby() {
  const [fontsReady, setFontsReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const theme = useAgentTheme();
  const markReady = useCallback(() => {
    setSceneReady(true);
    // The camera eases down into place as the lobby fades in from black.
    runtime.cameraFeel.intro();
  }, []);
  const [fading, setFading] = useState(true);
  const [sceneMounted, setSceneMounted] = useState(false);
  const markMounted = useCallback(() => setSceneMounted(true), []);
  const stage = sceneReady ? 3 : sceneMounted ? 2 : fontsReady ? 1 : 0;

  useEffect(() => {
    game.reset();
    document.title = "The Range · Shivam Modi";
    // Sign textures are drawn on a canvas, so the web fonts must be loaded first.
    const fallback = setTimeout(() => setFontsReady(true), FONT_WAIT_MS);
    Promise.all([document.fonts.load('64px "Bebas Neue"'), document.fonts.load("600 32px Rajdhani")])
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(fallback);
        setFontsReady(true);
      });
    // Starts only if the menu already unlocked audio; otherwise "Click to play" starts it.
    sound.startAmbience("lobby");
    if (!isTouchOnly()) connect({ name: getCallsign(), color: getAgentTheme().accent });
    return () => {
      disconnect();
      clearTimeout(fallback);
      sound.stopAmbience();
      if (document.pointerLockElement) document.exitPointerLock();
      runtime.canvas = null;
      resetQuality();
      disposeGunMaterials();
    };
  }, []);

  // Other players see our avatar in the theme colour.
  useEffect(() => {
    updateProfile({ name: getCallsign(), color: theme.accent });
  }, [theme.accent]);

  if (isTouchOnly()) return <Navigate to="/browse/profile" replace />;

  return (
    <div className="vl-root vl-lobby" style={themeVars(theme)}>
      {fontsReady && (
        <Canvas
          camera={{ fov: 78, near: 0.05, far: 200 }}
          dpr={targetDpr(getQuality().tier)}
          // Anti-aliasing and tone mapping happen in the post-processing chain (RenderPipeline).
          gl={{ antialias: false, stencil: false, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            runtime.canvas = gl.domElement;
            gl.toneMapping = THREE.NoToneMapping;
          }}
        >
          <color attach="background" args={[theme.bg]} />
          <fog attach="fog" args={[theme.bg, 28, 70]} />
          <FrameMonitor />
          <Suspense fallback={null}>
            {/* Recolours in place on theme change; no remount, no texture leak. */}
            <SceneEnvironment />
            <World />
            <Atmosphere />
            <RemotePlayers />
            <Effects />
            <ShotFx />
            <Player />
            <Viewmodel />
            <RenderPipeline onReady={markReady} onMounted={markMounted} />
          </Suspense>
        </Canvas>
      )}
      {sceneReady && (
        <>
          <Hud />
          <PauseMenu />
          <PanelOverlay />
        </>
      )}
      {sceneReady && fading && <div className="vl-fadein" onAnimationEnd={() => setFading(false)} />}
      <PerfOverlay />
      {!sceneReady && (
        <div className="vl-loading">
          <p className="vl-kicker">Loading map</p>
          <h1 className="vl-title">SM-HQ // The Range</h1>
          <div className="vl-loading__bar" role="progressbar" aria-valuemin={0} aria-valuemax={3} aria-valuenow={stage}>
            <b className="vl-loading__progress" style={{ transform: `scaleX(${(stage + 0.15) / 3.15})` }} />
            <i />
          </div>
          <p className="vl-loading__stage">{["Loading fonts", "Building the range", "Compiling shaders", "Ready"][stage]}</p>
        </div>
      )}
    </div>
  );
}

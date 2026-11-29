import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { getQuality, reportFrame, targetDpr, useQuality } from "./quality";
import { game, runtime } from "./store";

const SAMPLE_S = 0.5;

/** Inside the Canvas: feeds Auto quality, applies the tier's pixel ratio and samples renderer stats. */
export function FrameMonitor() {
  const { tier } = useQuality();
  const setDpr = useThree((s) => s.setDpr);
  const gl = useThree((s) => s.gl);
  const acc = useRef({ frames: 0, ms: 0, since: 0, dpr: 0 }).current;

  useEffect(() => {
    acc.dpr = window.devicePixelRatio;
    setDpr(targetDpr(tier));
  }, [tier, setDpr, acc]);

  useFrame((_, dt) => {
    const ms = dt * 1000;
    // A frozen scene (panel open) costs nothing, so it says nothing about the tier.
    if (!game.get().panel) reportFrame(ms, performance.now() / 1000);
    acc.frames++;
    acc.ms += ms;
    acc.since += dt;
    if (acc.since < SAMPLE_S) return;
    // Dragging the window to a monitor with a different pixel ratio.
    if (window.devicePixelRatio !== acc.dpr) {
      acc.dpr = window.devicePixelRatio;
      setDpr(targetDpr(getQuality().tier));
    }
    const p = runtime.perf;
    p.fps = Math.round(acc.frames / acc.since);
    p.frameMs = +(acc.ms / acc.frames).toFixed(1);
    p.calls = gl.info.render.calls;
    p.triangles = gl.info.render.triangles;
    p.textures = gl.info.memory.textures;
    p.geometries = gl.info.memory.geometries;
    p.programs = gl.info.programs?.length ?? 0;
    acc.frames = 0;
    acc.ms = 0;
    acc.since = 0;
  });

  return null;
}

const debugOn = () => typeof location !== "undefined" && new URLSearchParams(location.search).has("debug");

/** DOM readout for `?debug`. Also exposes `window.__lobbyDebug()` for automated checks. */
export function PerfOverlay() {
  const [on] = useState(debugOn);
  const [, tick] = useState(0);
  const q = useQuality();

  useEffect(() => {
    if (!on) return;
    const w = window as unknown as { __lobbyDebug?: () => unknown; __lobby?: unknown };
    w.__lobbyDebug = () => ({ ...runtime.perf, ...getQuality() });
    // Debug-only handle for automated checks (damage a bot, read the weapon state).
    w.__lobby = { runtime, game };
    const iv = setInterval(() => tick((n) => n + 1), 500);
    return () => {
      clearInterval(iv);
      delete w.__lobbyDebug;
      delete w.__lobby;
    };
  }, [on]);

  if (!on) return null;
  const p = runtime.perf;
  return (
    <div className="vl-perf">
      <b>{p.fps} fps</b> {p.frameMs} ms · {q.tier}
      {q.setting === "auto" ? " (auto)" : ""}
      <br />
      calls {p.calls} · tris {p.triangles} · tex {p.textures} · geo {p.geometries} · prog {p.programs}
    </div>
  );
}

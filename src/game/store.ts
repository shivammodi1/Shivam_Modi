import { useSyncExternalStore } from "react";
import type { Object3D, Vector3 } from "three";
import type { StationId } from "./data";
import { sound } from "./sound";
import { WeaponAnimator } from "./anim/weapon";
import { CameraFeel } from "./anim/camera";

export { RELOAD_S } from "./anim/weapon";

export const MAG_SIZE = 25;
export const RESERVE_START = 75;

export interface Prompt {
  station: StationId;
  item?: number;
  label: string;
}

export interface FeedItem {
  id: number;
  victim: string;
  headshot: boolean;
}

export interface GameState {
  locked: boolean;
  panel: { station: StationId; item?: number } | null;
  prompt: Prompt | null;
  ammo: number;
  reserve: number;
  reloading: boolean;
  shots: number;
  hits: number;
  kills: number;
  headshots: number;
  feed: FeedItem[];
  hitmarker: { at: number; kill: boolean; head: boolean } | null;
  muted: boolean;
  chatOpen: boolean;
  /** Aiming down sights (hides the crosshair). */
  ads: boolean;
  /** The open panel is playing its exit animation. */
  panelClosing: boolean;
}

let state: GameState = initialState();
const listeners = new Set<() => void>();
const feedTimers = new Set<ReturnType<typeof setTimeout>>();

function initialState(): GameState {
  return {
    locked: false,
    panel: null,
    prompt: null,
    ammo: MAG_SIZE,
    reserve: RESERVE_START,
    reloading: false,
    shots: 0,
    hits: 0,
    kills: 0,
    headshots: 0,
    feed: [],
    hitmarker: null,
    muted: sound.muted,
    chatOpen: false,
    ads: false,
    panelClosing: false,
  };
}

export const game = {
  get: () => state,
  set(patch: Partial<GameState> | ((s: GameState) => Partial<GameState>)) {
    const next = typeof patch === "function" ? patch(state) : patch;
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  reset() {
    clearTimeout(panelTimer);
    feedTimers.forEach(clearTimeout);
    feedTimers.clear();
    // A new visit to the lobby starts with the gun idle and the head still, whatever was happening on leaving.
    runtime.weapon = new WeaponAnimator();
    runtime.cameraFeel = new CameraFeel();
    runtime.look.dx = 0;
    runtime.look.dy = 0;
    state = initialState();
    listeners.forEach((l) => l());
  },
};

/** Select a primitive or a stable reference; a fresh object each call would re-render forever. */
export function useGame<T>(selector: (s: GameState) => T): T {
  return useSyncExternalStore(game.subscribe, () => selector(state));
}

export interface BotHandle {
  name: string;
  alive: boolean;
  x: number;
  z: number;
  /** `dirX`/`dirZ`: the shot's horizontal direction, so the bot leans away from the shooter. */
  damage: (amount: number, head: boolean, dirX: number, dirZ: number) => void;
}

/** Per-frame mutable data shared between the 3D scene, the HUD minimap and effects. Not reactive. */
export const runtime = {
  canvas: null as HTMLCanvasElement | null,
  world: null as Object3D | null,
  /** Flat list of world meshes for raycasts, collected once the world has mounted. */
  targets: [] as Object3D[],
  muzzle: null as Object3D | null,
  /** First-person gun scene, drawn by RenderPipeline after a depth clear. */
  gunScene: null as import("three").Scene | null,
  player: { x: 0, z: 0, yaw: 0 },
  bots: new Map<number, BotHandle>(),
  /** First-person weapon motion; Player drives it, Viewmodel draws it. */
  weapon: new WeaponAnimator(),
  /** Head motion; Player applies it, Lobby starts the intro. */
  cameraFeel: new CameraFeel(),
  /** Mouse movement since the last frame, consumed by the viewmodel for sway. */
  look: { dx: 0, dy: 0 },
  /** Player movement for weapon bob. */
  move: { speed01: 0, grounded: true },
  /** Filled by FrameMonitor for the ?debug overlay. */
  perf: { fps: 0, frameMs: 0, calls: 0, triangles: 0, textures: 0, geometries: 0, programs: 0 },
  /** Set by Player; reachable only through the ?debug window hook. */
  debugFire: null as null | (() => void),
  /** Pooled shot effects, registered by ShotFx. */
  fx: null as null | {
    sparks: (point: Vector3, normal: Vector3, color?: import("three").Color) => void;
    casing: (origin: Vector3, right: Vector3, up: Vector3) => void;
    smoke: (origin: Vector3) => void;
  },
  spawnImpact: null as null | ((point: Vector3, normal: Vector3) => void),
  spawnTracer: null as null | ((from: Vector3, to: Vector3) => void),
};

export function requestLock() {
  const canvas = runtime.canvas;
  if (!canvas) return;
  sound.unlock();
  try {
    const result = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    // Chrome rejects a re-lock within ~1s of pressing Esc; the player just clicks again.
    result?.catch?.(() => {});
  } catch {
    // Same as above for browsers that throw instead of rejecting.
  }
}

let panelTimer: ReturnType<typeof setTimeout> | undefined;

export function openPanel(station: StationId, item?: number) {
  clearTimeout(panelTimer);
  sound.uiOpen();
  game.set({ panel: { station, item }, prompt: null, panelClosing: false });
  if (document.pointerLockElement) document.exitPointerLock();
}

/**
 * Closes the station panel. The pointer lock is requested right away (it needs this click's user gesture);
 * with `exitMs` the panel plays its exit animation before it unmounts.
 */
export function closePanel(relock = true, exitMs = 0) {
  if (game.get().panelClosing) return;
  sound.uiClose();
  if (relock) requestLock();
  if (exitMs <= 0) {
    game.set({ panel: null });
    return;
  }
  game.set({ panelClosing: true });
  panelTimer = setTimeout(() => game.set({ panel: null, panelClosing: false }), exitMs);
}

export function toggleMute() {
  const muted = !game.get().muted;
  sound.setMuted(muted);
  game.set({ muted });
}

let feedId = 0;
export function pushKill(victim: string, headshot: boolean) {
  const item = { id: ++feedId, victim, headshot };
  game.set((s) => ({
    kills: s.kills + 1,
    headshots: s.headshots + (headshot ? 1 : 0),
    feed: [item, ...s.feed].slice(0, 5),
  }));
  const timer = setTimeout(() => {
    feedTimers.delete(timer);
    game.set((s) => ({ feed: s.feed.filter((f) => f.id !== item.id) }));
  }, 5000);
  feedTimers.add(timer);
}

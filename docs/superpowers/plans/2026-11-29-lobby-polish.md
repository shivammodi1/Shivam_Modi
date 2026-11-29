# Lobby Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the 3D portfolio lobby look realistic, animate at game quality, hold 60 fps on mid laptops, and fix the known bugs, all in place on `main`.

**Architecture:**
- **Renderer.** A new render pipeline owns R3F's render loop and runs `postprocessing`: world → depth clear → gun scene → effects. Its settings come from an adaptive quality controller.
- **Animation logic.** Weapon, camera, bot, particle and walk-cycle logic live in small pure TypeScript modules under `src/game/anim`, `src/game/fx` and `botBrain.ts`. These are unit-tested with vitest.
- **React components.** The components only read poses from those modules and apply them to three.js objects.

**Tech Stack:** React 18, TypeScript, Vite 5, three 0.169, @react-three/fiber 8.17, `postprocessing@6.37.8` (new), `vitest@2.1.9` (new, dev).

**Spec:** `docs/superpowers/specs/2026-11-29-lobby-polish-design.md`

## Global Constraints

- **Delivery.** Work on `main` locally. Commit once per task, and **never push**, because pushing deploys to production on Vercel.
- **Frame rate.** Hold 60 fps as a sustained average once Auto has settled, on an M1 Air or Iris Xe class laptop at 1080p. Auto starts at **medium** and only steps up.
- **Download budget**, as JS+CSS gzip from `vite build`. Baseline: menu 84.3 KB, lobby chunk 249.6 KB.
  - Menu bundle: at most **+15 KB**, so ≤ 99 KB.
  - All lobby-only chunks: at most **+150 KB**, so ≤ 400 KB.
- **Images.** The `public/` screenshots must shrink from ~8 MB to ≤ 150 KB each.
- **New dependencies.** Only `postprocessing@6.37.8` (peer `three >=0.157 <0.175`) and `vitest@2.1.9`. Do not use `gsap`, `framer-motion` or drei.
- **Motion.** Keep it subtle: camera roll ≤ 1.5°, landing dip ≤ 0.08 m, FOV kick ≤ 1.2°. Every camera effect and every UI animation is off or shortened under `prefers-reduced-motion`.
- **Sound.** All sound stays synthesised in `src/game/sound.ts`. No audio files.
- **Don't break anything existing.** No changes to `server/` or the socket protocol. Existing routes, legacy redirects and hotkeys 1–7, E/F, R, M, Enter/T and Esc keep working.
- **No allocations per frame.** No `new`, array spreads or closures inside `useFrame` or `collide`.
- **Dispose everything.** Every texture and material created outside JSX is disposed when replaced and on unmount.
- **How things are tested.**
  - Pure logic: unit-tested with vitest (`npm test`).
  - React and three.js components: verified in the browser via the `?debug` overlay and the task's manual checklist.
- **Gate before every commit.** All four of these pass:
  - `npx tsc -p tsconfig.app.json --noEmit`
  - `npx eslint src/game src/App.tsx vite.config.ts`
  - `npm test`
  - `npm run build`

## Review Focus

1. **Pointer lock lost mid-action** (Esc while aiming down sights, firing or inspecting). Aiming releases, the FOV returns to 78, firing stops and inspect cancels. A reload in progress carries on. Covered by `WeaponAnimator.release()` tests (Task 9) and the Player wiring check (Task 9 manual).
2. **Long frames** (tab hidden for minutes, then back; a GC pause). Springs, particles and the camera stay finite and calm, and Auto quality does not step down because of the spike. Covered by tests in Tasks 1, 4, 9 and 10.
3. **Switching themes over and over**, including while a panel is open or a bot is dissolving. Colours update in place and `renderer.info.memory` textures and geometries stay flat. Covered by the Task 5 manual check using the overlay.
4. **Resizing the window or changing DPR** (dragging between a Retina and an external monitor). The composer follows the new size and DPR, with no stretched or blurry frame. Covered by the Task 6 manual check.
5. **Leaving the lobby and coming back** (main menu → Play, twice). Nothing doubles up: listeners, sounds, sockets. The composer and PMREM are disposed, and Auto restarts at medium while the saved setting is kept. Covered by the `resetQuality` test (Task 4) and the Task 15 sweep.

---

## File map

| File | Responsibility |
| --- | --- |
| `vitest.config.ts` (new) | node env, `src/**/*.test.ts` |
| `src/game/anim/spring.ts` (new) | `damp`, `Spring1`, `stepSpring` |
| `src/game/anim/weapon.ts` (new) | `WeaponAnimator`: recoil, sway, bob, ADS, draw, reload, inspect poses |
| `src/game/anim/camera.ts` (new) | `CameraFeel`: landing dip, strafe roll, FOV kick, bob |
| `src/game/anim/walk.ts` (new) | `walkPose` for remote avatars |
| `src/game/fx/particles.ts` (new) | `ParticlePool` integrator (typed arrays) |
| `src/game/fx/ShotFx.tsx` (new) | instanced sparks, casings, smoke; registers `runtime.fx` |
| `src/game/botBrain.ts` (new) | bot HP / phase state machine |
| `src/game/Bot.tsx` (new) | bot rendering, flinch, dissolve (moved out of World.tsx) |
| `src/game/quality.ts` (new) | tiers, `TierController`, quality store |
| `src/game/PerfOverlay.tsx` (new) | `FrameMonitor` (in Canvas) and `PerfOverlay` (DOM, `?debug`) |
| `src/game/Renderer.tsx` (new) | `RenderPipeline`: composer, freeze, warm-up, resize |
| `src/game/environment.tsx` (new) | `SceneEnvironment`: PMREM reflections |
| `src/game/Atmosphere.tsx` (new) | dust motes, light cones, `ContactShadow` |
| `src/game/shaders.ts` (new) | `shaderTime`, hologram material, screen effect, dissolve patch |
| `src/game/raycast.ts` (new) | `collectTargets`, `castFirst` |
| `src/game/disposable.ts` (new) | `useDisposable` hook |
| `src/game/preload.ts` (new) | `loadLobby` shared by App and menu |
| existing `src/game/*` | modified as listed per task |

---

### Task 1: Test harness and spring helpers

**Files:**
- Create: `vitest.config.ts`, `src/game/anim/spring.ts`, `src/game/anim/spring.test.ts`
- Modify: `package.json` (devDep `vitest@2.1.9`, script `"test": "vitest run"`)

**Interfaces:**
- Produces:
  - `damp(current: number, target: number, lambda: number, dt: number): number`. This is exponential smoothing: `current + (target - current) * (1 - Math.exp(-lambda * dt))`.
  - `interface Spring1 { value: number; velocity: number }`
  - `createSpring(value = 0): Spring1`
  - `stepSpring(s: Spring1, target: number, stiffness: number, damping: number, dt: number): number`. It mutates `s` and returns `s.value`.
  - `MAX_DT = 0.1`

- [ ] **Step 1:** `npm i -D vitest@2.1.9`. Add the `test` script. Create `vitest.config.ts` with `test: { environment: "node", include: ["src/**/*.test.ts"] }` and the `@` alias, matching `vite.config.ts`.
- [ ] **Step 2: Write failing tests** in `spring.test.ts`:
  - `damp converges`: `damp(0, 1, 10, 1)` > 0.9999.
  - `damp is frame-rate independent`: ten steps of `dt = 0.01` equal one step of `0.1` within 1e-9.
  - `spring settles`: `createSpring(0)`, 120 steps of `1/120` toward 1 with `stiffness 170, damping 26` → `|value - 1| < 0.01` and `|velocity| < 0.05`.
  - `spring is stable at large dt` (Review Focus 2): one `stepSpring(s, 1, 400, 20, 5)` gives a finite value with `|value| < 2`.
  - `spring overshoots when underdamped`: `stiffness 300, damping 8`, the max value over 1 s is > 1.05.
- [ ] **Step 3:** `npm test` → FAIL (module not found).
- [ ] **Step 4: Implement.** `stepSpring` clamps `dt` to `MAX_DT`, then substeps at ≤ 1/240 s using semi-implicit Euler: `v += (k*(target-x) - d*v)*h; x += v*h`.
- [ ] **Step 5:** `npm test` → PASS. Run the gate.
- [ ] **Step 6: Commit** `chore: add vitest and spring helpers`

### Task 2: Images to WebP, bundle split, lobby prefetch

**Files:**
- Create: `public/*.webp` (10 files), `src/game/preload.ts`, `src/game/assets.test.ts`
- Modify:
  - `src/game/data.ts`: `PROJECTS[].image` → `.webp`
  - `src/game/MainMenu.tsx`, `src/game/World.tsx`, `src/game/Panels.tsx`: `/profile.jpeg` → `/profile.webp` in-app
  - `src/App.tsx`, `vite.config.ts`
- Delete: `public/*.png` screenshots, after the WebP versions are verified. **Keep** `public/profile.jpeg`, because `index.html` og/twitter tags use it.

**Interfaces:**
- Produces: `loadLobby: () => Promise<typeof import("./Lobby")>` in `src/game/preload.ts`. `App.tsx` uses `lazy(loadLobby)`.

- [ ] **Step 1: Write a failing test** in `src/game/assets.test.ts`. For every `PROJECTS[i].image`:
  - it ends with `.webp`,
  - `fs.existsSync("public" + image)` is true,
  - `fs.statSync(...).size <= 150_000`.

  Also check `public/profile.webp` exists and is ≤ 150 KB.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Convert.** In the scratchpad, `npm i --prefix <scratch>/imgtool sharp@0.33.5`. Then run a node script that converts each `public/*.png` and `public/profile.jpeg` to WebP with `resize({ width: 1280, withoutEnlargement: true })` and `webp({ quality: 78 })`, writing to `public/<name>.webp`. Re-run at quality 70 for any file still over 150 KB. Update the paths in `data.ts` and the in-app `/profile.jpeg` references, then delete the PNGs.
- [ ] **Step 4:** Create `preload.ts`. In `MainMenu.tsx`, call `loadLobby()` on Play `onMouseEnter`/`onFocus` (once, ignoring rejections) and at the start of `play()`.
- [ ] **Step 5: Split chunks.** In `vite.config.ts` set `build.rollupOptions.output.manualChunks(id)`:
  - `node_modules/three/` → `"three"`
  - `node_modules/@react-three/` → `"r3f"`
  - `node_modules/postprocessing/` → `"postfx"`

  Set `chunkSizeWarningLimit: 700`.
- [ ] **Step 6: Verify.** `npm test` → PASS. In `npm run build` output, `three-*.js` is a separate chunk and the menu `index-*.js` gzip is ≤ 99 KB. `du -ch public/*.webp | tail -1` < 1.5 MB.
- [ ] **Step 7: Commit** `perf: webp screenshots, split three into its own chunk, prefetch lobby`

### Task 3: Hot paths and known bugs

**Files:**
- Create: `src/game/raycast.ts`, `src/game/layout.test.ts`, `src/game/raycast.test.ts`, `src/game/store.test.ts`
- Modify: `src/game/layout.ts` (`collide`), `src/game/store.ts`, `src/game/Player.tsx`, `src/game/World.tsx`, `src/game/Hud.tsx` (minimap), `src/game/Avatars.tsx`

**Interfaces:**
- Produces:
  - `collectTargets(root: THREE.Object3D): THREE.Mesh[]`. Every `Mesh` under `root`, including invisible ones that carry `userData.interact`. Excludes everything else with `visible === false`.
  - `castFirst(raycaster: THREE.Raycaster, targets: THREE.Object3D[], skipPassThrough: boolean): THREE.Intersection | undefined`. Non-recursive `intersectObjects(targets, false, reusableArray)`. When `skipPassThrough` is set, it skips hits whose ancestor has `userData.passThrough`.
  - `runtime.targets: THREE.Mesh[]`, filled by `World` in `useEffect` after mount.
  - `game.reset()` now also clears pending kill-feed timers.

- [ ] **Step 1: Write failing tests.** These pin today's behaviour before the refactor, plus the timer bug.
  - `layout.test.ts`:
    - `collide clamps to room`: `collide(100, 0, 0.42).x === ROOM.halfX - 0.42`.
    - `collide pushes out of crate`: a point at a crate's centre ends ≥ `r` outside its box.
    - `collide pushes out of hologram circle`: `(HOLOGRAM.x + 0.1, HOLOGRAM.z)` ends at distance `HOLOGRAM.r + r` within 1e-6.
    - `collide pushes out of live bots only`: register a fake bot in `runtime.bots` at (5, 5) alive vs dead and compare.
  - `raycast.test.ts`: build a `Group` with a visible mesh, an invisible interact mesh and an invisible plain mesh. `collectTargets` returns 2. `castFirst` with `skipPassThrough` skips a `passThrough` box in front of a plain box.
  - `store.test.ts` (vitest fake timers): `pushKill("BOT_01", false)` then `game.reset()`, then `vi.advanceTimersByTime(6000)`. Expect `game.get().feed` is `[]` and `kills === 0`.
- [ ] **Step 2:** `npm test`. The collide tests PASS (they pin current behaviour) and the raycast and store tests FAIL.
- [ ] **Step 3: Implement.**
  - `collide`: iterate `BOXES` and `CIRCLES`, then `runtime.bots`, with no array copies. Replace `exits`/`Math.min(...exits)` with four scalar comparisons.
  - `store.ts`: track feed timers in a `Set<ReturnType<typeof setTimeout>>` and clear them in `reset`.
  - `raycast.ts`: as specified above.
  - `Player.tsx`: shots use `castFirst(raycaster, runtime.targets, true)` and the prompt uses `castFirst(raycaster, runtime.targets, false)`.
  - Minimap view cone: `globalAlpha = 0.22` with a plain `fillStyle = theme.alt` instead of `color-mix()`.
  - `Avatars.tsx`: key avatars by `id` only and pass `rev` as a prop, so a profile change redraws the plate without remounting (no position snap).
- [ ] **Step 4:** `npm test` → all PASS. Run the gate.
- [ ] **Step 5: Manual check.** In `npm run dev` + `/play`, shooting bots, the hologram (bullets pass through) and walls all behave as before, and E prompts still appear.
- [ ] **Step 6: Commit** `fix: allocation-free collide, flat raycast targets, minimap colour, feed timers`

### Task 4: Adaptive quality and the debug overlay

**Files:**
- Create: `src/game/quality.ts`, `src/game/quality.test.ts`, `src/game/PerfOverlay.tsx`
- Modify: `src/game/Lobby.tsx` (mount `FrameMonitor` in Canvas and `PerfOverlay` in DOM, `resetQuality()` on unmount), `src/game/Hud.tsx` (PauseMenu "Graphics" row: Auto / High / Medium / Low chips), `src/game/device.ts`, `src/game/store.ts`

**Interfaces:**
- Produces in `quality.ts`:
  - `type Tier = "low" | "medium" | "high"`, `type QualitySetting = "auto" | Tier`
  - `TIER_SETTINGS: Record<Tier, TierSettings>`, where `TierSettings = { dprCap: number; bloom: boolean; bloomScale: number; grain: boolean; dust: boolean; lightCones: boolean; sparks: number; envIntensity: number }`. Values:

    | Tier | dprCap | bloom | bloomScale | grain | dust | lightCones | sparks | envIntensity |
    | --- | --- | --- | --- | --- | --- | --- | --- | --- |
    | low | 1 | false | 0 | false | false | false | 8 | 0.6 |
    | medium | 1.25 | true | 0.5 | true | true | false | 16 | 0.8 |
    | high | 1.75 | true | 1 | true | true | true | 24 | 1 |

    SMAA and vignette are on in every tier.
  - `class TierController { tier: Tier; ceiling: Tier; constructor(start?: Tier); sample(frameMs: number, nowS: number): Tier | null }`
  - `getQuality(): { setting: QualitySetting; tier: Tier }`, `useQuality(): { setting; tier }`, `setQualitySetting(s: QualitySetting): void` (persisted under `sm-quality`), `reportFrame(frameMs: number, nowS: number): void` (no-op unless setting is `"auto"`), `resetQuality(): void`
- Produces in `device.ts`: `prefersReducedMotion(): boolean` (live `matchMedia`, cached and updated on `change`).
- Produces in `store.ts`: `runtime.perf = { fps: 0, frameMs: 0, calls: 0, textures: 0, geometries: 0 }`.

- [ ] **Step 1: Write failing tests** in `quality.test.ts`:
  - `starts at medium`.
  - `steps down after a slow window`: 2.1 s of 25 ms frames → `sample` returns `"low"` once.
  - `steps up after sustained headroom`: 5.1 s of 14 ms frames from medium → `"high"`.
  - `never returns to a tier it fell from`: from high, 2.1 s at 25 ms → medium; then 10 s at 14 ms → stays medium (ceiling lowered).
  - `cooldown`: no second change within 3 s of a change.
  - `ignores spikes` (Review Focus 2): 30 frames of 5000 ms interleaved with 16 ms frames → no change.
  - `manual setting pins tier`: `setQualitySetting("low")` then `reportFrame` of fast frames → `getQuality().tier === "low"`.
  - `resetQuality restarts auto at medium but keeps the setting` (Review Focus 5).
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement `quality.ts`.**
  - Frames > 250 ms are ignored.
  - The window is the last 2 s of frames.
  - Step down when window avg > 20 ms. Step up when avg < 17.2 ms continuously for 5 s and `tier < ceiling`.
  - On step down, set `ceiling` to the new tier. There's a 3 s cooldown after any change.
- [ ] **Step 4: Implement `PerfOverlay.tsx`.**
  - `FrameMonitor` uses `useFrame` priority 0. It calls `reportFrame(dt*1000, clock.elapsedTime)`, applies `setDpr(Math.min(window.devicePixelRatio, TIER_SETTINGS[tier].dprCap))` when the tier changes, and fills `runtime.perf` from `gl.info` every 0.5 s.
  - `PerfOverlay` renders only when `new URLSearchParams(location.search).has("debug")`. It shows FPS, frame ms, tier/setting, draw calls, textures and geometries, refreshing at 2 Hz via `setInterval`.
- [ ] **Step 5:** `npm test` → PASS. Run the gate.
- [ ] **Step 6: Manual check.** At `/play?debug` the overlay shows numbers. The pause-menu Graphics chips switch the tier, and the setting survives a reload.
- [ ] **Step 7: Commit** `feat: adaptive quality tiers with debug overlay`

### Task 5: Theme switch in place, dispose everything

**Files:**
- Create: `src/game/disposable.ts`
- Modify: `src/game/Lobby.tsx` (remove `key={theme.id}` on `World`), `src/game/World.tsx`, `src/game/Gun.tsx`, `src/game/Avatars.tsx`, `src/game/Effects.tsx`

**Interfaces:**
- Produces: `useDisposable<T extends { dispose(): void }>(factory: () => T, deps: DependencyList): T`. It is a `useMemo` plus an effect that disposes the previous value when deps change and on unmount.
- Consumes: `useAgentTheme()` from `theme.ts`, replacing `getAgentTheme as T` in World.

- [ ] **Step 1: Read the theme in every World part.** Each one calls `const theme = useAgentTheme()` and passes `theme.accent`/`theme.alt` as JSX `color`/`emissive` props, so R3F updates the materials in place. This covers lights, floor markings, the spawn ring, gallery accent bars, trophies, the hologram ring/wireframe, the terminal bar and bot shadows.
- [ ] **Step 2: Rebuild themed textures through `useDisposable` with `[theme]` deps.** These are the gallery sign and plaques, the hologram tag and glow (glow uses `theme.alt` instead of hard-coded teal), the terminal screen and the career/ranked boards.
- [ ] **Step 3: Make every other `useMemo` texture or material go through `useDisposable`.** This covers:
  - the floor and wall textures and the spawn sign,
  - Arsenal plates and the trophies sign,
  - `stripMat`/`lightMat`, crate materials and bot `bodyMat`,
  - the `GunModel` `accentMat`,
  - the Viewmodel flash texture,
  - the decal and spark textures in `Effects.tsx`,
  - avatar plate and materials.

  Also give the module-level `metal`/`polymer`/`dark` materials in `Gun.tsx` a `disposeGunMaterials()` that `Lobby` calls on unmount.
- [ ] **Step 4:** Run the gate.
- [ ] **Step 5: Manual check** (Review Focus 3). At `/play?debug`:
  1. Note the textures and geometries counts.
  2. Switch theme 10 times from the pause menu, then open a panel and switch 5 more times.
  3. Check that all signs and lights recolour, the world never flashes or reloads, and the counts return to the noted values.
  4. Leave to the menu and re-enter, and check the counts are the same as on the first entry.
- [ ] **Step 6: Commit** `fix: recolour lobby in place on theme change and dispose GPU resources`

### Task 6: Post-processing render pipeline

**Files:**
- Create: `src/game/Renderer.tsx`
- Modify: `package.json` (`postprocessing@6.37.8`), `src/game/Gun.tsx` (Viewmodel stops rendering and exposes its scene), `src/game/Lobby.tsx`, `src/game/store.ts`, `src/game/Effects.tsx`

**Interfaces:**
- Consumes: `useQuality`, `TIER_SETTINGS` (Task 4).
- Produces:
  - `runtime.gunScene: THREE.Scene | null`, set by Viewmodel.
  - `RenderPipeline({ onReady }: { onReady: () => void })`. It owns the render loop (`useFrame` priority 1) and calls `onReady` once shaders are compiled.
  - Objects that start hidden but must be pre-compiled set `userData.warm = true`.
  - `shaderTime: { value: number }`, exported from `src/game/shaders.ts` (created here as a one-line module) and advanced by `RenderPipeline` each frame.

- [ ] **Step 1:** `npm i postprocessing@6.37.8`. In `Lobby`, make these Canvas changes:
  - `gl={{ antialias: false, stencil: false, powerPreference: "high-performance" }}`
  - `onCreated` sets `gl.toneMapping = THREE.NoToneMapping`, because tone mapping moves into the effect chain.
  - Replace `<Ready>` with `<RenderPipeline onReady={...}>`.
- [ ] **Step 2: Build the composer in `RenderPipeline`, rebuilding it when the tier changes and disposing the old one.**
  - `new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType })`
  - `RenderPass(scene, camera)`
  - `ClearPass(false, true, false)`
  - `RenderPass(gunScene, camera)` with `clear = false` and `ignoreBackground = true`
  - `EffectPass(camera, ...effects)`. The effects, in this order:
    - `BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.85, intensity: 0.9, resolutionScale: bloomScale })`, only if `bloom`.
    - `ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })`
    - `VignetteEffect({ darkness: 0.45, offset: 0.3 })`
    - `NoiseEffect({ blendFunction: BlendFunction.OVERLAY })` with `blendMode.opacity.value = 0.06`, only if `grain`.
    - `SMAAEffect()`
- [ ] **Step 3: Render loop.**
  - Each frame: advance `shaderTime.value`, then `composer.render(dt)`.
  - **Freeze:** when `game.get().panel` is set, render one more frame after it opens, then skip `composer.render`. Resume when it closes. The pause screen is *not* frozen.
  - **Resize:** `useThree` `size`/`viewportDpr` changes call `composer.setSize(size.width, size.height)` (Review Focus 4).
- [ ] **Step 4: Warm-up.**
  - On first frame, traverse `scene` and `gunScene`. Temporarily set `visible = true` on objects with `userData.warm`, then `await gl.compileAsync(scene, camera)` and `gl.compileAsync(gunScene, camera)`.
  - Restore visibility, render one frame, then call `onReady`.
  - Mark the muzzle flash (`Gun.tsx`) and the decals, sparks and tracers (`Effects.tsx`) with `userData.warm`.
  - Ambient occlusion is skipped, as the spec allows. Contact shadows (Task 7) handle grounding.
- [ ] **Step 5: Measure.** Run the gate. In `npm run build` output, the lobby-only chunks (Lobby + three + r3f + postfx) total ≤ 400 KB gzip. If over, drop `NoiseEffect` first, then switch `SMAAEffect` to `FXAAEffect`.
- [ ] **Step 6: Manual check.**
  - Light strips, screens and the hologram glow.
  - The gun never clips into walls.
  - The first shot after load doesn't hitch.
  - With a panel open, the overlay's draw calls stop changing.
  - Resize the window and drag it to another monitor: no stretch or blur (Review Focus 4).
  - All three tiers render correctly.
- [ ] **Step 7: Commit** `feat: post-processing pipeline with bloom, SMAA, tone mapping, freeze under panels`

### Task 7: Reflections, surfaces, grounding, atmosphere

**Files:**
- Create: `src/game/environment.tsx`, `src/game/Atmosphere.tsx`
- Modify: `src/game/textures.ts`, `src/game/World.tsx`, `src/game/Lobby.tsx`

**Interfaces:**
- Produces:
  - `SceneEnvironment()`: PMREM from `RoomEnvironment` (`three/examples/jsm/environments/RoomEnvironment.js`), `sigma 0.04`. Sets `scene.environment` and `scene.environmentIntensity = TIER_SETTINGS[tier].envIntensity`, and disposes the PMREM target on unmount.
  - `concreteMaps(): { map: CanvasTexture; normalMap: CanvasTexture; roughnessMap: CanvasTexture }`. 512², tileable. The normal map is derived from a height-noise canvas via Sobel.
  - `panelMaps(): { normalMap: CanvasTexture; roughnessMap: CanvasTexture }` for walls (panel seams + grime).
  - `ContactShadow({ x, z, radius, opacity = 0.55, y = 0.005 })`: a flat quad with a shared dark radial texture, `depthWrite: false`, `raycast={() => null}`.
  - `Atmosphere()`: dust is one `THREE.Points`, 600 motes in the room volume, drifting in the vertex shader via `shaderTime`, mounted only when `dust`. Light cones are 12 additive cone meshes under the ceiling bars, only when `lightCones`.

- [ ] **Step 1: Surfaces.**
  - Floor: `meshStandardMaterial` with `concreteMaps`, `roughness 1` (driven by the map, range ~0.35–0.9), `metalness 0.05`, repeat 6×6.
  - Walls: `panelMaps`.
  - Metals (rail, gun, trophy pedestals) get `envMapIntensity` 1.
- [ ] **Step 2: Contact shadows.** Under every crate, the 4 pillars, each trophy pedestal, the terminal, the hologram base and the weapon table. Bots and avatars get theirs in Tasks 8 and 12.
- [ ] **Step 3:** Mount `SceneEnvironment` and `Atmosphere` in `Lobby`'s Suspense.
- [ ] **Step 4:** Run the gate. Check the lobby budget is still ≤ 400 KB.
- [ ] **Step 5: Manual check.**
  - At high, medium and low: the floor shows broken-up highlights under the lights and metals reflect.
  - Dust is visible on medium and high and absent on low.
  - Overlay FPS on your Mac at medium is ≥ 60 with Chrome CPU 4× throttling. Record the number in the commit message.
- [ ] **Step 6: Commit** `feat: environment reflections, PBR surfaces, contact shadows, dust`

### Task 8: Hologram and screen shaders, bot reactions and dissolve

**Files:**
- Create: `src/game/botBrain.ts`, `src/game/botBrain.test.ts`, `src/game/Bot.tsx`
- Modify: `src/game/shaders.ts`, `src/game/World.tsx` (remove `Bot`, render `<Bot>` from `Bot.tsx`, apply shaders), `src/game/store.ts` (`BotHandle.damage` signature), `src/game/Player.tsx`

**Interfaces:**
- Produces in `botBrain.ts`:
  - `type BotPhase = "alive" | "dying" | "dead" | "spawning"`
  - `BOT_TIMINGS = { dying: 0.6, respawnAfter: 2.2, spawning: 0.5 }`
  - `interface BotBrain`:
    - `hp: number`, `phase: BotPhase`, `t: number` (seconds in phase)
    - `flinchX: number`, `flinchZ: number`, `headSnap: number`
    - `damage(amount: number, head: boolean, dirX: number, dirZ: number): { killed: boolean } | null`
    - `update(dt: number): void`
    - `get dissolve(): number`: 0 while alive, 0→1 while dying, 1 while dead, 1→0 while spawning.
  - `createBotBrain(): BotBrain`
- Changes in `store.ts`: `BotHandle.damage(amount, head, dirX, dirZ)`. `Player` passes the normalized shot direction's x and z.
- Produces in `shaders.ts`:
  - `createHologramMaterial(map: THREE.Texture, color: THREE.ColorRepresentation): THREE.ShaderMaterial`. Uniforms `uMap`, `uColor`, `uTime` (= `shaderTime`), `uGlitch`. Has a fresnel-style edge glow, scanlines at ~120 lines/unit scrolling up, a 0.94–1.0 flicker, and a horizontal slice offset when `uGlitch > 0`. The component pulses `uGlitch` for 0.15 s at a random 3–7 s interval.
  - `applyScreenEffect(mat: THREE.MeshBasicMaterial): void`. `onBeforeCompile` multiplies the output by a scanline term `0.92 + 0.08*sin(vUv.y*800.0)` and a slow refresh band. It shares `shaderTime`, and sets `customProgramCacheKey` so all screens share one program.
  - `applyDissolve(mat: THREE.MeshStandardMaterial, uniforms: { uProgress: { value: number }; uEdge: { value: THREE.Color } }): void`. `onBeforeCompile` adds 3D value noise on world position. It discards when `noise < uProgress`, and adds emissive `uEdge * 3.0` within a 0.06 band above the cut.

- [ ] **Step 1: Write failing tests** in `botBrain.test.ts`:
  - `body shots kill in 3`: 40 damage ×3 → the third returns `{ killed: true }`, phase `dying`.
  - `headshot kills in 1`.
  - `dead bots ignore damage`: returns `null`.
  - `dissolve timeline`: after a kill, `update(0.3)` → dissolve ≈ 0.5. At `0.6`, phase `dead`. At total `2.2`, `spawning`. Then `update(0.5)` → `alive`, `hp === 100`, dissolve 0.
  - `flinch points away from the shooter`: `damage(40, false, 0, -1)` → `flinchZ < 0`, and it decays to `|flinchZ| < 0.01` after `update(0.5)`.
  - `huge dt is safe`: `update(10)` from `dying` lands in a valid phase with finite values.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement `botBrain.ts`.** Flinch and head-snap are springs from Task 1.
- [ ] **Step 4: Implement `Bot.tsx`.**
  - Movement is as today, paused unless `alive`.
  - Pivot rotation: x from `flinchZ`, z from `flinchX`, head tilt from `headSnap`.
  - Collapse uses `rotation.x = -dissolve * 0.5π * 0.95` while `dying`.
  - Body materials get `applyDissolve` with `uEdge` = theme accent. Hide the mesh when `phase === "dead"`.
  - Add a `ContactShadow` (radius 0.55) that fades with the dissolve.
  - `handle.alive` mirrors `phase === "alive"`, so collisions and the minimap match.
- [ ] **Step 5: Wire the shaders.** Use `createHologramMaterial` on the hologram portrait. Call `applyScreenEffect` on the terminal screen, the career/ranked boards and the gallery plaques (not the screenshots).
- [ ] **Step 6:** `npm test` → PASS. Run the gate.
- [ ] **Step 7: Manual check.**
  - Bots flinch away from the shooter and snap back on headshots.
  - Kills dissolve with a glowing theme-coloured edge and bots respawn materialising in.
  - The hologram scanlines, flicker and occasional glitch show, and the screens have subtle scanlines.
  - No hitch on the first kill.
- [ ] **Step 8: Commit** `feat: hologram and screen shaders, bot flinch and dissolve death`

### Task 9: Weapon animation, ADS, inspect

**Files:**
- Create: `src/game/anim/weapon.ts`, `src/game/anim/weapon.test.ts`
- Modify: `src/game/Gun.tsx` (`GunModel` gets separate magazine and bolt parts; Viewmodel applies `WeaponPose`), `src/game/Player.tsx`, `src/game/store.ts` (`RELOAD_S` moved here; `runtime.weapon`; `runtime.look`; remove `runtime.gun`), `src/game/sound.ts`, `src/game/Hud.tsx` (crosshair hidden while ADS; PauseMenu controls list adds `Right mouse · Aim` and `V · Inspect`)

**Interfaces:**
- Consumes: `stepSpring`, `damp` (Task 1).
- Produces:
  - `RELOAD_S = 1.9` (store.ts). The timeline is aligned to the existing `sound.reload()` cues at 0, 0.85, 1.45 and 1.56 s.
  - `interface WeaponInput { dt: number; speed01: number; grounded: boolean; lookDX: number; lookDY: number; ads: boolean; reduced: boolean }`
  - `interface WeaponPose { px: number; py: number; pz: number; rx: number; ry: number; rz: number; magAttached: boolean; magDrop: number; magFade: number; bolt: number; flash: number; adsT: number }`
    - `magDrop`: metres below the seat, used while detached.
    - `magFade`: 1→0 for the dropped mag.
    - `bolt`: 0..1.
    - `flash`: 0..1.
    - `adsT`: 0..1.
  - `class WeaponAnimator`:
    - `readonly state: "idle" | "draw" | "reload" | "inspect"`
    - `fire(): void`, `startReload(): void`, `startInspect(): boolean`, `draw(): void`
    - `release(): void`: clears ADS and inspect, keeps a running reload.
    - `update(input: WeaponInput): WeaponPose`
    - Rest pose `REST = { px: 0.19, py: -0.18, pz: -0.52 }`. ADS pose `{ px: 0, py: -0.115, pz: -0.38 }`.
  - `runtime.weapon: WeaponAnimator`, `runtime.look: { dx: number; dy: number }`. Player accumulates mouse deltas into `runtime.look`, and Viewmodel consumes and zeroes them each frame.
  - `sound.inspect(): void`, `sound.ads(on: boolean): void`. Both are short synth cues.

- [ ] **Step 1: Write failing tests** in `weapon.test.ts`. Step `update` at 1/120 s with `speed01 0`, `grounded true`, no look:
  - `reload: mag detaches at 0.15s and seats at 0.85s`: `magAttached` is true at 0.1, false at 0.2, true at 0.9. `magDrop` grows while detached and `magFade` reaches 0 by 0.6.
  - `reload: bolt peaks near 1.45s`: max `bolt` in [1.35, 1.6] ≥ 0.9, and `bolt === 0` at 1.0 and at 1.9.
  - `reload ends at RELOAD_S`: `state === "idle"` at 1.95.
  - `recoil settles`: 10 `fire()` calls at 0.1 s spacing, then 0.5 s idle → `|pz - REST.pz| < 0.002` and `|rx| < 0.002`.
  - `ads centres the gun`: `ads: true` for 0.4 s → `adsT > 0.95` and `|px| < 0.01`.
  - `ads reduces sway`: the same `lookDX = 40` for 0.1 s gives a peak `|ry|` with ADS ≤ 0.4 × without.
  - `draw starts low and settles`: `draw()` → first pose `py < REST.py - 0.1`, and `|py - REST.py| < 0.003` at 0.5 s.
  - `inspect refused while reloading`, and `fire cancels inspect`.
  - `release clears ads and inspect but keeps reload` (Review Focus 1).
  - `reduced motion disables bob`: `speed01 1` with `reduced: true` gives the same `py` as `speed01 0`.
  - `huge dt is finite` (Review Focus 2).
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement `weapon.ts`.**
  - Recoil: per `fire()`, an impulse into `pz` (+0.055 hip, +0.02 ADS) and `rx` (+0.09 hip, +0.035 ADS) springs, `stiffness 220`, `damping 24`.
  - Sway: springs toward `-lookDX*0.00035` and `lookDY*0.00025`, clamped like today, ×0.35 under ADS.
  - Bob: from an internal phase advanced by `speed01`, amplitude 0.014 (×0.3 ADS, 0 when `reduced`).
  - Reload: a keyframed curve over `RELOAD_S` (tilt `rz` 0.4, `rx` 0.55, dip 0.13 as today, plus the stages above).
  - Inspect: 2.2 s. Roll the gun to show its left side, hold, flip to the right side, return.
  - Draw: 0.45 s from 0.25 m below with a 0.6 rad pitch.
- [ ] **Step 4: Wire it up.**
  - `GunModel`: split the magazine (the `dark` box at `[0, -0.13, -0.07]`) into its own group with `magRef`, and add a thin bolt box with `boltRef` on the right side.
  - Viewmodel applies the pose and renders a second "dropped mag" clone that falls by `magDrop` and fades by `magFade`.
  - Player:
    - Right mouse (`button 2`) sets `ads` while held. Add a `contextmenu` preventDefault on the canvas.
    - ADS lowers the camera fov to 58 via `damp` (λ 14).
    - Spread ×0.4 under ADS, mouse sensitivity × `fov/78`.
    - `V` calls `startInspect()`. The first lock after `sceneReady` and every return from a panel call `draw()`.
    - `onLockChange` to unlocked calls `runtime.weapon.release()` (Review Focus 1).
    - `startReload` calls `runtime.weapon.startReload()`.
- [ ] **Step 5:** `npm test` → PASS. Run the gate.
- [ ] **Step 6: Manual check.**
  - Spraying kicks and recovers smoothly.
  - Reload drops the mag in sync with the sounds.
  - V inspects, ADS zooms and centres, and the crosshair hides.
  - Press Esc while ADS and firing, then resume: FOV back to normal and not firing.
- [ ] **Step 7: Commit** `feat: spring-driven weapon animation with staged reload, ADS and inspect`

### Task 10: Shot effects

**Files:**
- Create: `src/game/fx/particles.ts`, `src/game/fx/particles.test.ts`, `src/game/fx/ShotFx.tsx`
- Modify: `src/game/Effects.tsx` (decal fade; muzzle-flash variants move to Viewmodel), `src/game/Gun.tsx` (4 flash textures picked at random per shot, light pulse), `src/game/Player.tsx`, `src/game/store.ts`, `src/game/sound.ts` (`casing(volume: number)`), `src/game/Lobby.tsx`

**Interfaces:**
- Produces:
  - `class ParticlePool`:
    - `constructor(capacity: number)`
    - public `Float32Array`s `px, py, pz, vx, vy, vz, age, life, size, spin`, and `alive: Uint8Array`
    - `spawn(x, y, z, vx, vy, vz, life, size?, spin?): number`: ring reuse, and it overwrites the oldest slot when full.
    - `step(dt: number, gravity: number, floorY: number | null, restitution: number, onBounce?: (i: number, speed: number) => void): void`: clamps dt to 0.1, and expires particles at `age >= life`.
  - `runtime.fx: { sparks(point: Vector3, normal: Vector3, color?: Color): void; casing(origin: Vector3, right: Vector3, up: Vector3): void; smoke(origin: Vector3): void } | null`
  - `sound.casing(volume: number): void`

- [ ] **Step 1: Write failing tests** in `particles.test.ts`:
  - `gravity`: spawn at y=1 with vy=0, step 0.1 with gravity -9.8 → `vy ≈ -0.98` and y < 1.
  - `floor bounce`: falling at vy=-3 onto `floorY 0` with restitution 0.4 → y ≥ 0, `vy ≈ +1.2`, and `onBounce` called once with speed ≈ 3.
  - `expiry`: life 0.2 → dead after 0.25 s total.
  - `ring reuse`: capacity 2 with 3 spawns → the third returns index 0.
  - `dt clamp` (Review Focus 2): `step(5, ...)` moves no more than `step(0.1, ...)`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement `particles.ts`.**
- [ ] **Step 4: Implement `ShotFx.tsx`.** Three `InstancedMesh`es, `frustumCulled = false`, `count` = number alive, `userData.warm`:
  - **Sparks:** additive, stretched along velocity. `TIER_SETTINGS[tier].sparks` per impact, life 0.12–0.25 s, speed 2–5 m/s in a cone around the normal, gravity -9.8.
  - **Casings:** a brass `meshStandardMaterial` (`#c9a24a`, metalness 0.9, roughness 0.35), small cylinders, 40 pool. Ejected right/up at 1.8–2.4 m/s with spin, restitution 0.35, `sound.casing` on bounces faster than 0.6 m/s, life 2.5 s with a fade in the last 0.5 s.
  - **Smoke:** soft billboards, 24 pool, rising at 0.3 m/s and growing. Spawned at the muzzle every 3rd shot after the 5th in a burst.
- [ ] **Step 5: Wire it up.**
  - `Player.fire` calls `runtime.fx?.casing(...)` from an ejection point 0.05 m right of the muzzle, calls `sparks` on world and bot hits (bot hits use the theme accent), and calls `smoke` per the rule above.
  - Decals: per-decal material opacity holds for 8 s, then fades over 2 s.
  - Muzzle flash: 4 radial variants at random, with rotation and a light pulse.
- [ ] **Step 6:** `npm test` → PASS. Run the gate.
- [ ] **Step 7: Manual check.**
  - Casings arc out, bounce and clink.
  - Sparks match the tier.
  - Bullet holes fade.
  - Overlay FPS stays ≥ 60 at medium while spraying a full magazine.
- [ ] **Step 8: Commit** `feat: pooled sparks, shell casings, smoke and fading bullet holes`

### Task 11: Camera feel and lobby intro

**Files:**
- Create: `src/game/anim/camera.ts`, `src/game/anim/camera.test.ts`
- Modify: `src/game/Player.tsx`, `src/game/Lobby.tsx`, `src/game/game.css`

**Interfaces:**
- Produces:
  - `class CameraFeel`:
    - `land(impactSpeed: number): void`
    - `fireKick(): void`
    - `intro(): void`: starts a 1.2 s settle from +0.35 m height and −0.12 rad pitch.
    - `update(i: { dt: number; side: number; speed01: number; grounded: boolean; reduced: boolean }): { dy: number; roll: number; pitch: number; fovKick: number }`
  - `runtime.cameraFeel: CameraFeel` (store.ts), so `Lobby` can call `intro()`.
  - `.vl-fadein` CSS overlay: black, fades opacity 1→0 over 0.9 s, removed on `animationend`.

- [ ] **Step 1: Write failing tests** in `camera.test.ts`:
  - `strafe right rolls`: `side 1` held 0.5 s → `-0.0262 ≤ roll < -0.01`.
  - `landing dips and recovers`: `land(8)` → min `dy` in [-0.08, -0.04], and `|dy| < 0.002` by 0.6 s.
  - `fire kick is tiny`: 10 `fireKick()` calls → `fovKick ≤ 1.2`.
  - `intro settles`: `intro()` → first `dy ≈ 0.35` and `pitch ≈ -0.12`, both `< 0.003` at 1.3 s.
  - `reduced motion`: all outputs 0 for strafe, land and fire, and intro is skipped.
  - `huge dt finite`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement `camera.ts`** with springs from Task 1.
- [ ] **Step 4: Wire it up in `Player`.**
  - Landing calls `land(-vy)` before zeroing.
  - `fire` calls `fireKick()`.
  - Camera: `position.y += dy`, `rotation.z = roll`, pitch adds `pitch`, `fov = base(78 or ADS) + fovKick`, then `updateProjectionMatrix()` only when fov changed by > 0.01.
  - Remove the old inline bob, since the weapon and camera bob now come from the animators.
  - `Lobby` shows `.vl-fadein` when `sceneReady` flips and calls `intro()` (via `runtime.cameraFeel`) at the same moment.
- [ ] **Step 5:** `npm test` → PASS. Run the gate.
- [ ] **Step 6: Manual check.**
  - The lobby fades in with a gentle camera settle behind the "Click to play" card.
  - Strafing tilts slightly and landing dips.
  - With macOS "Reduce motion" on, none of these happen.
- [ ] **Step 7: Commit** `feat: camera feel (landing, strafe roll, fire kick) and lobby intro`

### Task 12: Remote avatar walk cycle

**Files:**
- Create: `src/game/anim/walk.ts`, `src/game/anim/walk.test.ts`
- Modify: `src/game/Avatars.tsx`

**Interfaces:**
- Produces: `walkPose(phase: number, speed01: number): { legL: number; legR: number; armL: number; armR: number; bobY: number }` (radians and metres).

- [ ] **Step 1: Write failing tests:**
  - `idle is still`: `speed01 0` → all 0.
  - `legs oppose`: `legL === -legR`.
  - `arms oppose legs`: `armL` sign is the opposite of `legL`.
  - `amplitude caps`: `|leg| ≤ 0.6` and `|arm| ≤ 0.45` at `speed01 1`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement `walkPose`.**
- [ ] **Step 4: Rebuild `Avatar`.**
  - Body: torso capsule plus two leg capsules pivoting at the hip (y 0.85), two arm boxes pivoting at the shoulder (y 1.3), and the rifle attached to the right arm.
  - Speed comes from the eased position delta per frame, divided by 5.6 and clamped to 0..1. The phase advances by `speed * dt * 9`.
  - Add a `ContactShadow` (radius 0.5).
- [ ] **Step 5:** `npm test` → PASS. Run the gate.
- [ ] **Step 6: Manual check.** Run `cd server && npm start`, then open two browser windows on `/play`. The other player's legs and arms swing while they walk and stop when they stand still, and turning is smooth.
- [ ] **Step 7: Commit** `feat: procedural walk cycle for other visitors`

### Task 13: UI animation

**Files:**
- Modify: `src/game/game.css`, `src/game/MainMenu.tsx`, `src/game/Hud.tsx`, `src/game/Panels.tsx`, `src/game/Lobby.tsx`

**Interfaces:**
- Consumes: `prefersReducedMotion()` (Task 4), `.vl-fadein` (Task 11).
- Produces these CSS classes and custom properties (no JS animation library):
  - `.vl-stagger > *` with `--i` index: 40 ms steps, `translateY(12px)` + opacity.
  - `.vl-wipe`: a `clip-path` inset wipe, 0.35 s.
  - `.vl-tick`: ammo number, `scale 1.18 → 1` over 0.12 s, re-triggered by `key={ammo}`.

- [ ] **Step 1: Main menu intro.** The existing slab, rise and in-left animations become one staged sequence:
  1. background slabs
  2. ghost name
  3. portrait (scale 1.04→1 with a light sweep)
  4. kicker and name, letter-staggered
  5. nav items staggered
  6. side cards

  All 1.2 s total. The portrait parallax uses `requestAnimationFrame`-throttled transforms (one write per frame).
- [ ] **Step 2: Play transition.** The "Match found" band gets an accent sweep and a countdown bar over the existing `MATCH_FOUND_MS` (1700). The loading screen's bar shows real progress: fonts loaded → scene mounted → shaders compiled (`RenderPipeline.onReady`).
- [ ] **Step 3: Panels.** `.vl-panel` opens with `.vl-wipe`. Tab content uses `.vl-stagger`. Switching tabs cross-fades. Closing plays a 0.18 s reverse before unmount. `closePanel` waits for the reverse animation via a short `exiting` state.
- [ ] **Step 4: HUD.**
  - Ammo `.vl-tick` and a low-ammo pulse.
  - The kill banner slides in from the right with the accent sweep.
  - Hitmarker scale pop. Prompt slides in.
  - Minimap: skip its rAF draw while a panel is open.
- [ ] **Step 5: Reduced motion.** Extend the existing `@media (prefers-reduced-motion: reduce)` block in `game.css`: stagger and wipe become plain 0.15 s fades, the parallax is off, and the menu intro is instant. Animations use only `transform`, `opacity` and `clip-path`. Do not animate `width`, `top` or `left` (replace the `vl-grow` width animation with `transform: scaleX` and `transform-origin: left`).
- [ ] **Step 6:** Run the gate. Check the menu bundle is still ≤ 99 KB gzip.
- [ ] **Step 7: Manual check.**
  - Menu → Play → lobby → open/close every panel → `/browse` on a narrow (390 px) window.
  - Every animation is smooth. Chrome Performance panel shows no layout shifts during animations.
  - Reduced motion turns the motion off.
- [ ] **Step 8: Commit** `feat: staged menu intro, panel wipes, HUD motion, reduced-motion support`

### Task 14: Original names and copy

**Files:**
- Create: `src/game/theme.test.ts`
- Modify: `src/game/theme.ts`, `src/game/data.ts`, `src/game/Hud.tsx`, `src/game/Player.tsx` (comment), `src/game/textures.ts` (comment), `src/game/game.css` (comment), `README.md`, `index.html`

**Interfaces:**
- Produces in `theme.ts`:
  - `THEMES` with ids and names:

    | Old | New id | New name |
    | --- | --- | --- |
    | vandal | crimson | Crimson |
    | jett | glacier | Glacier |
    | viper | toxin | Toxin |
    | reyna | ultraviolet | Ultraviolet |
    | phoenix | ember | Ember |
    | sage | mint | Mint |

    Colours are unchanged.
  - `LEGACY_THEME_IDS: Record<string, string>` (old id → new id)
  - `resolveThemeId(stored: string | null): string`
- Produces in `data.ts`:
  - `RIFLE_NAME = "SM-25"`
  - `SKILL_LOADOUT` weapons:

    | Old | New |
    | --- | --- |
    | Vandal | SM-25 |
    | Phantom | Wraith |
    | Guardian | Sentinel |
    | Operator | Longshot |
    | Spectre | Viperfang |
    | Sheriff | Marshal |
  - `PROFILE.agentClass = "Full-Stack Specialist"`

- [ ] **Step 1: Write failing tests** in `theme.test.ts`:
  - `resolveThemeId("jett") === "glacier"`
  - `resolveThemeId("mint") === "mint"`
  - `resolveThemeId("nonsense")` and `resolveThemeId(null)` return `"crimson"`.
  - No `THEMES[].name` matches `/vandal|jett|viper|reyna|phoenix|sage/i`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement** the renames and `resolveThemeId`, used when reading localStorage, which writes back the new id. The HUD and kill feed use `RIFLE_NAME`.
- [ ] **Step 4: Copy.** In README, `index.html` meta tags and code comments, replace "Valorant-style"/"Valorant-inspired" with "tactical-shooter-style". Update the README theme list and add a "Graphics quality" and controls note (right mouse aims, V inspects, `?debug` overlay).
- [ ] **Step 5: Verify.** `grep -rniE "valorant|vandal|jett|reyna|phoenix|duelist|phantom|operator|spectre|sheriff|guardian" src README.md index.html` prints nothing, except the `LEGACY_THEME_IDS` keys and the regex in the test. `npm test` → PASS. Run the gate.
- [ ] **Step 6: Commit** `chore: original theme and weapon names`

### Task 15: Full sweep and measurements

**Files:**
- Modify: whatever the sweep finds. Each fix gets a regression test if it's pure logic.

- [ ] **Step 1: Run the full flow** at `/play?debug` with DevTools console open, at each of Auto/High/Medium/Low:
  1. menu → Play
  2. move, jump, walk, spray, reload mid-spray, inspect, ADS
  3. every station via E and via keys 1–7
  4. theme switch with a panel open
  5. chat open → Esc → Enter → send
  6. Esc during chat and during ADS
  7. window blur while firing
  8. resize the window
  9. menu → Play again (Review Focus 5: overlay counts equal the first entry, one ambience, one socket)
  10. `/browse/*` on a 390 px window
  11. legacy URLs `/about` and `/projects`

  Expected: zero console errors or warnings from `src/game`.
- [ ] **Step 2: Measure.** Record overlay FPS before (baseline commit `cda662b` in a scratch worktree, with a temporary FPS counter) and after, at each tier, on Shivam's Mac and with Chrome CPU 4× throttling. Also record `vite build` gzip sizes against the budgets.
- [ ] **Step 3:** Fix anything found, with the gate green.
- [ ] **Step 4: Commit** `fix: sweep findings` (only if there were changes). Report the measurements table to Shivam. Do not push.

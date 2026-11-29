# Lobby polish: realism, animation, performance, bug sweep

Date: 2026-11-29 · Branch: `main` (no feature branch, per Shivam)

## Intent

The portfolio is a first-person, tactical-shooter-style 3D lobby (React 18 + three.js via @react-three/fiber 8). Visitors walk around, shoot range bots, see other visitors live, and open portfolio sections by aiming at stations. Phones get the same content as pages under `/browse`.

Shivam wants the lobby taken to "another level": realistic-looking, much richer animation, no lag, no bugs. It should feel like a polished game, because the lobby is what people will remember about the portfolio. Same concept, same branch, upgraded in place.

## Goals

1. **Smooth everywhere.** Holds 60 fps at the automatic quality setting on a mid laptop with integrated graphics (Apple M1 Air, Intel Iris Xe class) at 1080p. Better hardware gets more effects, not a different game. *(Claude's call)* "60 fps" means a sustained average once Auto has settled, with no visible hitches. Auto starts at medium and steps up, so a weak machine never starts on a tier it can't hold. All shaders, including dissolve, hologram and effects, are compiled during the loading screen, so the first shot and the first bot death don't stutter.
2. **Looks realistic.** Lighting, reflections, glow and atmosphere that read as a real indoor range, not flat boxes.
3. **Animation at game quality.** Weapon, camera, bots, effects and UI all move with weight and follow-through.
4. **Bug-free.** Fix the known bugs below and sweep for others. No leaks, no console errors, no broken flows (pointer lock, chat, panels, theme switch, routing).
5. **Original look.** A tactical-shooter genre feel, without copying a specific game's names or look.

## Non-goals

- New portfolio content or copy changes (beyond renames in Goal 5).
- Changes to the multiplayer server (`server/`) or the network protocol.
- A 3D lobby on phones. `/browse` stays the phone experience (its UI animations do get the upgrade).
- Downloaded 3D models, baked lightmaps or a physics engine.

## Anti-goals (a failure even if it works)

- Frame rate drops below 60 fps on the reference laptop at auto quality.
- The download grows beyond budget. *(Claude's call)* Budgets are JS+CSS gzip, measured from `vite build`. The menu bundle (menu and `/browse`) grows by at most ~15 KB. Everything needed to reach a playable lobby grows by at most ~150 KB. Images are tracked separately and must shrink (see A).
- Motion that makes people queasy: head bob, tilt and shake stay subtle, and all of it switches off under `prefers-reduced-motion`.
- Breaking existing routes, legacy redirects, hotkeys, multiplayer or the `/browse` pages.

## Constraints

- Stack stays: React 18, TypeScript, Vite, three 0.169, @react-three/fiber 8, socket.io-client. New dependencies must be small and compatible (e.g. `postprocessing` 6.x). `gsap` and `framer-motion` are already installed but unused; using them is the builder's call.
- Sound stays synthesised with Web Audio (`sound.ts`). New sounds (mag out/in, casing clink, inspect) are synthesised too.
- Deploys to Vercel as today. Desktop targets: latest Chrome, Edge, Firefox, Safari.
- `Viewmodel` (Gun.tsx) currently owns the render loop (priority 1) and draws the world, clears depth, then draws the gun scene. Any post-processing must keep that two-pass setup so the gun never clips into walls.

## Approaches considered

1. **Upgrade the current scene in place (chosen).** Keep the procedural, box-built world. Add post-processing, environment reflections, procedural PBR detail, custom shaders, pooled particle effects and a spring-based animation system, plus adaptive quality and asset/perf fixes. Small download cost, no licensing risk, builds on code that works.
2. **Real 3D models and baked lighting.** Most realistic in screenshots, but several MB of assets (brings the lag back), depends on finding free-licence models, and risks looking like a copy of an existing game.
3. **Rebuild in a game engine (Babylon.js, PlayCanvas).** A full rewrite for little visible gain.

Shivam left the how to Claude. Option 1 was picked because it gets the biggest visual jump for the smallest download, and keeps everything that already works.

## Design

### A. Performance and loading

- **Images.** The nine project screenshots in `public/` total ~8 MB of PNG and are all uploaded as GPU textures in the lobby. Convert them to WebP at ≤1280 px wide (target ≤150 KB each). Point `data.ts` at the new files and use them in both the lobby and the panels. Do the same for `profile.jpeg`.
- **Code splitting.** The lobby chunk is 910 KB. Split three.js and the post-processing code into their own chunks. The menu should stay light, and the lobby chunk can be prefetched when the visitor hovers or focuses Play.
- **Adaptive quality.** Add a quality controller with three tiers (high / medium / low) plus a manual override in the pause menu (Auto / High / Medium / Low, saved in localStorage). In Auto it watches a rolling frame-time average and steps down when it drops below target, steps up when there is clear headroom, with hysteresis so it doesn't flip back and forth. Tiers control the pixel ratio, which post effects are on, bloom resolution, particle counts and the dust/atmosphere layer. Low tier still looks good: it is today's look plus the animation upgrades.
- **Hidden scene.** *(Claude's call)* Only the blurred station-panel overlay freezes the scene (render on demand or heavily throttled). Today a full-screen `backdrop-filter: blur` sits over a canvas that is still rendering at full speed. The pause / "Click to play" screen keeps rendering normally. It is mostly see-through, holds the theme picker and quality setting, and the lobby intro plays behind it. Rendering also pauses when the tab is hidden.
- **No garbage in hot paths.** `collide()` allocates arrays every frame (`[...CIRCLES]`, `exits`). Per-frame code must not allocate. Raycasts for the crosshair prompt and for shots should test a prepared list of targets, not the whole world tree.
- **Theme switch without rebuilding the world.** Today `<World key={theme.id}>` remounts the whole room on every theme change and never disposes the old canvas textures and materials (GPU memory grows each switch). Themed materials should update their colours in place, and only themed sign textures get redrawn (old ones disposed).
- **Dispose everything.** Every texture and material created in `useMemo` (labels, nameplates, radial textures, `new THREE.MeshStandardMaterial`) is disposed on unmount.

### B. Realism

- **Post-processing pipeline** (using `postprocessing`): world render → depth clear → gun render → effects. Effects: bloom (emissive strips, screens, muzzle flash, hologram), SMAA (replacing MSAA when the composer is on), tone mapping moved into the effect chain, a subtle vignette and fine film grain. High tier only: a light ambient-occlusion pass if it fits the frame budget; otherwise skip it.
- **Reflections.** A pre-filtered environment map (PMREM from a small procedural room scene that matches the lobby's lights), so metal, the gun and polished surfaces pick up highlights.
- **Surface detail.** Procedurally generated normal and roughness maps (canvas) for the concrete floor and wall panels, so light breaks up across surfaces. The floor gets a faint polished sheen.
- **Grounding.** Soft contact-shadow blobs under crates, pillars, bots, trophies, the terminal, the hologram base and avatars (cheap textured quads), so nothing looks like it floats.
- **Atmosphere.** Slow-drifting dust motes in the light, as one instanced points object, off on low tier. Faint light cones under the ceiling bars on high tier.
- **Shaders.** The hologram gets a proper hologram shader (fresnel rim, scanlines, flicker, occasional glitch). Wall screens (terminal, career and ranked boards, gallery plaques) get a subtle scanline and refresh flicker.

### C. Animation

All motion runs on a small shared spring/damper helper, frame-rate independent, so it feels the same at 60 and 144 Hz.

- **Weapon:**
  - Spring-driven sway, bob (synced to footsteps), and recoil with position and rotation kick and natural recovery.
  - Draw animation on spawn and when returning from a panel.
  - A staged reload: tilt, magazine detaches and drops with gravity then fades, new magazine slides in, charging handle pulls. Sounds play at each stage.
  - Inspect animation on a key (proposed `V`).
  - Aim down sights on right mouse: field of view narrows, the gun centres, sway and spread reduce.
- **Shots:**
  - Randomised muzzle-flash variants with a short light flash.
  - Shell casings eject to the right, fall, bounce on the floor with a clink and fade (pooled).
  - Smoke wisps after sustained fire.
  - Impact spark bursts with velocity and gravity, plus a small dust puff.
  - Bullet holes fade out over time instead of popping.
- **Camera:** landing dip, slight roll when strafing, a tiny field-of-view punch on fire, smoothed head bob. All subtle and off under reduced motion.
- **Bots:** directional hit flinch (knocked back from where they were hit), a stronger reaction on headshots. Death becomes a dissolve shader (noise cut-out with a glowing edge in the theme colour) plus collapse. Respawn materialises them back in.
- **Other visitors:** a simple procedural walk cycle (leg and arm swing driven by their speed) and smoothed turning.
- **UI (menu, HUD, panels, `/browse`):**
  - A staged intro on the main menu.
  - Play → "match found" → loading → the lobby fades in from black with a short camera settle. *(Claude's call)* The fade and camera settle play as soon as the scene is ready, visible behind the see-through entry screen. The gun draw plays on the first pointer lock and again each time the player returns from a panel or pause.
  - Panels open with a wipe and staggered content.
  - HUD: ammo ticks down with a small kick, a hitmarker pop and a kill banner slide.
  - Transform and opacity only (no layout-thrashing animations), shortened or removed under reduced motion.

### D. Known bugs to fix (plus a full sweep)

- Theme switch remounts the world and leaks GPU memory (see A).
- The minimap view cone uses `color-mix()` as a canvas `fillStyle`, which not every browser parses, so it can draw in the wrong colour. Use rgba or `globalAlpha`.
- `pushKill` schedules a `setTimeout` that can fire after leaving the lobby.
- The sweep should cover at least:
  - pointer-lock edge cases (Esc during chat, re-lock throttling, blur while firing),
  - chat focus and input,
  - panel open/close and hotkeys while a panel is open,
  - theme switch mid-game,
  - leaving and re-entering the lobby (listeners, sockets and audio cleaned up),
  - window resize,
  - the console staying error-free.

### E. Originality renames

- Themes: Vandal, Jett, Viper, Reyna, Phoenix, Sage get original names (e.g. Crimson, Glacier, Toxin, Ultraviolet, Ember, Mint). Theme ids stay mappable, so a visitor's saved theme in localStorage still resolves.
- Weapon names in the HUD and the Arsenal loadout (Vandal, Phantom, Guardian, Operator, Spectre, Sheriff) get original names.
- *(Claude's call)* `PROFILE.agentClass` "Duelist" is a role name from that game, so it gets an original class name. Generic words stay: the "Agent" station label and `Agent-1234` default callsigns.
- README, `index.html` meta tags and code comments say "tactical-shooter-style" instead of "Valorant-style".
- The colours and overall look stay as they are. Nothing gets pushed closer to any specific game.

## Delivery

*(Claude's call)* The work happens on `main` locally, in phases: perf and bug fixes first, then realism, then animation, then UI. Each phase is a commit that builds and lints clean. Nothing is pushed: pushing `main` deploys to production on Vercel, so Shivam tries it locally (`npm run dev`) and pushes when happy.

## Verification

- `tsc`, `eslint` on `src/game` and `vite build` are clean.
- In a real browser: the full flow (menu → play → move, shoot, reload, inspect, aim down sights → every station → theme switch → chat → leave and re-enter → `/browse` pages) runs with no console errors.
- A dev-only performance overlay (FPS, frame time, quality tier, draw calls, GPU memory counts) behind `?debug`, used to confirm 60 fps at auto quality and that memory stays flat across theme switches. Measure it on Shivam's Mac. Use Chrome's CPU throttling and a forced Low/Medium tier as a stand-in for weaker laptops, and record a before/after FPS at each tier.

## Left to the builder

- Spring constants, animation timings, shader details and particle counts, within the "subtle, weighty, no nausea" bar.
- Exact quality-tier thresholds and what each tier toggles.
- File and module structure, and whether to use `gsap` or `framer-motion` for UI animation.
- The final original names for themes and weapons (in the spirit of the examples above).
- Whether to add unit tests for pure logic (springs, quality controller, `collide`). Recommended.

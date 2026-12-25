# Downhill Racer — Project Handover
As of 25 December 2026. Start here when opening a new chat.

## Project identity
- Game title used in discussion: Downhill Legends; project/repository: DownHillRacer.
- User's local Windows repository: `D:\GitHub\DownHillRacer`; previously referenced remote `rkgn/downHillRacer` (verify via Git if needed).
- Stack: Three.js, TypeScript, Vite; user collaborates through VS Code Codex.
- Active development branch last reported: `feature/racing-mechanics`. `main` is protected by user instruction. `develop` is integration branch.
- Last reported toolchain: Node v26.13.1, npm 11.20.0, TypeScript 5.9.3, Vite 7.3.8; package lock repaired earlier. These are historical, not new pin requirements.

## Read in this order
1. This handover.
2. MASTER_REQUIREMENTS.md (latest approved product behavior).
3. RACING-MECHANICS.md (precise acceptance scenarios).
4. DEVELOPMENT_ROADMAP.md.
5. ARCHITECTURE.md (module structure and Alpine rendering contracts).
6. AGENTS.md (workflow guidance, merge with actual repository instructions).

## Progress
- Initial code organization moved game files into app/race/rendering/audio/persistence/shared. Home JavaScript migrated to TypeScript; debug/camera separated; typed config, content and CSS tokens introduced. Codex reported strict TS and build passing, 24,000-frame parity for architecture pass; user manually accepted original behavior.
- First racing iteration introduced acceleration, steering-related speed loss, board performance profiles, AI, speed HUD, push/tuck, collision changes. A mistaken automatic road-following requirement was corrected. User checked all nine acceptance criteria for manual steering and speed penalties.
- Phase 3A introduced inventory-based speed booster (distinct from track boost pads), coin magnets, coin attraction, HUD and test configuration. User discovered that the missing booster issue was caused by checking the wrong URL; do not reopen speculative missing-HUD changes.
- Codex reported booster test URL `http://127.0.0.1:4173/?debug&boosters`, run `npm.cmd run dev` in PowerShell, PLAY, five test charges, B/touch activation and retries restore charges. Actual port may vary; use dev server output. Reported test config: `src/content/powerUpTest.ts`, 11 magnets, 80 background coins, trails starting 2 m after magnets with 6 m spacing for up to 180 m. These are historical test values, not approved production values.
- A rider immobilization bug caused a blocked push animation, zero speed and later fall. Earlier fix fell immediately when >=90% forward motion was blocked. Codex reported Chrome Alpine checks with cone/hay/fence, 23 tests, strict TS/build passed. That rule was rejected because even low-speed direct hits could trigger a fall.
- Latest approved rule: any obstacle/roadside encounter smoothly physically deflects rider laterally, halves current speed once, immediately continues; no falling/remount/recovery delay. User subsequently said the implemented gameplay looks good; treat as manual acceptance, but latest corrective diff/test transcript not supplied and independently unverified.
- The user tested and approved the Phase 4 Alpine visual prototype on `feature/racing-mechanics`. The hybrid approach uses a procedural spline deck, paint, shoulders and terrain with CC0 asphalt textures, bridge rails at selected bends, warning signs, instanced roadside scenery and layered snow ridges. The existing course still supplies the layout and collision geometry. Git tracks the runtime derivatives in `src/assets/alpine/` and ignores the original downloads in `asset-source/`. [Asset credits](../CREDITS.md)
- Prototype verification recorded Chrome chase-camera checks at launch, through rail and ramp sections and at the finish, including a continuous run at 94 km/h on high. Production preview on low was inspected at 93 km/h through the second rail section. The road/terrain probe passed at 123 points on each preset. All 23 race tests, TypeScript and the production build passed. Hardware frame timing on a representative mobile device remains unrecorded.
- The rider animation pass on `feature/racing-mechanics` gives carves priority over high-speed tuck, smooths transitions across interrupted clips, and synchronizes deck contact with pushing, banking and ramp flight. The Alpine ramp surface now follows the existing simulation curve. Node verified all four native clip sets and all 35 tests passed, including the obstacle and roadside speed-loss regressions. TypeScript and the production build passed. Rendered gameplay and physical mobile performance await manual verification.

## Immediate next step
Manually verify the [Phase 4E debug race](CONFIGURABLE_ROAD.md#phase-4e-environment-zones) on `feature/racing-mechanics`, including rider clearance, zone transitions and frame timing on a representative mobile device. Use the approved Alpine course as the visual reference.

## Phase 4E implementation
- The new debug route uses the regular race simulation and HUD, four riders, the configurable road and five booster test charges. It runs across Alpine, desert, countryside and snow. `maxSpeed=40` caps all riders for animation review.
- Rider contact now sweeps the relative path during each physics step and resolves position while the pair remains in contact. The existing stability-scaled speed loss, lateral impulse and decaying lean still apply once per encounter. Obstacle and roadside collisions retain their own half-speed rule.
- The demonstration uses existing CC0 scenery and asphalt assets plus procedural broadleaf trees and cacti. The production Alpine course still uses its original configuration.
- The Phase 4E scope is user-approved and implemented. All 43 tests, standalone TypeScript checking and the production build passed. Rendered acceptance is pending. [Manual acceptance steps](CONFIGURABLE_ROAD.md#manual-acceptance)

## Deferred Phase 3B
Before implementing rival interaction or kicking, discuss and finalize:
- Player trigger (automatic/contextual vs other).
- Whether AI may attack the player and under what conditions.
- Distance/side relation, cooldown and safe interactions.
- What effect a kick applies and what animations are appropriate.
- Existing GLB clips/rig capabilities and whether new animation assets are required.

The approved obstacle collision rule applies to obstacle/roadside encounters; do not silently extend it to opponent kicks. A previous suggested one-way player kick was not fully finalized.

## New chat starter
Paste the following in a new conversation within the same DownHill Racer project and provide these handover files:

> Continue Downhill Racer from the attached handover and project requirements. The Alpine visual prototype is user-approved. Phase 4E is implemented and awaits manual acceptance on the unified debug race. Kicking remains deferred. Preserve the approved Alpine visuals and racing mechanics. Include the recommended model and minimum suitable effort in self-contained Codex prompts. Do not generate images without consent.

## Updating this handover
After a meaningful milestone record date, actual branch/commit if known, implemented vs approved vs proposed, manual visual outcomes, unresolved defects, updated decisions and exactly one next action. Remove obsolete rules or annotate superseded decisions. Do not claim repository files updated unless actually edited.

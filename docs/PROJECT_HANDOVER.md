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
Run the [manual rider acceptance checks](RACING-MECHANICS.md#manual-rider-acceptance) on Alpine and the isolated [road debug course](CONFIGURABLE_ROAD.md). The debug course exercises variable widths, grades, banking, material changes and an imported rail kit.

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

> Continue Downhill Racer from the attached project handover, master requirements, racing mechanics, roadmap, architecture and development instructions. The latest requirements override older conflicting decisions. The Phase 4 Alpine visual prototype is tested and approved. Phase 4D awaits approval. Phase 3B kicking remains deferred. Provide self-contained Codex prompts with model and lowest suitable effort. Preserve the approved Alpine visuals and working mechanics. Do not generate images without consent.

## Updating this handover
After a meaningful milestone record date, actual branch/commit if known, implemented vs approved vs proposed, manual visual outcomes, unresolved defects, updated decisions and exactly one next action. Remove obsolete rules or annotate superseded decisions. Do not claim repository files updated unless actually edited.

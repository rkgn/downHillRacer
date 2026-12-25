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
5. ARCHITECTURE.md (module structure and rendering contracts).
6. [AGENTS.md](../AGENTS.md) (repository workflow).

## Progress
- Initial code organization moved game files into app/race/rendering/audio/persistence/shared. Home JavaScript migrated to TypeScript; debug/camera separated; typed config, content and CSS tokens introduced. Codex reported strict TS and build passing, 24,000-frame parity for architecture pass; user manually accepted original behavior.
- First racing iteration introduced acceleration, steering-related speed loss, board performance profiles, AI, speed HUD, push/tuck, collision changes. A mistaken automatic road-following requirement was corrected. User checked all nine acceptance criteria for manual steering and speed penalties.
- Phase 3A introduced inventory-based speed booster (distinct from track boost pads), coin magnets, coin attraction, HUD and test configuration. User discovered that the missing booster issue was caused by checking the wrong URL; do not reopen speculative missing-HUD changes.
- The Alpine power-up fixture remains available at `/?debug=1&boosters`. Start Vite with `npm.cmd run dev`, use the port it prints and select PLAY. Five charges reset on retry and activate with B or the HUD. `src/content/powerUpTest.ts` has 11 magnets, 80 background coins and trails starting 2 m after magnets with 6 m spacing for up to 180 m. The zones fixture shortens those trails to 54 m. These numbers apply to debug fixtures.
- A rider immobilization bug caused a blocked push animation, zero speed and a later fall. The intermediate threshold-based fall fix was rejected after low-speed impacts could trigger a fall. The implemented and user-accepted rule halves current speed once per obstacle or roadside encounter, clears the rider smoothly to the side and resumes racing immediately. Obstacle contact has no fall, remount or recovery delay.
- The user tested and approved the Phase 4 Alpine visual prototype on `feature/racing-mechanics`. The hybrid approach uses a procedural spline deck, paint, shoulders and terrain with CC0 asphalt textures, bridge rails at selected bends, warning signs, instanced roadside scenery and layered snow ridges. The existing course still supplies the layout and collision geometry. Git tracks the runtime derivatives in `src/assets/alpine/` and ignores the original downloads in `asset-source/`. [Asset credits](../CREDITS.md)
- Prototype verification recorded Chrome chase-camera checks at launch, through rail and ramp sections and at the finish, including a continuous run at 94 km/h on high. Production preview on low was inspected at 93 km/h through the second rail section. The road/terrain probe passed at 123 points on each preset. All 23 race tests, TypeScript and the production build passed. Hardware frame timing on a representative mobile device remains unrecorded.
- The Phase 4D configurable-road and rider animation checkpoint is `02d3a56`. The user approved the wider-road barrier-penetration fix and broadly accepted the animation pass. Carves take priority over high-speed tuck, clip interruptions blend, deck contact follows push, bank and flight, and the Alpine ramp follows the simulation curve. Node verified all four native clip sets and all 35 tests passed, including obstacle and roadside speed-loss regressions. TypeScript and the production build passed. Width, curve, gradient and banking tuning, detailed visual checks and physical-device performance remain open.

## Immediate next step
Agree on Phase 4F's missed-jump outcome, air-steering authority and safe takeoff and landing criteria for one cinematic gap jump in the benchmark race. Trick selection, rewards and additional asset choices remain separate pending decisions. [Development roadmap](DEVELOPMENT_ROADMAP.md)

## Phase 4E implementation and verification
- Implementation completed at `5336c68` on `feature/racing-mechanics`. The unified route at `/?debug=1&course=zones` uses the regular race and HUD, four riders, an 828 m configurable road, obstacles, barriers, an automatic ramp, road pads, coins, magnets, and five booster test charges on entry and retry. `&maxSpeed=40` caps all riders for animation review. Debug rewards and booster spending are isolated from production saves.
- Rider pass-through is addressed for player–AI and AI–AI encounters. Relative movement is swept each fixed step and overlap correction respects barriers and obstacles. The existing stability-scaled loss, lateral impulse and decaying contact lean apply once per encounter.
- Roadside and obstacle regressions are addressed. Both rails use swept clearance for the board footprint, and contact turns the rider inward as clearance permits. On banked and wide roads, a blocked diagonal exit can use an open lateral path, preventing speed buildup against the obstacle face. These encounters retain one exact half-speed loss.
- Ramp contact and animation regressions are addressed. Crossing the lip during contact correction still enters Jump, Air and Land. Jump and Land one-shots sample simulation timers to keep the pose aligned with takeoff and touchdown.
- The demonstration uses existing CC0 scenery and asphalt assets plus procedural broadleaf trees and cacti. The production Alpine course still uses its original configuration.
- The prior Phase 4E verification record reports 43 passing tests, standalone TypeScript checking and a production build. The repository records the user's approval of the Alpine visuals, obstacle behavior and wider-road barrier fix. The full Phase 4E manual result is unrecorded, including four-rider clearance, ramp poses, zone transitions, power-ups across a complete run and physical-device frame timing and memory. [Manual acceptance steps](CONFIGURABLE_ROAD.md#manual-acceptance)
- The user performs visual gameplay checks. Headless Chrome caused substantial local CPU load. Chrome, headless Chrome, browser automation and screenshot capture require explicit authorization. [Repository workflow](../AGENTS.md)

## Deferred Phase 3B
The feasibility assessment found matching bone hierarchies across the four models, different rest transforms for Zip and no dedicated kick/reaction clips. Blender authoring, Three.js blending and selective IK remain options. Before implementing kicking, discuss and finalize:
- Player trigger (automatic/contextual vs other).
- Whether AI may attack the player and under what conditions.
- Distance/side relation, cooldown and safe interactions.
- What effect a kick applies and what animations are appropriate.
- Existing GLB clips/rig capabilities and whether new animation assets are required.

The approved obstacle collision rule applies to obstacle/roadside encounters; do not silently extend it to opponent kicks. A previous suggested one-way player kick was not fully finalized.

## New chat starter
Paste the following in a new conversation within the same DownHill Racer project and provide these handover files:

> Continue Downhill Racer from the handover and project requirements. Preserve the approved Alpine visuals and racing mechanics. Phase 4E implementation is complete. Record remaining manual checks through the unified race when the user performs them. Phase 4F starts with gap-jump rules, followed by planned tricks, ground and airborne collectibles, and presentation polish. Kicking remains deferred. Include the recommended model and minimum suitable effort in self-contained Codex prompts. Follow AGENTS.md for visual testing, asset approval and branch rules.

## Updating this handover
After a meaningful milestone record date, actual branch/commit if known, implemented vs approved vs proposed, manual visual outcomes, unresolved defects, updated decisions and exactly one next action. Remove obsolete rules or annotate superseded decisions. Do not claim repository files updated unless actually edited.

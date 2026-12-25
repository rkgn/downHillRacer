# Downhill Racer — Architecture Handover
Snapshot: 25 December 2026. Existing organization reported by Codex; not a new source audit. Verify exact current filenames/interfaces before edits. Reconcile with actual repository ARCHITECTURE.md rather than blindly replacing it.

## Reported module structure
- `src/main.ts`: application entry.
- `src/app/`: game orchestration, lifecycle, debug integration.
- `src/home/`: typed home screen and CSS/state integration.
- `src/race/`: simulation, course, input, HUD, scoring.
- `src/rendering/`: Three.js environment, rider/board rigs, assets, effects, camera.
- `src/audio/`: existing audio implementation, future event-linked asset integration.
- `src/persistence/`: version-compatible local save logic and inventory.
- `src/shared/`: common calculations/types.
- `src/config/` or existing typed configuration modules: timing, speed, physics, collisions, input, camera, rendering, scoring and tuning. Verify actual paths.
- `src/content/`: course/level metadata, roster, characters, skateboards, environment and test content.
- Existing CSS tokens; actual stylesheet paths have changed over time. Respect working CSS cascade.
- `public/`: existing model (GLB), home artwork/fonts and HUD assets. Preserve exact paths unless changes approved.
- `docs/`: requirements, roadmap, architecture, racing mechanics; root AGENTS.md.
- `src/content/powerUpTest.ts` and `public/race/speed-booster.webp` reported by Codex.

## Architectural contracts
- Race owns simulation state (heading, position, actual speed, collision encounter and effect state); rendering reads state and must not steer the racer.
- Input translates device events into explicit direction/booster actions; no automatic road-following logic.
- Course supplies geometry, obstacles, pickups, ramps; data and view must share consistent collision/placement dimensions.
- Equipment definitions provide typed performance values; runtime applies effects without mutating reusable definitions.
- Collision resolution separates real contact detection, movement resolution, and single speed penalty. Obstacle response is universal half-speed and clear-side deflection, not old fall thresholds.
- Boost pad and purchased boost are distinct; purchased boost does not change board max. Inventory decrement and state transitions are atomic in game logic; HUD observes state. Magnet coins are claimed once.
- Isolate development fixtures from production saves, inventory and rewards. Preserve save keys/compatibility; migrations only when required.
- Keep animation synchronized to simulation state and actual foot-ground/board contact. No duplicate animation loops.
- Future traffic, track branching, economy, audio events, equipment selection, level editor and platform ads should extend clear existing owners. Build only when needed; no empty speculative modules.

## Approved Alpine road and environment

- `RaceCourse` supplies the sampled path, road dimensions and fence line shared by simulation and rendering. The spline deck, paint, shoulders and fence visuals follow that geometry. The imported steel rail spans use the same fence line.
- `src/rendering/alpineRoad.ts` builds the textured deck, separate paint and shoulder geometry, wooden fences and selected steel rail spans. `src/rendering/alpineScenery.ts` builds the terrain, places instanced pines, boulders, shrubs and warning signs, and assembles the world-space mountain ridges.
- `src/rendering/alpineAssets.ts` loads the optimized CC0 textures and GLBs from `src/assets/alpine/`. `RaceWorld` assembles the scene and applies the lighting, fog and graphics preset settings from `src/config/rendering.ts`, which also contains the current Alpine art settings. The low preset uses the asphalt color map and skips the roughness map.
- Original asset downloads are kept in Git-ignored `asset-source/`. Runtime derivatives and their provenance are tracked. [Asset credits](../CREDITS.md)
- Phase 4D defines the sectioned road. Phase 4E compiles an independent environment-zone timeline in `RaceCourse`. The same blend query drives road and terrain material attributes, instanced scenery placement and player-position lighting. The production Alpine path retains its existing single environment. [Configurable Road System](CONFIGURABLE_ROAD.md)

## Known historical debt (verify current status before tackling)
- Home map initially routed all PLAY actions to level 9; scalable level routing/progression deferred.
- Save validation, asset cache lifecycle, listener/renderer teardown were reported open in the architecture pass.
- Vite public font stylesheet runtime warning and JS chunk >500 kB were reported; not immediate blockers.
- Exact source-level status of latest collision implementation and future clip availability not independently verified. No new audit claimed.

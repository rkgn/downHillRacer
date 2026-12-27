# Downhill Racer — Architecture Handover
Snapshot: 27 December 2026. Verify current interfaces before changing their callers.

## Reported module structure
- `src/main.ts`: application entry.
- `src/app/`: game orchestration, lifecycle, debug integration.
- `src/home/`: typed home screen and CSS/state integration.
- `src/race/`: simulation, course, input, HUD, scoring.
- `src/rendering/`: Three.js environment, rider/board rigs, assets, effects, camera.
- `src/audio/`: existing audio implementation, future event-linked asset integration.
- `src/persistence/`: version-compatible local save logic and inventory.
- `src/shared/`: common calculations/types.
- `src/config/`: typed physics, collision and power-up tuning in `gameplay.ts`, and camera/rendering presets in `rendering.ts`.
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

## Phase 4E simulation and debug

- `src/race/race.ts` resolves swept rider contact inside the fixed step. Position correction respects fences and obstacles. Ramp and finish processing uses the corrected movement. Obstacle clearance and the stability-scaled rider penalty each track their own encounters.
- `src/rendering/rider.ts` samples Jump and Land one-shots from simulation timers. The ramp surface uses the shared course height and the rider view solves deck contact.
- `src/app/game.ts` selects the full-race zones fixture from `src/content/roadDebug.ts`. `src/app/debug.ts` parses the optional speed cap and exposes diagnostics. The normal race and HUD use the fixture's configured participants and test booster stock. Debug rewards and inventory spending are isolated from production saves.

## Phase 4G

- `ENVIRONMENT_ROUTES` in `src/content/roadDebug.ts` supplies the unified race's section groups. Their lengths determine the zone boundaries. The independent road and environment data types still support custom combinations. `ROAD_SURFACES` in `src/content/environments.ts` drives material detail and paint. The terrain uses the same blend timeline for mountain slopes, canyon walls, farm parcels and snowbanks.
- `RaceCourse.fenceRows` stores both inner faces in world space. The renderer extrudes timber and posts outward from them and fits the existing rail kit at its actual mesh divisions. The fixed step sweeps an oriented rider footprint against finite segments. Rider correction and coasting use the same lateral limits. The view uses the closest face to limit slide and lean and bring extended arms in.
- `RaceSim` records launch offset, elapsed flight time and a conservative airtime estimate for the existing downhill ramps. `riderAnimation.ts` selects a pose from those values using `TRICKS` in `src/config/rendering.ts`. `RiderView` retains the native clip mixer, solves arm and leg reach and rolls only the deck assembly. The presentation layer never changes flight, score or pickups.

## Phase 4G.1 terrain and rival driving

- Phase 4G.1 compiles turns from heading change and eased curvature over horizontal station. Section profiles still supply width, grade and banking. Visible boundary styles attach to the existing sampled faces, with per-side selection from section content.
- The benchmark opts into configurable rival driving. The fixed step samples upcoming curvature to set a pace goal, updates lane planning at the profile's reaction interval and blends steering commands. Seeded variation changes aim and anticipation. The shared simulation resolves all physical hits.

## Phase 4G.3 race grids and contact

- `CourseDefinition.raceGrid` resolves the player and the full rivals list in `RaceSim`. Each participant has a unique ID used by events, contact tracking and views. Several entries can share a character rig. Board ID selects the asset and base attributes. Optional attribute overrides feed the same player and rival physics. `Game` loads views from the resolved participants.
- Obstacle sweeps use world-space movement and the rider's changing heading. Rider separation checks hazard clearance at the same predicted elevation as normal movement. Finish coasting uses the shared hazard sweep. Bump events identify obstacle, boundary or rider contact for diagnostics.

## Race rating and progression

- `RaceSim.rank()` orders the entire field and the fixed step locks each finisher's place. `src/race/scoring.ts` maps place to stars for the HUD and result. This calculation is independent of field size and elapsed time.
- `src/content/levels.ts` owns serializable campaign and reward definitions alongside `CourseDefinition`. `src/content/campaignTest.ts` composes existing courses and roster settings into the six-level development fixture. The level ID is a save key and the level order controls navigation. The course-level grid resolves rival count, upgrades and driving profiles.
- `src/race/progression.ts` derives chapter totals and evaluates independently authored requirements. `src/race/rewards.ts` pays each new pickup at face value, adds separate bonuses and computes one extra copy of eligible components. Legacy multipliers have no effect on new attempts. `src/persistence/campaign.ts` settles attempts and claims under the existing save lock with the wallet, best stars, times and unlocks in one write.
- `Game.beginRace()` receives the selected ID from Play or the garage and runs the same eligibility check used by Retry and Next Level. A course change prepares the world and riders, then swaps them into the existing renderer and updates the HUD field size. Course-owned resources are disposed and rider asset caches supply the shared models. The current race result uses its own stars and the campaign uses the saved maximum.
- `src/app/rewardedAds.ts` defines the provider contract. Campaign debug profiles select deterministic outcomes. The production provider reports unavailable. Both results retain a visible **2× Coins** button with a disabled state. Claim eligibility is checked again inside the save lock after a provider confirms completion. [Campaign implementation and acceptance](CAMPAIGN.md)

## Phase 8A campaign publishing

Studio and the Node command share `tools/level-studio/publication.ts`. The review runs the versioned draft schema, Studio course and roster validation, plus campaign checks against the proposed full registry. It repeatedly awards three hypothetical stars to reachable races through `campaignProgress` until no new race opens. This detects missing dependencies and star deadlocks without reading a save. It does not measure human difficulty, equipment affordability or economy pacing.

`tools/publish.mjs` loads that TypeScript through Vite in middleware mode with no listening port. It accepts a local package with manual approval, previews all changes and checks expected revisions. Apply writes a single exclusive sibling file, flushes it, verifies the source still matches and renames it over `src/content/published.json`. The browser has no repository write endpoint. Failed validation never starts a write.

`src/content/levels.ts` combines the original Alpine definition and board rules with the version 1 registry. Each entry stores a revision, difficulty, level metadata and serialized course. The bundle includes the serialized bytes. The course getter parses on demand, resolves the bridge asset through Vite and caches the most recent definition. The game continues to construct the selected course, riders and world through the existing startup and race switching paths. No Studio or publisher module is needed in production.

## Phase 7 developer tooling

The [Level Studio](LEVEL_STUDIO.md) HTML entry under `tools/level-studio` is served by Vite on a separate development port. A versioned envelope holds game level and chapter data, authoring locks and metadata. Manual editing and seed generation share the same validation, RaceCourse geometry and RaceSim grid checks. Dedicated forms and a selectable start-to-finish summary replace the inspector. `options.ts` owns defaults and labels, `roads.ts` maps curves and connections onto existing sections, and `objects.ts` converts local metres into course fractions. Optional version 1 position records retain off-road edits until corrected. The schema checks compatibility and never renders controls. Generation uses the same roads and objects with automatic deterministic seeds. The summary counts compiled pickups, pads, ramps, obstacles and gaps.

A developer-only dynamic import in the game entry reads a tab-scoped playtest snapshot. The bridge copies equipped performance from the current origin without writing to the save. Game startup accepts the validated single-race campaign only under the non-persisting raceDebug guard. The existing game owns physics, rendering, AI, equipment, input and results. The production build eliminates this path. Keep the campaign and persistence modules independent of the Studio library.

Phase 7C stays in the Studio entry. `analysisView.ts` submits one draft at a time to a module worker, renders batch details on demand and terminates the worker on close. `analysis.ts` validates a copy, inspects geometry and compiled counts, aggregates race events and estimates replay earnings using `raceRewards` and catalogue prices. `simulate.ts` feeds steering inputs to unmodified `RaceSim` at the configured physics step. Each race resets pickup state. Solo lip probes compile a separate grid without rivals. Neither path creates a game session, loads a wallet or settles a reward.

`distribution.ts` shares the expected magnet distance between generation and analysis. Generation scores clear positions by trail proximity and size and selects non-overlapping opportunities with a bounded interval search. Optional `generationRequest` metadata records the original recipe quantities outside course data. [Diagnostics and limits](LEVEL_STUDIO.md#analyze-level)

## Phase 4F staged roads

- Keep typed road sections and environment zones independently reorderable and reusable by the future editor. Continue to share geometry queries across rendering, contact, AI, terrain placement, barriers and camera. Preserve the approved Alpine baseline.
- `src/race/stages.ts` compiles typed stage and connection data into existing road sections, flight frames and an environment timeline. `RaceSim` owns world-space flight and the next validated gap. Equivalent station progress feeds existing ranking and the HUD. `RaceCourse` supplies the clearance corridor and reference pickups. [Stage geometry and data contracts](STAGED_RACING.md)

## Jump and Collectible Experience

- Phase 4F.2 compiles connected ramp footprints and surface profiles in `RaceCourse`. The rider uses the matched ramp for takeoff and the renderer uses the same surface for its mesh. The simulation supplies the airtime estimate and eligible ramp type. `RiderView` rolls a shared presentation parent for full-body stunts and rotates the deck independently for flips. [Ramp configuration and verification](STAGED_RACING.md#phase-4f2-advanced-ramps)

- `src/content/collectibles.ts` defines reusable ground and ramp trail data. Ground offsets use fractions of usable paved width. Ramp samples use takeoff offsets in metres and seconds along a neutral reference flight. Course compilation clips placement to road clearance, checks obstacles, and uses the same ramp impulse calculation as the simulation.
- `RaceCourse` indexes static pickup positions by world X/Z cell. `RaceSim` checks candidate pickup heights in 3D and updates only the active attraction list outside the static query. A single claim records the pickup and emits its reward event. Expiry stops new acquisitions while existing pulls finish.
- `RaceWorld` batches the original coin geometry into cullable instances by course station. `Effects` draws attraction tails together and batches pickup sparks in a fixed-size instance pool. Magnet feedback and camera framing read simulation state. The rider uses its native clips, the existing foot solver, and pose-only preparation and impact compression.

## Known historical debt (verify current status before tackling)
- Phase 6B replaced the old fixed-map Play action with selected-level routing.
- Save validation, asset cache lifecycle, listener/renderer teardown were reported open in the architecture pass.
- Vite public font stylesheet runtime warning and JS chunk >500 kB were reported; not immediate blockers.
- Check grab silhouettes, shoe contact, replant timing and rail clearance in motion on each rig.

## Phase 6A equipment

- `src/content/equipment.ts` owns catalog records, attribute bounds, upgrade curves, prices and PR. The game uses the same resolved board values for PR and the race. `src/content/levels.ts` keeps qualification at the playable level, alongside its course.
- `src/persistence/save.ts` migrates equipment within the existing production key and keeps the test wallets in separate keys. `src/persistence/equipment.ts` reads current ownership, milestones and coins at commit. It writes a purchase, automatic equip and debit together. Upgrading or browsing never changes the equipped selection. Explicit equip actions select owned boards. An upgrade action carries the purchased segment count, allowing the store to reject a stale offer. Browser Web Locks serialize writes by save slot across compatible tabs. Without Web Locks, in-page operations remain synchronous.
- `src/home/garage.ts` binds the Shop carousel to equipment transactions and renders readiness for the garage and map. Both use the existing race entry callback. `src/shared/tokens.css` owns the palette, surfaces, typography and motion tokens used by `src/home/garage.css`.
- `src/rendering/boardPreview.ts` frames the configured GLB on a procedural display platform, reuses its preview renderer as the user browses, and pauses when the preview is offscreen or the tab is hidden. Reduced motion disables automatic spin. Closing disposes of procedural geometry, materials and the renderer. Board GLBs remain in the existing asset cache.
- `src/app/game.ts` snapshots the equipped board before countdown. `RaceSim.reset` applies the player setup through the existing performance resolver and leaves the rival entries independent. If a board uses a different model URL, the game refreshes the player view while keeping the course and rivals loaded. [Phase 6A equipment guide](EQUIPMENT.md)

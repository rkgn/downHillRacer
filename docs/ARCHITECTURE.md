# DownHillRacer architecture

The current application renders a home map and one playable downhill race from a single Vite entry point. TypeScript drives DOM, Canvas and Web Audio interfaces and Three.js drives the race view. The [master requirements](MASTER_REQUIREMENTS.md) distinguish current behavior from approved, proposed and deferred features. The [development roadmap](DEVELOPMENT_ROADMAP.md) sets delivery order.

## Runtime flow

1. `main.ts` imports shared tokens, home CSS and race CSS in cascade order. It renders seeded home state, constructs `Game` with the typed home interface, and starts it.
2. `Game` projects persisted progress into home, loads the roster in parallel, creates the renderer, camera, world, HUD and input handlers, and reveals home. With `?debug`, it installs `window.__DL` after boot.
3. PLAY starts the current Alpine course. Countdown and run transitions belong to `Game`. Each race frame consumes steering input, advances the fixed-step `RaceSim`, handles events, updates rider views and the HUD, processes the result, then tracks the camera and renders. The simulation advances the rider along their world heading and projects the resulting position onto the course for progress and road features. The camera chases the rider's heading.
4. A first-place finish awards coins and stars and writes level 9 progress. NEXT refreshes home and applies the existing tap-through guard. Retry resets the same course's run state.

## Ownership and dependencies

| Location | Responsibility |
|---|---|
| `app/game.ts` | Startup, home/race transitions, frame ordering, results and rewards |
| `app/debug.ts` | Typed debug API, scene and rig diagnostics, frame statistics and shot controls |
| `home/home.ts` | Typed home state and callbacks, save projection, map DOM, tabs, toasts and snow |
| `race/course.ts` | Converts authored data to a sampled spline, ramp, obstacle and pickup geometry |
| `race/race.ts` | Racer state, player and AI movement, collisions, pickup state, ranking and event emission |
| `race/input.ts`, `race/hud.ts`, `race/scoring.ts` | Browser input, race presentation and time-based star awards |
| `rendering/` | Camera, world meshes, rider and board rigging, particle effects and cached GLTF loading |
| `audio/audio.ts` | Audio unlock, mute, wind and race cues |
| `persistence/save.ts` | Compatible defaults, save load and merge, save write and star totals |

The app composes these modules. Simulation and rendering both read the course. The world builds the visuals while the simulation updates coin state on that course instance. The camera receives a pose, road normal and speed-related state. Debug receives a typed context from the app. Content and configuration have no runtime dependency on the consumers.

## Boundaries for approved changes

- Keep device input translation at the input boundary. The shared simulation should interpret steering and decide acceleration, pushes, tuck, turning resistance, jumping and recovery with the same rules and tuning across platforms.
- Keep collision resolution, crash and recovery state, pickups, rival decisions, traffic interactions and race placement authoritative in the simulation. Rendering, HUD and audio consume race state and events for feedback. Coordinate cinematic transitions through the app and use rider animation events for presentation timing.
- Keep stable equipment IDs and board attributes in content, shared handling rules in config, and attribute application in the simulation. Keep road and route definitions, feature placement and opponent selections in authored content. Course construction should provide the geometry used by both simulation and rendering.
- Keep campaign and equipment definitions in content, runtime transitions and rewards in the app, home and shop interactions in the home layer, and saved progress, inventory and loadouts in persistence. Preserve compatible loading when approved features require save changes.
- Add authoring tools or platform integrations when their work is scheduled. A future visual editor should produce the same authored formats consumed by the game. Any approved rewarded-ad integration belongs at the app boundary, where its outcome can affect rewards without changing simulation rules.

Extend the existing modules as features land. Introduce new modules when concrete implementation needs establish their responsibilities.

## Tuning, content and presentation

- `config/gameplay.ts` defines race timing, scoring thresholds and rewards, physics, AI, collisions, pickups and controls.
- `config/rendering.ts` defines camera, renderer and environment settings, including the alpine lighting, fog and detail profiles. Scene construction, generated material artwork and rig-specific transforms live with their consumers.
- `content/levels.ts` defines the level 9 course, its environment key, and the ten home-map entries. Authored feature coordinates are fractions of the course length. The coin seed and generation order are stable.
- `content/equipment.ts` defines character assets and board performance profiles. `content/roster.ts` assigns boards and AI personalities independently. The player occupies the first slot and defaults to Starter. The debug URL can override the player board for the session.
- `shared/tokens.css` holds reusable typography, colors, spacing, sizes, radii and shadows. Component styles retain their own artwork and layout. The portrait media breakpoint remains a literal matching the stage aspect token.
- Saves still use `downhill-legends-race-v1` and the existing numeric IDs serialized as object keys. The map is a view of the save and its layout comes from content. Asset paths continue to resolve under `public/`.

## Current limits

The home map presents ten entries but PLAY still launches the level 9 course. Other entries, the boss gate and equipment tabs retain their existing presentation. Separate definitions allow additional content to be described. Level routing, unlock rules, equipment selection and environment switching need their own gameplay and lifecycle work.

Rider meshes still rely on the supplied rig names and clips. The race assumes a long-lived app and world. Per-run pickup ownership, asset cache eviction and retry, full input/render teardown, persisted save validation and browser regression coverage remain future work. HUD star labels retain their existing ordering and the one-star floor remains in effect.

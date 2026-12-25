# Downhill Racer — Development Roadmap
Snapshot: 25 December 2026. This is a priority plan, not a time commitment.

## Current checkpoint
Architecture, core racing, board performance, purchased speed boosters and magnets have been developed. The user accepted the current obstacle collision experience and tested and approved the Phase 4 Alpine visual prototype on `feature/racing-mechanics`.

## Benchmark goal for one premium 60–90-second race
Do not expand campaign content until the benchmark race is fun across repeated plays (aim for 20 playthroughs).

| Workstream | Status | Completion criteria |
|---|---|---|
| Architecture + product requirements | Reported complete | Modular typed code; docs reflect current requirements |
| Phase 1: automatic acceleration, manual steering, collisions | User accepted current play | No auto road following; responsive direction controls; collision rule from MASTER_REQUIREMENTS |
| Phase 2: board attributes and speed penalties | Reported implemented/user accepted corrections | Distinct performance profiles; actual steering affects speed |
| Phase 3A: purchased boost, magnet, coins | Reported implemented; user tested; confirm any remaining visual feedback issues | Existing road pads preserved; boost inventory and HUD; smooth magnet feedback |
| Phase 3B: rival interaction and kicking mechanics | Deferred | Inspect existing rig and clips and finalize kick trigger, AI behavior and reactions before implementation |
| Phase 4: premium road/environment and camera/animation polish | Alpine visual prototype implemented, tested and user-approved | Convincing course, natural movement, excellent speed sensation and camera |
| Phase 4D: configurable road system | Implemented, awaiting approval | Typed sections and isolated debug course, with the approved Alpine layout retained |
| Phase 4E: multiple environment zones | Implemented, awaiting manual acceptance | Four continuous environments, one full debug race and physical rider separation |
| Phase 5: traffic, ramps, shortcuts and cinematic transitions | Planned | Configurable dynamic hazards and transitions; no degradation of core handling |
| Phase 6: equipment/shop/economy/cosmetics | Planned | Meaningful upgrades and persistent ownership; balanced progression |
| Phase 7: level definitions/editor | Planned | Reusable content without rewriting race engine |
| Phase 8: 10 polished levels | Planned | Benchmark race first, then deliberate difficulty and scenery variety |
| Phase 9: audio and effects | Planned | Licensed assets, event-linked feedback, suitable voice/landing/celebration reactions |
| Phase 10: optimization, QA, platforms | Planned | Responsive touch/keyboard UI, representative device testing, stable builds |

The approved Alpine approach combines a procedural spline road deck, markings, shoulders and terrain with CC0 asphalt textures, instanced scenery and selected roadside kit parts. The existing course defines the shared layout and collision geometry. [Asset credits](../CREDITS.md)

The authoring schema and manual checks cover the configurable road and Phase 4E environment zones. [Configurable Road System](CONFIGURABLE_ROAD.md)

## Suggested environments — not locked
Alpine Valley (intro), Coastal Rush (curves/traffic), Desert Canyon (steep/rocks), Frozen Peaks (traction), Urban Downhill (technical corners/traffic). Reuse content intelligently. No commitment to two levels each or to any particular hazards.

## Decision gates
1. Before implementation: clarify requirements and acceptance criteria.
2. Before expanding systems: confirm actual race feel with visual checks.
3. Before content multiplication: ensure reusable configuration, stable mechanics and benchmark race.
4. Before launch: validate save handling, accessibility, performance, asset licenses and platform adapters.
5. No currently approved fixed delivery timeline, revenue outcome, or requirement to ship hundreds of levels. Prior 16–27 working-day/roughly 30-day estimates were preliminary only.

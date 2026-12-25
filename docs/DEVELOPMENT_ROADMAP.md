# Downhill Racer — Development Roadmap
Snapshot: 25 December 2026. This is a priority plan, not a time commitment.

## Current checkpoint
Architecture, core racing, board performance, purchased speed boosters and magnets have been developed. The user accepted the current obstacle collision experience and tested and approved the Phase 4 Alpine visual prototype on `feature/racing-mechanics`.

Phase 4E implementation is complete at `5336c68`. The [project handover](PROJECT_HANDOVER.md#phase-4e-implementation-and-verification) records regression fixes and distinguishes user-tested outcomes from outstanding verification.

The next milestone is **Phase 4F, one cinematic gap jump in the benchmark race**. Start by agreeing on missed-jump outcomes, air-steering authority and safe takeoff and landing criteria.

## Benchmark goal for one premium 60–90-second race
Do not expand campaign content until the benchmark race is fun across repeated plays (aim for 20 playthroughs).

| Workstream | Status | Completion criteria |
|---|---|---|
| Architecture + product requirements | Reported complete | Modular typed code; docs reflect current requirements |
| Phase 1: automatic acceleration, manual steering, collisions | User accepted current play | No auto road following; responsive direction controls; collision rule from MASTER_REQUIREMENTS |
| Phase 2: board attributes and speed penalties | Reported implemented/user accepted corrections | Distinct performance profiles; actual steering affects speed |
| Phase 3A: purchased boost, magnet, coins | Reported implemented; user tested; confirm any remaining visual feedback issues | Existing road pads preserved; boost inventory and HUD; smooth magnet feedback |
| Phase 3B: rival interaction and kicking mechanics | Deferred, feasibility assessed | Finalize kick trigger, AI behavior, reactions and animation approach before implementation |
| Phase 4A–C: hybrid Alpine visuals | Implemented and user-approved | Convincing course, natural movement, excellent speed sensation and camera |
| Phase 4D: configurable roads and rider animation | Implemented; wider-road barrier fix user-approved, animation broadly accepted | Typed sections, approved Alpine layout retained, with width/curve/grade/bank tuning and full visual checks still open |
| Phase 4E: environment zones, rider contact and unified debug | Implementation complete; full manual acceptance unrecorded | Four continuous environments, one full debug race and physical rider separation |
| Phase 4F: cinematic disconnected-road jumps | Next planned; gameplay decisions pending | Validate one takeoff, flight and landing across a gap using approved safety and control rules |
| Phase 4G: skateboard tricks | Planned | Verify credible grabs, flips, hand and foot contact and landing across all four riders |
| Phase 4H: collectible experience | Planned | Denser ground trails, three airborne trails per major jump, airborne magnets and collection feedback |
| Phase 4I: presentation polish | Planned | Improve camera, original sounds, posters, signs and roadside details within approved asset scope |
| Phase 5: traffic, advanced obstacles and shortcuts | Planned | Configurable dynamic hazards and transitions; no degradation of core handling |
| Phase 6: equipment/shop/economy/cosmetics | Planned | Meaningful upgrades and persistent ownership; balanced progression |
| Phase 7: level definitions/editor | Planned | Reusable content without rewriting race engine |
| Phase 8: 10 polished levels | Planned | Benchmark race first, then deliberate difficulty and scenery variety |
| Phase 9: audio and effects | Planned | Licensed assets, event-linked feedback, suitable voice/landing/celebration reactions |
| Phase 10: optimization, QA, platforms | Planned | Responsive touch/keyboard UI, representative device testing, stable builds |

The approved Alpine approach combines a procedural spline road deck, markings, shoulders and terrain with CC0 asphalt textures, instanced scenery and selected roadside kit parts. The existing course defines the shared layout and collision geometry. [Asset credits](../CREDITS.md)

The authoring schema and manual checks cover the configurable road and Phase 4E environment zones. [Configurable Road System](CONFIGURABLE_ROAD.md)

Phase 4F–4I is a proposed sequence. Prioritize the benchmark race and approve each phase's open mechanics before implementation. Confirm audio asset scope before starting audio work.

## Suggested environments — not locked
Alpine Valley (intro), Coastal Rush (curves/traffic), Desert Canyon (steep/rocks), Frozen Peaks (traction), Urban Downhill (technical corners/traffic). Reuse content intelligently. No commitment to two levels each or to any particular hazards.

## Decision gates
1. Before implementation: clarify requirements and acceptance criteria.
2. Before expanding systems: confirm actual race feel with visual checks.
3. Before content multiplication: ensure reusable configuration, stable mechanics and benchmark race.
4. Before launch: validate save handling, accessibility, performance, asset licenses and platform adapters.
5. No currently approved fixed delivery timeline, revenue outcome, or requirement to ship hundreds of levels. Prior 16–27 working-day/roughly 30-day estimates were preliminary only.

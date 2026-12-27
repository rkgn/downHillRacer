# Downhill Racer — Development Roadmap
Snapshot: 27 December 2026. This is a priority plan, not a time commitment.

## Approved sequence

Follow these priorities without changing approved screens or gameplay. Each later phase still needs its own implementation request.

1. **8A and 8A.1** · [Campaign publishing and release corrections](PUBLISHING.md) implemented, manual acceptance pending.
2. **10A** · Performance engineering and optimization.
3. **10B** · Save reliability and mobile diagnostics.
4. **8B** · Create and polish the first ten production levels. Postponed until the owner is ready to create and test them manually.
5. **6C** · Final economy and equipment balancing after representative production levels exist.
6. **5** · Traffic, city roads and dynamic obstacles. Deferred until suitable assets are available.
7. **9** · Audio and presentation polish.
8. **10C** · Platform integration and release QA.

## Current checkpoint
Architecture, core racing, board performance, purchased speed boosters and magnets have been developed. The user accepted the current obstacle collision experience and tested and approved the Phase 4 Alpine visual prototype on `feature/racing-mechanics`.

Phase 4E implementation is complete at `5336c68`. The [project handover](PROJECT_HANDOVER.md#phase-4e-implementation-and-verification) records regression fixes and distinguishes user-tested outcomes from outstanding verification.

The user accepted Phase 4G.2 terrain clearance and Phase 4G.3 shared collision and rival behavior. Phase 4F adds ordered road stages, physical flight and checkpoint recovery in a two-jump unified debug variant. [Phase 4F benchmark and manual checks](STAGED_RACING.md)

Phase 6A through 6A.3 were manually accepted. The subsequent purchase change automatically equips the new board and respects later manual selection. The garage and equipment systems run on the existing Alpine race and the unified debug route. [Equipment configuration, benchmarks and review](EQUIPMENT.md)

Phase 6B implements campaign selection, chapter progression and race payouts on the existing Alpine race and a six-level debug fixture. Phase 6B.1 adds animated victory and defeat using the live race scene. New payouts use one coin per pickup. The 2× Coins action stays visible on both results. These corrections await manual review. Review portrait results, the campaign and cross-course navigation before Phase 6C balancing. [Campaign and acceptance checklist](CAMPAIGN.md)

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
| Phase 4F: cinematic disconnected-road jumps | Implemented and user-accepted | Preserve both jumps, checkpoint recovery and the existing race flow |
| Phase 4F.1: cinematic jump and grab polish | Implemented and user-accepted | Preserve sustained grabs and landings on the extended benchmark jumps |
| Phase 4F.2: advanced ramps and aerial stunts | Implemented, rendered review pending | Review left and right rolls, upright touchdown, and ordinary and cinematic trick preservation |
| Phase 4G: tricks, environment routes and barriers | Implemented, landing and barrier clearance accepted | Keep verifying trick poses on all four rigs |
| Phase 4G.1: terrain, track complexity and competitive rivals | Implemented, rendered review pending | Check the hairpin, rolling terrain, boundary readability and race balance on the unified route |
| Phase 4G.2: terrain clearance and rival difficulty | Terrain and general gameplay accepted | Preserve road clearance and equal starter equipment in the benchmark |
| Phase 4G.3: rival collision integrity and difficulty progression | Implemented, rendered review pending | Verify the shared contact response in play and review rival difficulty before expanding content |
| Phase 4H: Jump and Collectible Experience | Implemented; rendered acceptance pending | Denser ground trails, three airborne trails at each existing ramp, airborne magnets, pickup feedback and existing ramp polish |
| Phase 4I: presentation polish | Planned | Improve camera, original sounds, posters, signs and roadside details within approved asset scope |
| Phase 5: traffic, advanced obstacles and shortcuts | Postponed | Configurable dynamic hazards and transitions with the existing handling model |
| Phase 6A: skateboard shop, ownership and attribute upgrades | User accepted | Buy, own, equip and independently upgrade boards. Verify coin progression and optional race qualification |
| Phase 6A.1: premium portrait garage | Visually accepted | Live workshop preview, upgrade states and Race action |
| Phase 6A.2: independent upgrade validation and garage sizing | User accepted | Compare each upgrade in the unified route and verify the compact layout on portrait devices |
| Phase 6A.3: perceptible equipment balance | User accepted | Identify the starter presets by feel and confirm Tier 2 specialties |
| Phase 6B: campaign progression and rewards | Implemented, manual review pending | Configurable level and chapter entry, position-based records, defeat pickups, result navigation and optional rewarded-ad foundation |
| Phase 6B.1: animated race results | Implemented, rendered review pending | Live equipped rider and board, rank and stars, animated payout, always-visible optional 2× Coins with eligibility checks and portrait-safe actions |
| Phase 6C: economy balancing | Planned | Validate human coin yield, upgrade pacing, race difficulty and a progression path through ordinary play |
| Later Phase 6: cosmetics and broader economy | Planned | Configure additional shop categories after validating equipment progression |
| Phase 7A developer Level Studio | Owner accepted | [Dedicated forms, road-local placements, layout summary and isolated game playtests](LEVEL_STUDIO.md) |
| Phase 7B automatic level generation | Owner accepted | Single and multiple editable drafts, automatic seeds, difficulty presets and actual object counts |
| Phase 7C diagnostics | Implemented, interactive review pending | [Race and landing simulations, difficulty, equipment, earnings, generator improvements and batch comparison](LEVEL_STUDIO.md#analyze-level) |
| Phase 8A campaign publishing | Implemented, manual review pending | Reviewed packages, local preview, explicit atomic apply and revision checks |
| Phase 10A and 10B | Planned | Performance engineering followed by save reliability and mobile diagnostics |
| Phase 8B production level authoring | Postponed | Benchmark race first, then 10 polished levels with deliberate difficulty and scenery variety |
| Phase 9 audio and presentation | Planned | Licensed assets, event-linked feedback, suitable voice/landing/celebration reactions |
| Phase 10C platforms and release QA | Planned | Responsive touch/keyboard UI, representative device testing, stable builds |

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

# Downhill Racer — Project Handover
As of 27 December 2026. Start here when opening a new chat.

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
- The legacy Alpine power-up fixture remains available at `/?debug=1&boosters`. Five charges reset on retry and activate with B or the HUD. `src/content/powerUpTest.ts` has 11 magnets, 80 background coins and trails starting 2 m after magnets with 6 m spacing for up to 180 m. Use the zones fixture for current milestone acceptance.
- A rider immobilization bug caused a blocked push animation, zero speed and a later fall. The intermediate threshold-based fall fix was rejected after low-speed impacts could trigger a fall. The implemented and user-accepted rule halves current speed once per obstacle or roadside encounter, clears the rider smoothly to the side and resumes racing immediately. Obstacle contact has no fall, remount or recovery delay.
- The user tested and approved the Phase 4 Alpine visual prototype on `feature/racing-mechanics`. The hybrid approach uses a procedural spline deck, paint, shoulders and terrain with CC0 asphalt textures, bridge rails at selected bends, warning signs, instanced roadside scenery and layered snow ridges. The existing course still supplies the layout and collision geometry. Git tracks the runtime derivatives in `src/assets/alpine/` and ignores the original downloads in `asset-source/`. [Asset credits](../CREDITS.md)
- Prototype verification recorded Chrome chase-camera checks at launch, through rail and ramp sections and at the finish, including a continuous run at 94 km/h on high. Production preview on low was inspected at 93 km/h through the second rail section. The road/terrain probe passed at 123 points on each preset. All 23 race tests, TypeScript and the production build passed. Hardware frame timing on a representative mobile device remains unrecorded.
- The Phase 4D configurable-road and rider animation checkpoint is `02d3a56`. The user approved the wider-road barrier-penetration fix and broadly accepted the animation pass. Carves take priority over high-speed tuck, clip interruptions blend, deck contact follows push, bank and flight, and the Alpine ramp follows the simulation curve. Node verified all four native clip sets and all 35 tests passed, including obstacle and roadside speed-loss regressions. TypeScript and the production build passed. Width, curve, gradient and banking tuning, detailed visual checks and physical-device performance remain open.

## Phase 8A.1 release readiness · 27 December 2026

The global results offer covers all positive race earnings. Developer playtests and the [ad-free tester build](CAMPAIGN.md#ad-free-tester-build) use isolated test rewards. Production still has no ad delivery provider. The button stays visible and disabled there.

[Publish Levels 1–10 around Alpine](PUBLISHING.md#complete-levels-110-around-alpine) describes the nine additions, human approval, preview and local apply. The registry still contains no additions. The default two-star sequence includes built-in Alpine once 8 exists. Saved unlocks, completions and explicit rules remain valid.

Verification passed for 9 publication, 25 Studio and 113 racing tests, TypeScript and one production build. The temporary batch exercised all ten home markers, payouts, unlocks and replay. Tester mode ran through the game in a Vite module test. The separate tester distribution was not built. Vite retained the font path and large chunk warnings. The runtime stylesheet exists in the output.

Manual review of Studio, downloaded commands, tester build and rendered path/results remains pending. No final levels were authored or published. Phase 10A has not started.

## Phase 8A handover · 27 December 2026

Implemented on `feature/racing-mechanics` with the existing Phase 7C changes retained. [Publishing guide](PUBLISHING.md) covers selection, validation, manual playtest approval, export, preview and local application. Replacements require an up-to-date published copy and explicit confirmation. No demonstration levels were published. Production still contains Alpine Level 9 alone.

Automated checks passed for 8 publication tests using temporary fixtures, 25 Studio tests, 112 racing tests and one production build with TypeScript checking. The output scan found no editor labels, Studio storage keys or worker paths. Vite retained the large chunk and font stylesheet warnings. The built stylesheet exists. Serialized course bytes ship in the bundle. Only the requested course is decoded.

**Next action** · Owner to review publication manually in a disposable working copy, including approval reset, replacements, the map beyond ten positions and reload with prior progress. Browser and visual checks remain pending. [Approved sequence](DEVELOPMENT_ROADMAP.md#approved-sequence) puts 10A and 10B before postponed 8B. No later phase has started as part of this work.

## Phase 7C handover

The owner rejected the previous schema inspector. The replacement uses six dedicated screens, automatic IDs and seeds, road-local objects, an ordered road summary and single or multiple generation. Launch `npm.cmd run studio` and open [the local Studio](http://127.0.0.1:4174/tools/level-studio/). Start with New Level and Save & Playtest. Follow the [owner checklist](LEVEL_STUDIO.md#owner-acceptance-checklist).

The owner accepted Phase 7A and 7B. Phase 7C is implemented on `feature/racing-mechanics`. Interactive comparison of [Analyze Level and Analyze Batch](LEVEL_STUDIO.md#analyze-level) with human runs is pending. No browser or screenshot verification was performed. No generated levels were published. Phase 8B and economy balancing remain pending.

On 27 December 2026, 25 Studio tests including five analysis checks, 112 racing tests, standalone TypeScript and one production build passed. A scan of production JS and HTML found no Studio labels, worker paths or Studio storage keys. Vite retained the font-path and large-chunk warnings. The built font stylesheet exists. Node warned about unavailable browser storage. The analysis test rejects any storage access and compares repeated reports and source drafts.

Seed 811, default three-road 1,000 m presets, eight runs each. Easy with two rivals averaged 39.04 s and 182.25 replay coins. Expert with two gaps and seven rivals averaged 42.24 s, six podiums and 177 replay coins. All runs finished. Expert had 19 obstacle hits, one boundary hit and three misses or out-of-zone landings. Both slow cinematic trials came down within 3 m of the start of the landing area. The estimates are scenario comparisons. Confirm the actual approaches and race duration manually before tuning.

Correction verification on 27 December passed 20 Studio tests, 112 race tests, standalone TypeScript and one production build. The output scan found no editor paths, labels or storage keys. Vite retained its public font path and large chunk warnings. The stylesheet exists in the output. Node reported that browser local storage was unavailable during the Studio suite. Storage doubles cover round trips and isolation. No browser or screenshot checks were run.

Implemented global corrections pay one wallet coin per collected coin before bonuses, keep **2× Coins** visible on both results and credit eligible earnings once after confirmed completion. Buying equips the skateboard. Later manual selection persists with purchased upgrades. Preserve balances, historical claims and approved screen designs.

## Prior results acceptance still pending

Run the Phase 6B.1 rendered results checks on `feature/racing-mechanics`. Review all four placements and the ad controls on a short portrait device, then finish a real race to check the transition from coasting. [Direct previews and manual checks](CAMPAIGN.md#direct-results-previews)

## Phase 6B.1 results presentation

- The approved mockups guided the full-screen portrait results. The implementation reuses the live finish area and equipped rider, with rank-specific treatments, earned stars, reward animation and scoped navigation. The existing campaign payout and ad claims supply the values. [Presentation and animation limits](CAMPAIGN.md#phase-6b1-animated-results)
- The current models support the native upright celebration, a third-place nod and a disappointed idle with a bow. The visual framing, materials, readable layout and physical-device touch behavior still need user review. The direct result previews use the existing campaign debug save.
- Twenty-nine focused regressions, standalone TypeScript and one production build passed. The font stylesheet and bundle-size warnings persist. [Verification details](CAMPAIGN.md#automated-verification)

## Phase 6B implementation

- The approved path-based home from `fd360f2` is restored. The map's configured markers show saved stars and launch the selected course. Production still races Alpine Level 9, and the other production markers indicate future races. Six development levels exercise the existing progression, equipment and staged-course rules. Manual portrait checks and rendered course switching are pending.
- The old payout placed pickups inside the podium condition. The new finish transaction credits pickups on every completed run, preserves best stars and fastest time independently, and records one claim per attempt. The existing production key and board catalog carry forward. Debug campaign wallets and ad outcomes use separate save slots.
- Optional debug ads exercise once-only race bonuses and chapter unlocking. Chapters opened by a video still enforce race qualification and later level gates. Production uses the unavailable provider. Phase 5 remains postponed. Phase 6C balancing remains planned. [Phase 6B configuration and acceptance](CAMPAIGN.md)
- All 107 race tests, standalone TypeScript and one production build passed after restoring the path. Coverage includes automatic selection on returning Home, replay routing and the fixed-step development campaign. The build retained the font stylesheet and large-bundle warnings. [Automated verification](CAMPAIGN.md#automated-verification)
- Phase 4F.2 remains pending rendered acceptance. Both full-body rolls, foot contact, stable chase view and upright touchdown are available on the original staged route. [Repeatable approaches](STAGED_RACING.md#repeatable-ramp-checks)

## Phase 6A.3 perceptible equipment

- The 108 km/h observation came from the common 30 m/s pad ceiling on both starter setups. The HUD converts actual simulation speed. The revised pad and near-miss ceiling now carries the board's speed gain within the authored 35 m/s bound. Wind and speed lines respond to actual pace above 108 km/h.
- Configurable upgrade ranges widen all six starter tracks. Summit Speed has an immediate straight-line specialty and Ridge Carver an immediate cornering specialty. Course rivals retain explicit legacy profiles. Purchased boosters cap at normal board speed, and an obstacle impact still halves speed exactly once.
- The presets `equipment=stock` and `equipment=max` use the same zones course and seeded rival field. The full zones replay improved from 53.13 to 45.29 s, and the first second of the controlled Recovery comparison improved from 16.77 to 19.74 m/s. The user confirmed manual acceptance of Phase 6A through Phase 6A.3 in the Phase 6B brief. [Benchmark and A/B instructions](EQUIPMENT.md#phase-6a3-perceptible-equipment-comparison)

## Phase 6A.2 equipment and compact layout

- All six attributes were compared one at a time on all three boards. Stability now attenuates rider-contact drift on the road and in cinematic flight. Recovery continues to multiply positive drive after the lateral exit, on a 1.6 s impact clock independent of contact animation. The obstacle and rail speed penalty remains exactly half per encounter.
- The garage uses measured space between its header and footer to compact the showroom, heading and spacing while keeping 44 px upgrade controls. The center panel handles longer unlock requirements and short-screen overflow. Browsing back to an owned board resets that panel's scroll position.
- The isolated zones fixture accepts `maxAttribute` for one maxed upgrade track. Existing catalog values, stores and progression gates continue to apply. 55 focused tests, standalone TypeScript and one production build passed. Vite retained its font stylesheet and bundle-size warnings. The user later accepted Phase 6A.2. [Results and verification steps](EQUIPMENT.md#phase-6a2-independent-upgrade-measurements)

## Phase 6A.1 garage redesign

- The full-screen Shop uses the approved navy, cyan, lime and gold direction. It reuses the existing board model, coin artwork and Alpine image with a procedural display platform and workshop. The player can browse with arrows, keyboard or a quick swipe, and drag to spin the preview.
- Six segmented upgrade rows show the configured prices and caps. The Race button uses the equipped board and the same entry checks as Play on the map. Soft recommendations and hard blocks now use a readiness meter and plain-language feedback.
- The preview uses one context per open garage, pauses out of view, and cleans up on close. Verify crop, lighting, safe areas, touch gestures and the layout on hardware. [Manual garage checks](EQUIPMENT.md#manual-verification)
- Sixteen focused regressions, standalone TypeScript and one production build passed. The build reported the existing font stylesheet and bundle-size warnings. The user subsequently accepted the design visually and requested the Phase 6A.2 scrolling correction.

## Phase 6A implementation and verification

- The branch started clean at `e3f698d` on `feature/racing-mechanics`, with Phase 4F.2 already implemented. Equipment uses the existing stock attributes and board assets. The production race keeps open equipment eligibility.
- The Shop tab supports browsing and previewing the catalog, purchasing and equipping boards, and upgrading individual attributes with coins. Save migration retains progression, coin balance and booster stock. The equipment fixtures have isolated saves and test recommendations, hard requirements and low funds.
- All 89 race tests passed, including eight new equipment tests and existing stunt, collision, booster and progression checks. Standalone TypeScript and one production build passed. Vite retained the existing font stylesheet and bundle-size warnings. The user later accepted Phase 6A. [Configuration, measured runs and debug URLs](EQUIPMENT.md)

## Phase 4F.2 implementation and verification

- Phase 4F and Phase 4F.1 were manually accepted. Phase 4F.2 adds configurable ramp geometry and both full-body roll directions on the staged debug route. The original standard ramp and both cinematic grabs are still available. Rendered acceptance of the new stunts is pending.
- At a 25 m/s setup the two full-body jumps lasted 1.804–1.806 s on the Alpine ramp and 1.562–1.564 s on the Snow ramp. All four native rigs passed planted-foot and shared-rotation checks. Slower approaches used existing grabs and landed. [Measured flights and manual checks](STAGED_RACING.md#phase-4f2-advanced-ramps)
- All 21 focused regressions, standalone TypeScript and one production build passed. Vite reported its existing font stylesheet and bundle-size warnings.

## Phase 4F.1 implementation and verification

- The user manually accepted Phase 4F. Phase 4F.1 extends the cinematic jumps to 42 m and 46 m across, with 29 m and 34 m drops and per-connection trick eligibility. The extended benchmark holds Indy and Melon grabs through the main flight and releases before landing. Ordinary ramps retain both flip tricks.
- The deterministic starter-board benchmark landed all 26 rival attempts. The longer gaps and poses await rendered review. [Measurements](STAGED_RACING.md#measured-benchmark)

## Phase 4F implementation and verification

- The user manually accepted Phase 4G.3. Phase 4F adds serializable stage and connection definitions, two genuinely disconnected benchmark jumps, world-space flight, swept landing and missed-jump recovery. The existing zones layout remains available at the standard debug URL.
- The uncapped seed-811 replays completed both jumps for every rider with three and ten rivals. All 26 rival jump attempts landed. The rendered results, including the terrain cut and camera transitions, await user testing. [Measurements and limitations](STAGED_RACING.md)
- All 37 focused regressions, standalone TypeScript and one production build passed. Vite reported the existing runtime font stylesheet and bundle-size warnings.

## Requirement 18 race rating and variable rival counts

- Approved and implemented on `feature/racing-mechanics`. Each course sets its rival list and can reuse the same character with distinct participant IDs. The production and benchmark lineups each contain three rivals. The live HUD shows rank, field size and the associated star rating. The first three finishers earn 3, 2 and 1 stars respectively. Fourth and lower earn 0 and lose.
- The earlier map used a 30-star boss gate and a podium-only coin payout. Phase 6B replaces the map placeholders with configurable campaign entries and credits pickups after defeats. Existing map records and personal bests carry forward. [Current rules](CAMPAIGN.md)
- All 71 tests, standalone TypeScript and the production build passed. Regressions cover a solo race through a seven-participant field, AI contact and ramp handling with additional riders, finish order, HUD ordinals, saved records, rewards and retries. Vite reported the existing runtime font stylesheet and bundle-size warnings. Rendered HUD and larger-grid gameplay await user review.

- The unified debug URL accepts `&rivals=0` through `&rivals=23`. Larger fields reuse character rigs with unique IDs and staggered start rows. Four focused tests, TypeScript and one production build passed. The 11-rider grid awaits rendered review. [Manual checks](RACING-MECHANICS.md#race-ratings-and-retry-acceptance)

## Phase 4G.3 implementation and verification

- The user accepted Phase 4G.2 terrain clearance and general gameplay. Phase 4G.3 addresses a collision blind spot shared by the player and rivals. The old footprint assumed the board always pointed along the obstacle's road frame, which could miss the nose or tail of an angled board. The fixed step now sweeps the actual heading-dependent footprint and replans blocked exits. Coasting also checks physical contacts. Each obstacle or boundary encounter charges an exact 50% speed loss once.
- The course race grid assigns character, board and driving profile independently. The benchmark retains the starter board and common launch for all riders. The advanced test swaps only Zip's equipment. Its existing speed board uses 35 m/s max speed, 1.35 acceleration, 0.80 handling, 0.90 stability, 1.24 recovery and 1.15 landing control. This is a test fixture.
- Three starter-equipped seeds and one advanced variant used the unified course, identical autopilot inputs, road pads enabled and purchased boosters unused. A repeat of seed 811 reproduced the results. Each cell gives finish time in seconds, obstacle hits and boundary hits.

| Seed and equipment | Mia | Frost | Zip |
| --- | --- | --- | --- |
| 811, starter | 59.337 / 1 / 2 | 56.196 / 0 / 0 | 57.917 / 3 / 2 |
| 2034, starter | 60.806 / 1 / 2 | 57.666 / 0 / 1 | 56.220 / 1 / 0 |
| 4261, starter | 59.288 / 3 / 1 | 57.422 / 1 / 0 | 57.617 / 3 / 2 |
| 2034, advanced Zip | 61.890 / 2 / 3 | 56.478 / 0 / 0 | 53.252 / 4 / 0 |

- Automated coverage includes direct, edge and oblique hits at up to 34.9 m/s for the player and all three rivals, airborne clearance, both roadside boundaries, equipment and profile effects, and finish coasting. The banked turn comparison found more boundary contacts with the aggressive poor-handling setup than with either improved handling or the technical driving profile. With manual steering inputs in the replay harness, the starter player won in 53.13 s with road pads and 55.12 s without them. Both runs had zero player obstacle and roadside impacts.
- All 66 race tests, standalone TypeScript and one production build passed. The user subsequently accepted Phase 4G.3 in rendered play.

## Phase 4G.2 implementation and verification

- Phase 4G.1 manual review identified terrain intrusion and two rivals pulling ahead. Scenery previously relied on placement origins and terrain elevation relied on independent grid vertices. Phase 4G.2 protects whole terrain cells and checks each decorative footprint against the whole road and barrier corridor. The authored route, mountain assets and collision response are retained.
- The debug benchmark now uses starter equipment and an equal launch cadence. Rival profiles vary decisions and steering response. Physical acceleration and recovery come from the board. Production roster and performance settings retain their previous values.
- Seeded normal benchmark with purchased boosters unused and road pads active. The player finished at 53.13 s with 0 obstacle, 0 boundary and 2 rider contacts. Mia finished at 58.77 s with 1 obstacle, 0 boundary and 7 rider contacts. Frost finished at 56.83 s with 1 obstacle, 0 boundary and 1 rider contact. Zip finished at 57.53 s with 2 obstacle, 1 boundary and 6 rider contacts. Rider contacts are counted per rider. The player also won with road pads disabled at 55.12 s.
- The 60-test suite and the additional focused overspeed test passed, along with TypeScript and one production build. The user subsequently accepted terrain clearance and the general gameplay improvements.

## Phase 4G.1 implementation and verification

- The user confirmed satisfactory barrier clearance and landings, and improved environment graphics from Phase 4G. Phase 4G.1 is implemented on `feature/racing-mechanics` and awaits rendered review.
- The unified benchmark is now 1,332 m across 14 sections, with an Alpine hairpin, rolling desert wash and rock canyon, narrow farm S-bends, and a snow descent with exposed asphalt. Section boundary styles use the existing shared collision faces. The existing ramp and pickups sit on a straight downhill run-out in the canyon. The benchmark contains 425 ground coins, 30 airborne coins and 12 magnets.
- The optional benchmark rival profiles plan pace from curvature and board handling. In the seeded replay, rivals finished in roughly 52–58.5 seconds with actual obstacle and edge contacts. The technical rival completed a clean run and took the same half-speed penalty when approached into either edge in controlled tests. Normal production content retains its prior configuration.
- All 56 automated tests, standalone TypeScript and one production build passed. Vite reported the existing runtime font stylesheet and large bundle warnings. Appearance, invisible edge readability and difficulty with a human player still need manual review.

## Phase 4G implementation and verification

Work is uncommitted on `feature/racing-mechanics`. The user approved contextual tricks, distinct routes and another correction for recurring rail penetration. The exact route dimensions, trick thresholds and pose tuning are implementation choices awaiting manual review.

- At the Phase 4G checkpoint the 828 m unified fixture used ten sections and six surface families, with 356 ground coins and 30 airborne coins. Phase 4G.1 supersedes this debug layout.
- Earlier clearance estimated a single local rail direction and used a board footprint that omitted body lean. Separate rail boxes and imported mesh chords could disagree with that estimate. The simulation and renderer now share sampled inner faces. Contact sweeps test individual finite spans and the pose solver accounts for rail proximity. Obstacles and roadside contacts retain one exact 50% speed loss, lateral clearance and continued riding.
- Both existing ramps support Ollie, Indy, Melon, Kickflip and Heelflip. The four native rigs retain their original clips. The deck assembly rolls separately for flips. Arm and leg reach, grip and timing are procedural. This adds no trick rewards, new controls, disconnected jumps or missed-jump rules.
- All 53 race tests, TypeScript and one production build passed. Coverage includes a banked 16 m to 6 m taper, raycasts at the bridge seams, sampled rider meshes near rails, four-rig contact checks, five controlled ramp approaches, pickups, save isolation and normal and capped full races. Vite still reports the runtime font stylesheet and large JavaScript chunk warnings.
- No browser or screenshot checks were run. Surface shading, terrain transitions, animation quality, clipping during play and physical-device performance await user testing. The flight estimate is tuned for existing downhill ramps. Recheck it before authoring uphill landings.

## Jump and Collectible Experience implementation

- The production Alpine course contains 389 ground and 30 airborne coins. Before Phase 4G the unified zones course contained 357 ground and 30 airborne coins. It retains its regular four-rider race and five isolated booster test charges per retry. Both existing ramps have three authored air trails and a midair magnet. Use the uncapped route to check the reference flight.
- Node loads all four production GLBs and verifies compatible Jump, Air and Land clips, foot contact through ramp preparation and landing, and return to tuck. All four rigs have 51 bones. Zip uses 154 channels in each of those clips, has different rest transforms and samples its own slightly longer clips. The polish uses native motion and the existing foot solver. The rendered quality of compression and blending still needs user review.
- All 50 race tests, standalone TypeScript checking and one production build passed. Tests cover neutral approaches to the centre air trail on both courses, exactly-once ground and air rewards, in-flight magnet and booster overlap, camera easing and debug save isolation. The build reported the existing font stylesheet and chunk-size warnings. Rendered gameplay and physical-device performance await user testing.
- The Jump and Collectible Experience used the existing connected-road ramp. Recheck practical coin yield and payout before economy tuning. Rewards and additional assets require separate approval.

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

> Continue Downhill Racer on feature/racing-mechanics with GPT-6.2 Sol at Medium effort. Read AGENTS.md, the requirements, the handover and docs/PUBLISHING.md. Review the owner's Phase 8A manual findings. Preserve the approved Alpine race, garage, racing rules, saves and uncommitted changes. Follow AGENTS.md for testing, asset approval and branch rules. Keep publication tests in temporary fixtures.

## Updating this handover
After a meaningful milestone record date, actual branch/commit if known, implemented vs approved vs proposed, manual visual outcomes, unresolved defects, updated decisions and exactly one next action. Remove obsolete rules or annotate superseded decisions. Do not claim repository files updated unless actually edited.

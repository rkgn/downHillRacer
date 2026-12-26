# Downhill Racer — Racing Mechanics and Acceptance
Snapshot: 26 December 2026. Companion to MASTER_REQUIREMENTS.md.

## Locked driving model
Automatic launch/push, gravity-influenced acceleration and tuck; manual directional control. No automatic path following, no lanes. No mandatory brake/accelerator/tuck/jump buttons. Desktop steering and touch share the simulation. A player must steer through a curve and cannot coast around the bend without input. Steering-related speed loss is proportional to actual turning, with handling as a factor. Preserve current satisfactory straight acceleration.

## Locked collision encounter contract
1. Detect genuine contact using collision geometry consistent with visible object.
2. Read current simulation speed at that instant.
3. Apply exactly 0.5 multiplier once for the encounter (not once per frame).
4. Smoothly physically redirect toward a clear side, separate rider from obstacle/boundary and continue race immediately.
5. Resume normal acceleration without a separate waiting/recovery state.
6. No obstacle-related falling, stumbling, remounting, restart, forward teleport or pass-through. Preserve all race state.
7. Prevent a persistent encounter from becoming a zero-speed deadlock. Keep parameters in existing configuration, not scattered constants.

This supersedes past threshold-based falls, the 90% forward-motion-loss trigger and the sustained barrier cap. The initial half-speed loss is independent of stability. Recovery may affect ordinary acceleration after contact without a waiting period. Off-course hazards and outcomes for future missed gap jumps require separate rules.

### Rider contact

Player–AI and AI–AI pairs sweep their relative positions during each fixed physics step. The solver removes inward movement while allowing a rider to slide past once there is clearance. It checks the fence and obstacles when correcting positions. The existing 12% base speed loss still scales with board stability, with the existing lateral impulse and contact lean. The penalty applies once until the pair separates beyond the release margin. A rider sufficiently high above another can clear the contact. Obstacle and roadside encounters follow the independent half-speed rule.

### Focused visual acceptance matrix
Example controlled entry speeds (not board-specific mandatory values):
| Case | Low 20 km/h | Medium 50 km/h | High 90 km/h |
|---|---:|---:|---:|
| Direct cone/solid obstacle hit | 10 | 25 | 45 |
| Edge hit | 10 | 25 | 45 |
| Roadside hit | 10 | 25 | 45 |

Measure speed at the collision event, not several frames afterward during normal acceleration. For all cases: smooth clearance, no blocking or overlap, no fall/stumble, no forward teleport, timer/progress retained. Repeat contact and disengagement to verify a new encounter incurs a new single penalty. Use controlled/debug simulation and render/inspect it; do not depend solely on manual keyboard precision. Report unavailable visual checks, not fabricated success.

## Booster checks
- Road pads behave as before; purchased boost is separate.
- At 25/40/80/95/99 km/h for a 100 km/h board, owned consumable can be activated; at or above 100 it is disabled. Equivalent proportions for other board max speeds.
- Targets normal max up to configured 4 seconds, never increases max. Collision/steering penalties apply; invalid activation does not consume charge.
- UI shows correct inventory, active countdown, last charge at zero until expiration; no steering triggered by tapping icon.
- Retry test stock from isolated test config; production stock persists without debug grants.
- Simultaneous magnet/boost works; coins visually fly to rider, awarded exactly once. Expiry stops attracting new coins.

## Visual polish
Rider and board synchronized during launch, cruise, tuck, steering, flight, landing and finish; rear foot touches road during push, front stays on deck. No animation loops while physically blocked. Smooth camera, natural riding stance and leaning; keep assets and debug controls. Any new kick animation must be verified against actual character rig and clip set first.

### Rider animation pass

The old selector chose Tuck before checking steering. A deterministic Alpine replay spent about 45–49 seconds per rider in Tuck, including about 11–13 seconds per rider above the old carve threshold. Frost and Zip have particularly subtle motion in that clip. All four native clip sets bound and advanced when sampled on their own rigs.

Hero, Mia, Frost and Zip share the same presentation rules. Idle and the countdown crouch lead into the timed push. Foot braking uses the contact pose from Push. Sustained steering selects a directional carve before high-speed tuck, with a lower exit threshold to avoid switching on small steering corrections. Jump, Air and Land follow simulation phase, including a crossing in midair. First place celebrates, second place briefly celebrates, and the other finishers coast into Idle. Existing facial expressions remain in use.

| Asset | Native clips | Tracks per clip | Rig notes |
| --- | ---: | ---: | --- |
| Hero | 11 | 53 | 51 bones and 21 facial morphs |
| Mia | 11 | 55 | 51 bones and 21 facial morphs. Push includes additional thigh translation tracks. |
| Frost | 11 | 53 | 51 bones and 21 facial morphs. Tuck is especially subtle. |
| Zip | 11 | 154 | 51 bones and 21 facial morphs. Shorter leg proportions and baked translation, rotation and scale tracks. |

Each rider uses its own clip set and calibrated deck anchors. The existing Jump, Air and Land clips contain vertical travel for a free jump. Presentation removes the shared shoe lift before solving deck contact because the simulation already moves the board through flight. The Alpine ramp keeps its wood and supports and now follows the shared tapered ramp curve. Sole contact is solved frame by frame. Push-foot sliding, pose quality and mobile frame timing still need manual review.

Phase 4E preserves takeoff when contact moves a rider over the ramp lip. Jump and Land one-shots sample the simulation timers, including frames that span multiple physics steps.

### Manual rider acceptance

1. Start Vite with `npm.cmd run dev` and select PLAY on `/?debug=1&course=zones`. Watch the grid, all three rivals' launches and the first stretch at speed. Check the left foot stays forward on the deck while the right foot contacts the road and returns. Use `window.__DL.stance()` to inspect each rider's clip. Add `&maxSpeed=40` for a separate pose review.
2. Steer both ways at speed and release. Check sustained carves, return to tuck or cruise, and Frost and Zip's body motion. The Alpine reference at `/?debug=1` also supports the diagnostic helper `window.__DL.autopilot(true)` to keep the debug player with the field for comparisons.
3. Approach the ramp normally or use `window.__DL.skipTo(window.__DL.state().rampStart - 6, 18)` in the zones race. Check board and shoe contact, takeoff, flight, landing compression and the finish pose. Watch a passing attempt and side-by-side steering for player–AI and AI–AI clearance, natural lean and continued movement. Compare contact near both rails and at the banked obstacle. [Controlled regression steps](CONFIGURABLE_ROAD.md#manual-acceptance)
4. Check both banks, the widening seam and the flat bridge. For focused narrow-width and HUD checks use `/?debug=1&course=road` and `window.__DL.skipTo(195.3, 15)`, then repeat at `296.8`, `430` and `510`. For a controlled rail encounter there, use `window.__DL.skipTo(505, 25, 6.4)` and steer toward the rail. Look for one speed penalty, smooth clearance and immediate continuation in a riding pose.
5. Complete the unified race, including terrain and lighting transitions, boosters, magnets, coins, finish and retry. Compare zone transitions at both graphics presets. Repeat at the low preset on a representative physical phone and record frame timing and animation quality.

The user performs rendered checks manually. Follow [AGENTS.md](../AGENTS.md) for automated implementation checks and browser authorization.

## Jump and Collectible Experience acceptance

1. Run `npm.cmd run dev`. Open `http://127.0.0.1:4173/?debug=1&course=zones` (use the port Vite prints if different) and select PLAY. Make a normal-speed run across Alpine, desert, countryside and snow. Check straight, curved, staggered and parallel ground trails, with clearance over changes in grade and bank, beside rails and around obstacles. Check that each pickup disappears promptly and adds to the existing HUD count.
2. For a repeatable uncapped ramp approach, start a fresh run and enter `window.__DL.skipTo(window.__DL.state().rampEnd - 6, 21, 0)` in DevTools. Speed is in m/s. Release steering through the lip from this controlled start. Look for three visible airborne rows, direct centre pickups, midair magnet activation, and curved pulls of ground and airborne coins. Press B or tap the booster button while the magnet is active and the rider is below normal board maximum. Inspect `window.__DL.state().pickups` for the total collected, airborne coins taken and whether the airborne magnet triggered.
3. Follow all four riders through the ramp in a full run. Check late approach crouch, deck and shoe alignment, airborne posture, landing compression and return to riding or tuck. Verify that the camera keeps the ramp and landing visible without a jolt. Repeat pose review with `&maxSpeed=40`; use uncapped speed for the reference air trail.
4. Finish and retry. Confirm the booster count returns to five, pickups reset, and debug results leave production inventory and rewards intact. Repeat a dense pickup segment on low graphics and record physical-phone frame timing. Compare coin visibility and feedback in the sand and snow zones as well as on Alpine.

## Phase 4G manual acceptance

Use the [uncapped unified race](http://127.0.0.1:4173/?debug=1&course=zones) and select PLAY. Start each approach on a fresh run for repeatable pickup and boost state. In DevTools call `window.__DL.skipTo(window.__DL.state().rampEnd - 6, 27, 0.4)` and release steering. Substitute the speed and lateral offset below for each case. `window.__DL.stance().hero.local` reports the clip, trick and deck roll.

| Speed (m/s) | Offset (m) | Expected presentation |
| --- | --- | --- |
| 11 | 0 | Ollie with knee tuck and both feet close to the board |
| 21 | 1.25 | Indy with the right hand at the toe edge between the feet |
| 21 | −1.25 | Melon with the left hand at the heel edge between the feet |
| 27 | 0.4 | Kickflip with toe-side flick |
| 27 | −0.4 | Heelflip with opposite flick and roll |

The takeoff estimate uses lip height, vertical impulse and fixed-step gravity. The existing downhill run-outs give extra time for landing. The configurable starting thresholds are 0.91 s for grabs and 1.07 s for flips within 0.95 m of centre. Shorter flights stay simple. This selection is a presentation choice and adds no controls, handling changes or rewards. The 40 km/h cap is useful for the short flight. Use normal speed for longer tricks.

1. Watch all four riders from takeoff through landing. Check the arm approach, fingers, free arm and head during grabs. For flips, check both feet release before the roll, the deck, trucks and wheels turn together, and the rider catches the level board before touchdown. Check compression and the blend into riding.
2. Repeat the [unified rail checks](CONFIGURABLE_ROAD.md#manual-acceptance) on both sides under steering and alongside rivals. Check that hands, shoulders, pushing foot and deck clear the posts and rail faces through cambers and tapers. Watch for a single half-speed impact and immediate clearance.
3. Repeat the collectible and finish checks above. Record rendered quality and phone performance separately from the Node geometry checks.

## Phase 4G.3 rival configuration and acceptance

Set `CourseDefinition.raceGrid.rivals` to select the participants. An empty list runs solo. Larger fields can reuse existing character models. Give each entry a distinct ID, a `character` for the model, a `board` for equipment and a `start` pair for longitudinal and lateral placement in metres. The ID `hero` belongs to the player. Supply `driving` per rival or reuse a preset such as `BENCHMARK_RIVALS.technical`. The entry's base `personality` supplies its look-ahead, clearance and launch defaults. A course with no race grid uses the original Alpine lineup. Debug autopilot is available for replay comparisons.

Set optional `attributes` on a board selection to override the same six equipment attributes used by the player. `maxNormalSpeed` uses m/s and is capped at 35. Acceleration, handling, stability, recovery and landing control are multipliers relative to the starter board and are bounded from 0.75 to 1.5. For example, a rival or test fixture can equip the existing `speed` board with `{ maxNormalSpeed: 35, acceleration: 1.35, recovery: 1.24 }`. Recovery helps positive drive during physical clearance. A course can specify a default `raceGrid.player` board setup for ordinary debug runs and simulations. Production and the equipment fixtures resolve the equipped board and upgrades from their own save slots.

| Profile field | Effect |
| --- | --- |
| `reactionSeconds` | Time between lane and pace updates, and how quickly a steering correction takes effect |
| `aimError` | Maximum seeded lane bias in metres before a lapse |
| `anticipation` | Multiplier on how far ahead the rival plans for obstacles and corners |
| `risk` | From 0 to 1. Controls clearance preferences and the chance of delayed or inaccurate decisions |
| `cornering` | Multiplier on the curvature-based pace estimate using board handling and steering limits |
| `preferredSpeed` | Preferred straight-line pace as a fraction of board speed |
| `exitSteering` | Multiplier on AI steering response during deflection. Physical drive uses the same board recovery rules as the player. |

Set `raceGrid.seed` to replay decisions with a fixed lineup and inputs. The default is 811. Each grid slot gets its own random stream. Risk and upcoming curvature affect lapse likelihood, with higher acceleration and weaker handling increasing cornering pressure. A lapse can reduce preview, exaggerate lane bias, delay steering correction or raise the planned entry pace. Actual position, speed and contact come from shared physics.

Watch an uncapped run through the Alpine hairpin and farm bends. Verify that rivals steer and brake in response to the course. Watch for an angled board clipping an obstacle, a close pass with clear space and a roadside strike. A contact should halve current speed once, steer the rider toward clear space and continue the race in the same sequence. Expect traffic and player inputs to change where those encounters happen.

### Phase 4G.2 benchmark fairness

The benchmark equips all three rivals with the starter longboard and uses `raceGrid.commonLaunch` for three pushes on the same cadence as the default player. Its normal maximum is 26.9 m/s, about 97 km/h. Its acceleration, handling, stability, recovery and landing control multipliers are all 1.0. Production Alpine equips Mia with the starter longboard, Frost with the handling board and Zip with the speed board.

Mia targets 90% of board pace on straights. Frost targets 92% and plans earlier with a more conservative corner pace. Zip targets 95% and carries more pace into turns, with later reactions and less reliable obstacle clearance. These are controller targets. Actual speed still follows board limits, turning, downhill grade, drafting and shared boost rules.

For manual difficulty review, run the uncapped unified benchmark on the default board several times without using the five purchased boosters. Record finish times, places and the section where the lead opens or closes. On another run, use a purchased booster and compare. In the deterministic replay, ordinary steering input finished first at 53.13 s with pads available and 55.12 s in a test fixture with road pads disabled. Both runs had zero obstacle and boundary impacts for the player. Assess human race balance separately.

## Phase 6A equipment acceptance

- Phase 6A.2 scales both the speed loss and the lateral impulse from rider contact by Stability. The physical separation solver still clears the overlap, including airborne contact. After the exact half-speed obstacle or rail impact, Recovery scales positive drive during clearance and through a decaying 1.6 s drive window from the hit. That window leaves the animation and booster checks independent. Connected and cinematic landings use the same landing retention calculation.
- Compare the same approach with stock and partially upgraded boards. Check automatic acceleration to the equipped normal cap, stronger steering and cornering, stability in rider contact, recovery drive during clearance, and speed retained on landing.
- Check the purchased booster at different upgraded caps and confirm a new obstacle encounter still removes exactly half of the speed at impact. Keep the same rival lineup to compare player-only changes. Use the same steering inputs and no purchased boosters for the balance benchmark.
- Use the unified zones fixture with an isolated garage save to test soft and hard qualification, reload persistence and low funds. [Benchmarks, exact URLs and manual steps](EQUIPMENT.md)
- Use `maxAttribute` on the unified debug route to compare one maxed track against the same stock board with the same inputs. [Independent upgrade results and repeatable approaches](EQUIPMENT.md#manual-performance-comparison)
- Use `equipment=stock` and `equipment=max` for the full starter comparison. Phase 6A.3 resolves track thrust against the equipped board's speed plus its stock allowance, up to 35 m/s. The stock Longboard reaches 108 km/h on road pads and the proposed maxed Longboard reached 123 km/h in the benchmark. Purchased boosters still use the board's normal cap. Judge launch, turn and impact response by feel before reading speed. [Proposed tuning and approval runs](EQUIPMENT.md#phase-6a3-perceptible-equipment-comparison)

## Race ratings and retry acceptance

| Final place | Stars | Result |
| --- | ---: | --- |
| 1st | 3 | Level complete |
| 2nd | 2 | Level complete |
| 3rd | 1 | Level complete |
| 4th and below | 0 | Race lost |

Live position uses progress along the course. Finished riders are ordered by the interpolated crossing time, with grid order breaking exact ties. Finish place and time lock at the line. The position pill shows place out of the total field and the stars that place would earn. The timer remains visible. All finished races pay collected coins. Podium finishes also pay their configured place bonus. Any completed run can improve the fastest time, including a loss. The save retains the highest stars and fastest time across attempts, including values earned under the old rules. [Phase 6B payouts and results](CAMPAIGN.md#race-payout-and-records)

1. Run the [unified benchmark](http://127.0.0.1:4173/?debug=1&course=zones) and check that the position and star count update together during passes. Compare the HUD on a small portrait viewport.
2. Start a fresh debug run for each result and call `window.__DL.finish(1)` through `window.__DL.finish(4)` from DevTools. Check the place, stars, outcome, finish time and Retry. For per-rider places and finish times inspect `window.__DL.state().racers`.
3. Add `&rivals=0`, `&rivals=3`, `&rivals=5` or `&rivals=10` to the unified debug URL and select PLAY. Check the starting grid, AI passes and contact, ramp flight and landing, HUD field size and final rating. The default is three rivals. Blank, malformed or oversized counts use the default lineup. The largest grid fits 23 rivals in the first half of the opening straight. Debug runs leave production saves intact.

## Cinematic gap jumps

- In the Phase 4F debug variant, takeoff uses actual approach velocity. Limited air steering changes heading and momentum. A descending intersection inside the declared destination landing zone advances the stage. A genuine miss returns the rider to the same approach with time and claims retained.
- Check takeoff, board alignment, touchdown, compression, landing stability and camera framing for the configured field. [Repeatable commands and manual checklist](STAGED_RACING.md)

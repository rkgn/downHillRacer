# Downhill Racer — Racing Mechanics and Acceptance
Snapshot: 25 December 2026. Companion to MASTER_REQUIREMENTS.md.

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

## Planned jump, trick and collectible acceptance

- Validate a cinematic gap jump once missed-jump outcomes, air steering and safe trajectory rules are approved. Check crouch, takeoff, board alignment in flight, touchdown and knee compression using all four riders.
- For longer-flight grabs, check hand-to-board contact. For any approved flips, check independent board rotation, believable foot release and replant, and recovery of the riding stance. Trigger, selection and rewards remain pending. Rival kicking remains deferred.
- Confirm denser ground trails and three airborne coin trails on major jumps. At least one trail should be reachable after a proper approach using free steering. Check airborne magnet pickup and attraction, exactly-once rewards, existing boost behavior and debug save isolation.
- Check rapid width transitions for continuous geometry, board and rail clearance, responsive steering, camera framing and AI traversal. Exact production dimensions remain tuning decisions.

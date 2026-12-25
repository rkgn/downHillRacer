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

This supersedes past threshold-based falls, 90% forward-motion-loss trigger and sustained barrier cap. Stability must not change the initial half-speed loss. Recovery attribute may affect ordinary acceleration after contact.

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

### Manual rider acceptance

1. Start Vite with `npm.cmd run dev` and select PLAY on `/?debug=1`. Watch the grid, all three rivals' launches, and the first stretch at speed. Check the left foot stays forward and on the deck while the right foot contacts the road and returns. Use `window.__DL.stance()` to inspect the current clip for each rider.
2. On Alpine, use both steering directions at speed and then release. Check sustained carves, return to tuck or cruise, and Frost and Zip's body motion. On a second run, `window.__DL.autopilot(true)` can keep the debug player with the field while comparing rivals.
3. Approach the Alpine ramp normally or use `window.__DL.skipTo(window.__DL.state().rampStart - 6, 20)`. Check board and shoe contact on the approach, the takeoff-to-flight blend, landing compression, and the finish coast or celebration.
4. Start `/?debug=1&course=road`. Check the narrow graded approach, both banks, the widening seam, and the flat bridge. Use `window.__DL.skipTo(195.3, 15)`, then repeat at `296.8`, `430` and `510`. For a controlled rail encounter use `window.__DL.skipTo(505, 25, 6.4)` and steer toward the rail. Look for one speed penalty, smooth clearance and immediate continuation in a riding pose.
5. Repeat on a representative physical phone at the low preset and record frame timing and animation quality.

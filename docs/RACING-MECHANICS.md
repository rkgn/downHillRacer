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

This supersedes past threshold-based falls, 90% forward-motion-loss trigger and sustained barrier cap. Stability must not change the initial half-speed loss. Recovery attribute may affect ordinary acceleration after contact, not add a waiting state. Treat race-vs-race interaction and off-course hazards separately pending decisions.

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

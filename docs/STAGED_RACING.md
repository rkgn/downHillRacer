# Phase 4F — Staged racing and cinematic jumps

Open the [cinematic unified benchmark](http://127.0.0.1:4173/?debug=1&course=zones&stages=1) and select PLAY. Use [solo](http://127.0.0.1:4173/?debug=1&course=zones&stages=1&rivals=0) for repeatable approaches and [ten rivals](http://127.0.0.1:4173/?debug=1&course=zones&stages=1&rivals=10) for contact and ranking review. This route uses the normal debug race, rewards isolation and five test booster charges per retry. A speed cap below a mandatory jump's published range is ignored on this fixture so it cannot trap a rider in repeated undershoots. For a compatible capped run use [90 km/h](http://127.0.0.1:4173/?debug=1&course=zones&stages=1&maxSpeed=90).

Phase 6B also reuses the same staged course in Snowline Leap and Skyline Relay. Use Snowline Leap to review a staged race reached through campaign selection and check switching back to a continuous course. [Campaign acceptance routes](CAMPAIGN.md#exact-manual-testing-urls)

## Authoring

`CourseDefinition.stages` accepts a serializable `StagedRoad` with a stable course ID, deterministic seed, world origin, initial heading and ordered stages and connections. Each stage has a stable ID, environment and regular road sections. Sections define lengths, surface, geometry, grade, width, banking and boundary style. One stage and zero connections is a valid configuration. Continuous stages inherit the preceding exit position, direction and profile. An airborne connection appends a ramp to its source. That exit gives the takeoff position and direction. Forward, lateral and vertical offsets place the destination in the takeoff frame. Destination yaw is relative to that frame in radians.

The complete example is `stagedBenchmark` in `src/content/roadDebug.ts`. This is its Alpine-to-snow connection.

```json
{
  "kind": "airborne",
  "from": "alpine",
  "to": "snow",
  "forward": 42,
  "drop": 29,
  "landingYaw": 0.035,
  "ramp": { "length": 12, "exitGrade": 0.18 },
  "landing": { "length": 61, "halfWidth": 4.6 },
  "speed": [20, 35],
  "gravity": 15,
  "airTurnRate": 0.18,
  "tricks": ["Indy", "Melon"],
  "checkpoint": { "back": 62, "delay": 0.4 },
  "camera": { "anticipation": 22, "height": 1.6, "back": 1.8, "fov": 8, "reveal": 0.34 },
  "pickups": { "referenceSpeed": 26, "offsets": [-1, 0, 1], "first": 6, "count": 8, "spacing": 5, "approachMagnet": 15, "airMagnet": 23 }
}
```

Lengths, offsets, checkpoint setback and pickup spacing are in metres. Speeds are in m/s, gravity in m/s² and air turn rate in radians/s. The ramp uses the source road's width and bank and eases grade to its exit value. The destination starts with a straight section with constant grade and bank through the landing zone. The landing half-width defines the usable target inside the deck. The checkpoint must lie on the straight run-up and provide room for starter-board acceleration. Use the existing race grid, equipment, barriers, ground pickups, booster pads and connected-ramp configuration. Ground feature fractions are global race stations. Airborne trails are authored per connection with one to three lateral offsets, including the centre line. The reference-speed trajectory determines their actual 3D positions.

## Simulation and geometry

The benchmark comprises **1,632 m of road**, including the two ramps, and **88 m of horizontal gap distance**. Logical station totals **1,720 m** with the finish at **1,712 m**. Vertical drop and airborne arc length do not add race station distance. Stage stations include real road only, and the compiler reserves the distance between stages for ranking and environment blending. The renderer builds separate deck, marking, shoulder and boundary spans. Terrain and scenery use shared clearance spans around the crossings.

On takeoff the fixed step splits at the source lip. Flight then owns world position and momentum. Air steering rotates horizontal velocity within the connection's turn limit. The rider can land only through a descending intersection with that connection's destination plane, inside the target rectangle with board clearance and a forward heading. Touchdown uses the actual board position, vertical impact and landing-control attribute. The current flight keeps its next-stage index until a successful landing. Ground and air render through the existing rider pose system. The estimated duration drives the existing Ollie, grab and flip windows. The chase camera eases in before the lip, widens in flight, reveals the road and eases back after touchdown.

A miss returns the rider to that connection's approach checkpoint for the recovery sequence. Race time, coin claims, spent inventory and previous landings persist. Rivals use predictive approach pacing and air steering with the same flight, landing and recovery rules. Any continued steering after recovering uses the regular manual input. Physical obstacle impacts retain their separate half-speed encounter rule.

Phase 4F.1 gives each cinematic connection its own optional `tricks` list. Both benchmark jumps allow Indy and Melon. The takeoff side selects the preferred grab, with the other eligible grab available as a fallback. An Ollie provides a safe fallback when airtime is too short or the list allows no suitable trick. An omitted list uses the existing contextual selection. Ordinary ramps still permit kickflips and heelflips. On long flights the existing grab solver settles the fingers against the deck, crouches the rider, and adjusts the free arm for balance. Release eases out ahead of the predicted touchdown and the native Land clip handles compression.

## Phase 4F.2 advanced ramps

The staged benchmark adds a left-tilted ramp on the Alpine ridge and a right-tilted ramp on the Snow run-out. Its original connected ramp in the Desert and the two cinematic grab jumps remain available. All use the existing debug race and rival-count settings.

`CourseDefinition.advancedRamps` accepts multiple serializable definitions, including straight profiles with zero tilt. Each entry defines an ID, starting course fraction, lateral offset, length, centre lip height, deck and taper widths, launch angle, cross-slope tilt and launch direction. The angles use radians. Positive tilt raises the right edge for a leftward roll. Direction skews the deck footprint and applies a departure deflection relative to the approach. The mesh, riding surface, takeoff impulse and collectible reference line share that definition. A landing length and road-centred half-width define the area checked for stunt eligibility. The road remains the physical landing surface.

`tricks` permits individual stunts. Full-body eligibility also checks the tilt sign, speed and predicted time and clearance to the landing region. `minAirtime` configures the required time before a full roll. Shorter flights can use an existing grab or Ollie. Each ramp accepts its own `trails` with reference speed, lateral rows, sample times and optional air magnet. All airborne items use the existing 3D pickup and attraction path. Cinematic connections can author `ramp.height`, `halfWidth`, `bank` in degrees, and `direction` in radians at the source-stage exit, alongside established length and exit grade. Their connection-specific `minAirtime` and trick lists govern the ordinary aerial pose set, including the accepted cinematic grabs.

Full-body rolls turn one shared rider-and-board assembly through 360° about its local forward axis. The legs stay planted using the existing foot solver and the native Jump, Air and Land clips handle posture and compression. The chase camera uses physical heading. Independent deck flips still use the existing deck-only pivot. The rolls are procedural and use the existing rigs and clips. Their airtime gate uses a conservative neutral trajectory estimate, so hard steering and unusual contacts still warrant rendered review.

| Ramp | Station | Deck length × width | Lip height | Tilt | Landing zone | Flight at 25 m/s setup |
| --- | --- | --- | --- | --- | --- | --- |
| Alpine left | 52–64 m | 12 × 5.3 m | 3 m | +0.18 rad | 56 × 7 m | 1.804–1.806 s |
| Snow right | 827–839 m | 12 × 5.3 m | 3 m | −0.18 rad | 56 × 7 m | 1.562–1.564 s |

The automated player and rival trials completed both rolls. At a 10 m/s setup the Alpine trial landed with a Melon after 1.046 s, and the Snow trial landed with an Indy after 0.996 s. Both stayed under the full-body threshold. The same benchmark finished both cinematic connections with 3 and 10 rivals and recorded zero cinematic misses.

### Repeatable ramp checks

Load the [staged solo benchmark](http://127.0.0.1:4173/?debug=1&course=zones&stages=1&rivals=0) and select PLAY. Release steering after each setup.

```js
window.__DL.skipTo(59, 25, 0)    // Alpine full-body roll left
window.__DL.skipTo(834, 25, 0)   // Snow full-body roll right
window.__DL.skipTo(63.88, 10, 0) // Short flight with an existing airborne pose
window.__DL.skipTo(window.__DL.state().rampEnd - 6, 27, 0.4) // Desert deck-only flip
```

Use `window.__DL.state().ramps` for ramp locations and `window.__DL.stance().hero.local` for the current trick, assembly roll and independent deck roll. Check the uphill set, both feet and the board as the body turns, a steady chase view, reorientation before contact and landing compression. Repeat the run with rivals to check approach lines and racing through both ramps. The cinematic commands below still demonstrate the accepted grabs.

## Measured benchmark

| Jump | Lip → destination station | Open gap / drop | Landing length × width | Valid neutral entry speed | Measured flight |
| --- | --- | --- | --- | --- | --- |
| Alpine → Snow | 474 → 516 m | 42 m / 29 m | 61 × 9.2 m | 20–35 m/s (72–126 km/h) | 2.28–2.35 s |
| Snow → Desert | 972 → 1,018 m | 46 m / 34 m | 65 × 9.4 m | 20–35 m/s (72–126 km/h) | 2.47–2.53 s |

The table records the Phase 4F.1 baseline. The Phase 4F.2 seed-811 replays also landed **26/26 rival cinematic attempts** and all four player cinematic attempts with starter equipment and no purchased boosts. All riders finished. In the updated route, cinematic airtime was 2.33–2.35 s into Snow and 2.48–2.53 s into Desert. Approach speed and heading affect touchdown. Validation samples the authored speed range, estimates minimum viable speed, checks the 35 m/s overshoot risk, estimates the checkpoint run-up and verifies the reference coin lines.

## Manual acceptance

1. Check both jumps from the [solo route](http://127.0.0.1:4173/?debug=1&course=zones&stages=1&rivals=0). Start a run first. In DevTools run `window.__DL.state().gaps` to inspect the lips and checkpoints.
2. Use `window.__DL.skipTo(468, 26, 0)` for a centre-line Indy into Snow and `window.__DL.skipTo(966, 26, -0.65)` for a Melon into Desert. Release steering. Check open space under the deck, hand contact through the main flight, a natural free arm, the release before touchdown, and landing compression. Repeat with starting speeds of 20 and 29 m/s. See `window.__DL.stance().hero.local` for the current trick. The exact lip speed can differ from the initial speed.
3. For an intentional miss, use `window.__DL.skipTo(473.95, 5, 0)`. Check the return to the approach and finish the next attempt. Confirm timer, coins and consumed boosters carry through. Try a strong air-steering input to move off the landing zone and repeat the check.
4. Run the normal and crowded variants from start to finish. Watch for genuine overtakes, rider contact in flight, roll and heading at touchdown, camera clearance on both graphics presets, the connected desert ramp, correct finish place and debug save isolation.

## Editor and generator boundary

The editor can load and export the typed content data without serializing Three.js objects. Generation can distribute a distance budget across real road and horizontal gap lengths, generate sections and assign a seed. Place obstacles and ground pickups on the supported road spans and keep checkpoint approaches and landing rectangles clear. Save authored coin patterns, boosts and magnets separately from runtime claims. Use geometry compilation, clearance checks, reference-flight feasibility and deterministic race simulation as validation and bulk export gates. Compute estimated completion times and placement distributions for balance. The approved star ratings come from podium position. Use those distributions to recommend rival pace, stage layouts and configurable chapter or level unlock requirements.

Phase 4F supports downhill jumps into straight, constant-grade, constant-bank touchdown windows. Curved touchdown surfaces and upward destination connections would need expanded intersection and feasibility rules. Terrain clearance is conservative and depends on the terrain grid. The camera uses a height floor during the cinematic blend. Camera occlusion and animation quality during play await rendered review.

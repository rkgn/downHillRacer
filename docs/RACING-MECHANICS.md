# Racing mechanics upgrade

## Driving and race rules

- The countdown releases the grid on GO. The player and Zip take three kick-pushes. Mia and Frost take two at different cadences. Each stroke applies forward force during the same phase that places the pushing foot on the road.
- The 120 Hz simulation applies road grade, rolling resistance, aerodynamic drag, steering grip and the same 30 m/s cap to all riders. The speedometer converts longitudinal simulation speed directly to km/h. Brakes, powerslides, tucks, pads, slipstreams and near misses act through the simulation.
- On keyboard, use Left/Right or A/D to steer, Down or S to tuck, and Up, W or Space to ollie. Hold Shift or X to brake. On touch, drag sideways to steer, swipe down to tuck, swipe up to ollie, and hold BRAKE to slow down. Braking during a hard turn at speed initiates a powerslide. Steering during a ramp launch adds a small airborne board tweak.
- Glancing contact removes 5–15% of speed, fence scraping 10–20%, and direct impact 30–60%. Racer contact adds lateral instability. Severe impacts cost 1.55 seconds of recovery and off-road incidents cost 2.25 seconds. The race clock keeps running. Per-obstacle and sustained-contact tracking prevent the same impact from charging repeatedly.
- The rival profiles use different obstacle margins, lookahead, launch timing, tuck thresholds and decision-error rates. Their positions come from simulation progress and actual finish crossings.
- Crossing the line locks place and interpolated crossing time. Riders coast during a 2.35-second presentation. First place gets the full celebration and confetti. Second gets a shorter celebration, third a nod, and fourth a slumped posture and disappointed expression. Only first place qualifies, with the existing star thresholds, rewards and save format.

## Asset audit and limitations

The four shipped rider GLBs each contain a 51-joint rig, named trainer meshes, facial morphs and eleven clips. The clips are Idle, Push, Cruise, CarveLeft, CarveRight, Tuck, Jump, Air, Land, Crash and Celebrate. Zip has a shorter lower leg and slightly longer exported clips. The board GLB contains the deck, two trucks and four wheels, with no skin or animation. The wheel radius is 0.045 m in the shipped transforms.

The launch and foot brake reuse Push with two-bone leg IK. Deck anchors use each rider's own loaded stance. An isolated rig probe sampled the skinned soles on all four riders at the start, midpoint and end of the kick contact phase. At the sampled points, the road foot reached ground height and the planted foot reached deck height. Browser inspection also covered launch and foot braking. Contact is constrained vertically, with some possible fore-aft slip as speed and grade change.

There are no dedicated foot-brake, powerslide, get-up, remount, grab or place-specific finish clips. Slides and aerial tweaks use procedural board motion and the supplied riding clips. Recovery uses Crash, a safe reposition, and a blend back to the riding stance. A full animated get-up and remount and hand-to-board grabs need authored clips with matching contact poses. Second through fourth use the existing rig and facial controls for their reactions.

## Configuration and changed files

- Simulation targets, collision and recovery timing, rival profiles, and controls are in [gameplay.ts](../src/config/gameplay.ts). The roster assigns profiles in [roster.ts](../src/content/roster.ts).
- Simulation, road grade, browser input and HUD are in [race.ts](../src/race/race.ts), [course.ts](../src/race/course.ts), [input.ts](../src/race/input.ts) and [hud.ts](../src/race/hud.ts).
- Camera, rider posing and speed effects are in [rendering.ts](../src/config/rendering.ts), [camera.ts](../src/rendering/camera.ts), [rider.ts](../src/rendering/rider.ts) and [effects.ts](../src/rendering/effects.ts).
- Countdown, finish presentation and diagnostic entry points are in [game.ts](../src/app/game.ts) and [debug.ts](../src/app/debug.ts). The speed and brake UI use [tokens.css](../src/shared/tokens.css) and [style.css](../src/style.css).
- [package.json](../package.json) exposes the deterministic checks in [race.test.mjs](../tests/race.test.mjs).

## Verification

- Installed from the lockfile with npm ci in an isolated workspace directory because running Vite processes held binary dependencies open in the root install.
- Strict TypeScript, the production build, and nine deterministic tests passed. The tests cover launch strokes, equivalent simulation at 30 and 120 fps, grade and tuck, braking, ollies, ramp takeoff, impact classes and recovery, drafting and boosts, crossing order, AI position changes, and a reachable three-star Alpine time.
- Rendered Edge production-preview checks covered home and PLAY, launch and brake poses, the live speed conversion, keyboard jump, emulated touch steering with simultaneous braking, tuck and jump swipes, pause and retry, recovery, finish/results, NEXT, fresh and existing saves, both quality settings, and the side-camera debug hook. The finish check used a debug course skip and then crossed the line through normal simulation. All five model requests returned HTTP 200.
- Vite still reports the runtime-resolved font stylesheet and the large client chunk. The stylesheet is present in the public asset tree. The browser also requested a missing favicon.
- Physical touch devices and a full hands-on race from grid to finish still need testing. On-device frame pacing, the feel of simultaneous touch gestures, and shoe contact during steep turns and abrupt transitions are the main follow-up checks.

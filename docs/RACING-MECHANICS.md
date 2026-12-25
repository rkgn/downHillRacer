# Racing mechanics upgrade

## Driving and race rules

- The countdown releases the grid on GO. The player and Zip take three kick-pushes. Mia and Frost take two at different cadences. Each stroke applies forward force during the same phase that places the pushing foot on the road.
- Use Left/Right or A/D on keyboard, or drag horizontally on the race view. A longer drag applies stronger steering. Releasing input holds the rider's world heading. Steer through bends and countersteer to straighten out. The chase camera follows the rider's heading.
- The 120 Hz simulation manages acceleration, kick-pushes, tuck, braking, ramp takeoff and recovery. Speed loss rises with the rider's turn rate and speed. Better handling reduces that loss. Normal drive returns on straight travel. Grade, rolling resistance and aerodynamic drag also affect speed. Pads, drafting and near misses can raise speed within the global 30 m/s (108 km/h) cap.
- Starter loses 5–15% of speed from light obstacle contact, 18–32% from barrier or fence scrapes, and 30–60% from direct hits that do not already cause a crash. Solid obstacles also remove inward motion, and rider contact adds lateral instability. After the initial hit, sustained barrier contact gradually brings the speed ceiling down to 74% of the board's normal top speed. Starter crash recovery takes 1.55 seconds for severe impacts or 2.25 seconds off-road when a clear remount is available. The race clock keeps running.
- Rival personalities vary their obstacle margins, lookahead, launch timing and decision-error rates. Each rival uses the same board physics as the player. Positions come from simulation progress and actual finish crossings.
- Crossing the line locks place and interpolated crossing time. Riders coast during a 2.35-second presentation. First place gets the full celebration and confetti. Second gets a shorter celebration, third a nod, and fourth a slumped posture and disappointed expression. Only first place qualifies, with the existing star thresholds, rewards and save format.

## Asset audit and limitations

The four shipped rider GLBs each contain a 51-joint rig, named trainer meshes, facial morphs and eleven clips. The clips are Idle, Push, Cruise, CarveLeft, CarveRight, Tuck, Jump, Air, Land, Crash and Celebrate. Zip has a shorter lower leg and slightly longer exported clips. The board GLB contains the deck, two trucks and four wheels, with no skin or animation. The wheel radius is 0.045 m in the shipped transforms.

The launch and foot brake reuse Push with two-bone leg IK. Deck anchors use each rider's own loaded stance. An isolated rig probe sampled the skinned soles on all four riders at the start, midpoint and end of the kick contact phase. At the sampled points, the road foot reached ground height and the planted foot reached deck height. Browser inspection also covered launch and foot braking. Contact is constrained vertically, with some possible fore-aft slip as speed and grade change.

There are no dedicated foot-brake, powerslide, get-up, remount, grab or place-specific finish clips. Slides and aerial tweaks use procedural board motion and the supplied riding clips. Recovery uses Crash, a safe reposition, and a blend back to the riding stance. A full animated get-up and remount and hand-to-board grabs need authored clips with matching contact poses. Second through fourth use the existing rig and facial controls for their reactions.

## Board profiles and testing

| Profile | Max normal speed (m/s) | Acceleration | Handling | Stability | Recovery | Landing control |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Starter (`longboard`) | 26.9 | 1.00 | 1.00 | 1.00 | 1.00 | 1.00 |
| Speed (`speed`) | 29.5 | 1.35 | 0.90 | 0.90 | 0.95 | 0.90 |
| Handling (`handling`) | 26.9 | 1.00 | 1.35 | 1.20 | 1.20 | 1.25 |

Normal speed is bounded to 18–30 m/s. The other attributes are multipliers bounded to 0.75–1.50. Acceleration scales forward drive and kick force. Handling scales steering authority, response and corner grip. Stability reduces light, scrape and rider-contact losses. Recovery shortens the wait before remount and improves post-contact drive. Landing control reduces the speed loss scaled by downward impact speed.

Run `npm run dev`, then open the local URL with `?debug&board=starter`, `?debug&board=speed` or `?debug&board=handling` and press PLAY. Retry keeps the selection. `window.__DL.state()` reports each racer's board and speed in m/s. Compare the launch and a clear section for Speed, a bend for Handling, and the barrier and ramp for contact and landing behavior.

Starter is the player default. Mia uses Starter, Frost uses Handling, and Zip uses Speed. The debug override applies to the player for the current page session. Edit the `board` assignment in the roster to change a rider's configured default. Board values and simulation limits live in equipment content and gameplay configuration. [roster.ts](../src/content/roster.ts), [equipment.ts](../src/content/equipment.ts), [gameplay.ts](../src/config/gameplay.ts)

## Phase 3A power-ups

| Setting | Default |
| --- | --- |
| Speed booster input | HUD Boost button or B |
| Speed booster duration | 4 seconds of race time |
| Speed booster assistance | Up to 36 m/s² toward the equipped board's maximum |
| Test allocation | 5 temporary boosters at the start of every test race and retry |
| Magnet duration | 6 seconds of race time |
| Magnet pickup radius | 1.2 m, while grounded |
| Coin attraction | 12 m radius at 44 m/s |
| Repeat magnet collection | Refresh the timer. Config also supports extending it or ignoring the new effect. |
| Alpine magnets | Centerline at 7.5%, 43.5% and 79.5% of course length |

Speed boosters can be activated at any speed below the board maximum during a race, including immediately after GO. Activation spends one unit. Assist pauses in the air, during barrier contact and briefly after impacts or landings. Crashes cancel the speed booster. Road pads and near misses retain their thrust and speed rules while the consumable timer continues.

Magnets activate on contact. Coins already moving toward the rider continue after the magnet timer expires. During crash recovery, attracted coins wait and the magnet timer continues. Both effects can run together. Pausing freezes their timers. Race completion and retry clear active effects, and retry resets course pickups.

Run `npm run dev` (`npm.cmd run dev` in PowerShell) and open `http://127.0.0.1:4173/?debug&boosters`. Press PLAY. The lightning button on the right shows a **5** badge during the countdown. After GO, press B or tap the button below the board maximum. The ring drains while the booster runs and remains visible during the last charge even with a **0** badge. Retry to restore **5**. Leave off `&boosters` and reload to return to the standard course and saved inventory. Test races use temporary boosters and award no saved race rewards or progress.

The test course has 11 magnets and 80 seeded background coins. A coin trail starts 2 m after each magnet, alternates 2.1 m to either side of the magnet's lateral position, and adds a coin every 6 m. Trails cover up to 180 m at the default magnet duration and global speed cap, ending at the finish when necessary. The allocation, magnet positions, background density and trail settings live in [powerUpTest.ts](../src/content/powerUpTest.ts). Ordinary saves start with zero boosters. The shop is scheduled for a later phase.

Input and tuning are in [gameplay.ts](../src/config/gameplay.ts). Magnet locations are in [levels.ts](../src/content/levels.ts). The app persists inventory changes through `changeSpeedBoosterQuantity` in [save.ts](../src/persistence/save.ts). The simulation checks activation eligibility before calling the inventory spend function.

## Verification

- Simulation checks cover heading retention through bends, turn-related speed loss, sustained barrier contact and speed recovery after separation, along with profile and race behavior. [race.test.mjs](../tests/race.test.mjs)
- Phase 2 keyboard and physical touch feel, animation transitions, and a full hands-on race remain to be verified.

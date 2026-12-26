# Phase 6A skateboard garage and economy

## Approved design

Earned coins buy skateboards and six independent performance upgrades per board. The configured starter is granted automatically. Campaign milestones make a board available for purchase. Ownership and equipped selection are saved separately. Board prerequisites can use campaign level, total stars, best owned Performance Rating (PR), previous ownership, individual upgrade tiers or a fully upgraded board. The design supports longer board lifespans and progression from ordinary play. Rewarded opportunities and additional shop categories are future work.

Race entry uses the equipped board's PR internally. A soft recommendation allows entries below its target. A hard requirement checks the equipped board before countdown and shows upgrade or equip guidance alongside a readiness meter. Level 9 has no configured equipment qualification. A purchase PR requirement checks the best owned board, so the player can keep their preferred board equipped while shopping.

The six purchased improvements affect the existing maximum normal speed, acceleration, steering and cornering, rider-contact stability, post-impact drive and landing retention. Obstacle and rail contacts retain the exact 50% loss once per encounter. Purchased boosters use the upgraded normal speed cap. Road pads and drafting keep their existing speed rules. Rivals use their own course entries and performance values.

## Phase 6A.1 portrait garage

The Shop tab opens a stage-filling portrait garage based on the approved mockup. The workshop uses the existing Alpine image through its opening, a procedural lit platform, and the original live board model and coin artwork. The centered layout scales with the portrait game stage and uses safe-area insets. The header has the only Back control.

Use the display arrows, keyboard arrows, dots, or a quick horizontal touch swipe to browse. A slower drag spins or tilts the board. The six rows show the real upgrade counts as segments, plus the current configured price or **Max**. Locked boards expose their unlock goals. Buying and equipping are separate actions. **Race** always uses the equipped board, including while viewing another board. The map and garage use plain-language readiness guidance.

## Phase 6A.3 perceptible equipment comparison

Production reads the equipped board and its saved upgrade counts at race entry. The soft and hard equipment fixtures load their own saved garage. The new stock and max presets use a fresh starter setup every race and take precedence over the other board comparison parameters. The course, rival setup and seed are identical between the presets.

The HUD already rounded actual metres per second × 3.6. The stock and previously maxed Longboard both reached 108 km/h on pads because their track boost ceiling was the larger of 30 m/s and the board speed cap, and both caps were below 30. Pads and near misses now carry the board's speed improvement into their ceiling, bounded at 35 m/s. Stock Longboard still reaches 108 km/h on pads. The purchased booster remains capped at the board's normal maximum. The wind audio and speed lines continue to respond above 108 km/h based on actual speed. The optional `maxSpeed` debug parameter is an explicit ceiling in km/h. Use the comparison links as written for uncapped checks.

### Approval runs

- [Completely stock starter](http://127.0.0.1:4173/?debug=1&course=zones&equipment=stock)
- [Fully upgraded starter](http://127.0.0.1:4173/?debug=1&course=zones&equipment=max)

Play from the normal countdown in each preset with the same approach and no purchased boosters on the first comparison. Pay attention to how soon the board reaches the first turn, how much it carries through repeated steering, and how quickly it accelerates after one clean obstacle impact. Keep the normal road pads in the run. Compare what you can feel before checking the HUD. For a second pass, use the same ordinary ramp approach in both runs and compare momentum from touchdown into the next section. Repeat in alternating order, or have someone else select the preset so you can try identifying it by feel.

For individual tracks use the [solo stock setup](http://127.0.0.1:4173/?debug=1&course=zones&board=longboard&rivals=0) and add `&maxAttribute=maxNormalSpeed`, `acceleration`, `handling`, `stability`, `recovery`, or `landingControl` to max just that track. Use the [repeatable approaches](#manual-performance-comparison) for the contact and landing examples. The stock/max presets take precedence if used together with an individual track. Use the same rival count and optional staged variant for both sides of any comparison.

### Measured stock versus maxed starter

Isolated rows compare one track at a time with the same inputs. The full-race rows compare the complete presets on the standard zones race with the same rivals, steering harness and road pads, using zero purchased booster charges.

| Measure | Stock → max |
| --- | ---: |
| Normal speed ceiling verified downhill | 26.90 → 31.05 m/s (97 → 112 km/h) |
| Road-pad peak on the full route | 30.00 → 34.15 m/s (108 → 123 km/h) |
| Isolated acceleration, time to the same stock cap | 4.66 → 3.86 s |
| Isolated full-steer turn from 26 m/s, speed after 1.2 s | 20.07 → 23.40 m/s |
| Heading change in that turn | 1.140 → 1.349 rad |
| Sideways kick on the same rider contact | 1.80 → 1.31 m/s |
| Speed 1 s after the same direct impact | 16.77 → 19.74 m/s |
| Time to regain 80% of impact speed loss | 1.68 → 1.09 s |
| Speed leaving the ordinary ramp touchdown | 23.10 → 24.91 m/s |
| Speed leaving either tested cinematic landing | 21.20 → 22.86 m/s |
| Unified race finish | 53.13 → 45.29 s |
| Production Alpine replay finish | 54.08 → 46.50 s |

The obstacle contact test still records an exact 50% loss once per encounter at every tier, including a maxed setup. Recovery changes the subsequent positive drive. The camera, obstacle clearance and control path retain their existing behavior.

Summit Speed launches faster and has a higher normal cap from stock than the fully upgraded starter. Its two-upgrade setup finished the zones replay in **44.41 s** and its maxed setup finished in **41.98 s**. The stock Ridge Carver kept **24.34 m/s** in the wide full-steer benchmark versus **23.76 m/s** for the maxed starter. The maxed Carver kept **27.28 m/s** in that benchmark and finished zones in **44.93 s**. Its stock zones time was **52.38 s**, so a player moving from a maxed starter to a stock Carver trades straight-line pace for cornering. The current default rival profiles, purchase prices, saved upgrade counts and qualification thresholds are preserved. These measurements support the tuning proposal. Recognition by feel in the approval runs is still the acceptance criterion.

## Phase 6A.2 independent upgrade measurements

These measurements record the Phase 6A.2 tuning before the Phase 6A.3 proposal above. The fixed-step comparisons use the same board, course, starting pose, seed and steering inputs for each pair. Only the named upgrade changes from stock to max. The test also checks that every intermediate upgrade improves its measured outcome. Top-speed and acceleration tests start from rest and use a straight 30% descent to reach the normal speed cap under ordinary drive. The displayed speed cap is a ceiling. Shallower grades and turns can settle below it.

| Attribute and measurement | Alpine Longboard | Summit Speed | Ridge Carver |
| --- | ---: | ---: | ---: |
| Speed, measured normal maximum (m/s) | 26.90 → 29.90 | 29.50 → 34.00 | 26.90 → 30.15 |
| Acceleration, time to the same stock cap (s) | 4.66 → 4.08 | 4.38 → 4.12 | 4.66 → 4.13 |
| Acceleration, time to 95% of the same cap (s) | 3.94 → 3.42 | 3.56 → 3.34 | 3.94 → 3.46 |
| Handling, speed after 1.2 s at full steer from 26 m/s (m/s) | 20.07 → 22.38 | 19.44 → 21.99 | 22.99 → 24.08 |
| Handling, heading change in the same turn (rad) | 1.14 → 1.29 | 1.08 → 1.25 | 1.32 → 1.40 |
| Stability, speed just after side contact (m/s) | 19.38 → 19.90 | 19.11 → 19.74 | 19.82 → 20.20 |
| Stability, sideways kick from that contact (m/s) | 1.80 → 1.44 | 2.00 → 1.57 | 1.50 → 1.24 |
| Recovery, speed 1 s after a direct obstacle impact (m/s) | 16.77 → 17.83 | 18.93 → 20.36 | 17.62 → 18.68 |
| Recovery, time to regain 80% of the speed lost at impact (s) | 1.68 → 1.45 | 1.30 → 1.09 | 1.50 → 1.28 |

The landing comparisons drive each jump from the same approach and measure speed immediately after actual touchdown. Incoming speed and airtime match within each stock/max pair.

| Landing (m/s) | Alpine Longboard | Summit Speed | Ridge Carver |
| --- | ---: | ---: | ---: |
| Straight ramp | 23.10 → 23.98 | 23.19 → 24.44 | 23.98 → 24.57 |
| Alpine left roll | 16.39 → 17.01 | 16.43 → 17.32 | 17.01 → 17.43 |
| Snow right roll | 16.82 → 17.46 | 16.90 → 17.82 | 17.46 → 17.89 |
| Cinematic gap into Snow | 21.20 → 22.01 | 21.46 → 22.62 | 22.01 → 22.54 |
| Cinematic gap into Desert | 21.20 → 22.01 | 21.46 → 22.62 | 22.01 → 22.54 |

Before this phase, Stability changed the speed penalty while the sideways impulse stayed at 1.80 m/s for every setup. It now scales that impulse both on the ground and during cinematic flight, using the same geometric separation. The prior direct-hit comparison regained 80% of lost speed only about 0.08 s sooner at max Recovery. A first obstacle or rail impact now starts a 1.6 s drive window whose effect continues after a quick physical clearance. The multiplier applies only to positive drive and does not stack across hits. The Longboard still goes from 22.59 to 11.30 m/s in the controlled hit, with exactly half speed at full precision. It clears in 0.31 s in both setups and keeps moving throughout. The window is independent of contact animation and booster activation. The existing true off-road fall and cinematic checkpoint behaviors remain distinct.

### Manual performance comparison

Use the existing unified route from a fresh attempt for each run. These presets apply a single maxed track in memory. Shop fixtures with `equipment=soft` or `equipment=hard` use their saved equipped boards. In the links below, replace `board=longboard` with `board=speed` or `board=handling` to compare the other boards. Run at normal speed without a `maxSpeed` override.

| Upgrade | Stock versus max setup | Repeatable approach |
| --- | --- | --- |
| Speed | [Stock solo](http://127.0.0.1:4173/?debug=1&course=zones&rivals=0&board=longboard) · [Max speed](http://127.0.0.1:4173/?debug=1&course=zones&rivals=0&board=longboard&maxAttribute=maxNormalSpeed) | `window.__DL.skipTo(12, 15, 0)`, release steering and use one test booster on the opening straight. Compare the HUD peak before the bend. |
| Acceleration | Same stock solo · [Max acceleration](http://127.0.0.1:4173/?debug=1&course=zones&rivals=0&board=longboard&maxAttribute=acceleration) | Press Play and release steering. Compare time to 20 m/s (72 km/h) on the opening straight with no boosters. The fixed-step descent test above measures the actual time to the cap. |
| Handling | Same stock solo · [Max handling](http://127.0.0.1:4173/?debug=1&course=zones&rivals=0&board=longboard&maxAttribute=handling) | `window.__DL.skipTo(30, 26, 0)`. Hold the same direction for about a quarter of a second and release before reaching the rail. Compare heading and speed. Then use the hairpin at station 172 to compare controllability through a sustained corner. |
| Stability | [Stock with Mia](http://127.0.0.1:4173/?debug=1&course=zones&rivals=1&board=longboard) · [Max stability with Mia](http://127.0.0.1:4173/?debug=1&course=zones&rivals=1&board=longboard&maxAttribute=stability) | Start both runs and let Mia launch. As she reaches cruising speed on the opening straight, run `const [, mia] = window.__DL.state().racers; window.__DL.skipTo(mia.s, mia.speed, mia.lat + (mia.lat > 0 ? -0.86 : 0.86))`. Release steering and compare the sideways kick and speed after contact. |
| Recovery | Same stock solo · [Max recovery](http://127.0.0.1:4173/?debug=1&course=zones&rivals=0&board=longboard&maxAttribute=recovery) | `window.__DL.skipTo(313.68, 22, -1.85)` aims at the barrier. Release steering. Compare the first speed drop, clear-side movement and the following second of acceleration. This debug approach measured about 11.47 m/s immediately in both runs and 18.75 → 19.80 m/s after one second. |
| Landing | [Stock staged solo](http://127.0.0.1:4173/?debug=1&course=zones&stages=1&rivals=0&board=longboard) · [Max landing staged solo](http://127.0.0.1:4173/?debug=1&course=zones&stages=1&rivals=0&board=longboard&maxAttribute=landingControl) | Use the same neutral approaches for both runs. Use `window.__DL.skipTo(window.__DL.state().rampEnd - 6, 27, 0.4)` for the ordinary ramp, `skipTo(59, 25, 0)` and `skipTo(834, 25, 0)` for the rolls, and `skipTo(468, 26, 0)` and `skipTo(966, 26, -0.65)` for the gaps. Call each with `window.__DL`. Compare speed at touchdown. |

`window.__DL.state().player` exposes speed in m/s, heading in radians, the actual six attributes and the remaining obstacle drive time. HUD speed is in km/h. Use the fixed-step test for exact comparisons and the debug route to judge handling and feel.

### Responsive acceptance

Open the [isolated garage](http://127.0.0.1:4173/?debug=1&course=zones&equipment=soft) and check an owned board at 360 × 640, 320 × 568, a taller phone with safe areas, and the centered desktop stage. The showroom uses the space left between the header, footer and upgrade panel. The preview, title and gaps compact first, leaving six 44 px upgrade rows and the Race action visible at typical sizes. Check long board names and coin values for horizontal overflow. Open a locked board's requirements and verify that only the garage center scrolls, with Back and Race still accessible. Switch back to an owned board and verify the view returns to the top. Very short viewports and enlarged text can still scroll inside the garage to keep controls reachable.

## Catalog and price configuration

Add a key to the catalog in [equipment.ts](../src/content/equipment.ts). The key is the stable save ID. Each record defines its display name, description, model, model or image preview, equipment tier, price, requirements, six base values, and six upgrade tracks. Each track sets `maxTier` and either a constant `increase` or one increase per tier. A price array supplies final per-tier prices. A formula uses `round(initial × growth^(tier − 1) × boardMultiplier)`. Formula tracks can have separate initial prices and growth by attribute. The existing three entries all reference the same board GLB.

PR uses resolved simulation values. Normal speed is bounded to 18–35 m/s and multipliers to 0.75–2.10. The multiplier calibration still treats 1.50 as the former maximum reference, so an identical set of attributes gives the same PR as before. Full physical bounds now reach 1,560 PR. The weights are 30% speed, 20% acceleration, 20% handling, and 10% each for stability, recovery and landing control. PR is rounded to one decimal internally. Track and PR validation checks that upgrades stay within physical bounds and increase PR. PR is an input to eligibility only.

Set `equipment: { mode: "soft", recommendedPR: 500 }` or `equipment: { mode: "hard", minimumPR: 460, recommendedPR: 500 }` on a playable level definition to opt into a gate. The race's minimum and recommendation can be set independently. Existing campaign routing still leads to the playable Alpine race.

### Phase 6A.3 proposed catalog tuning

| Board | Tier | Buy | Availability | Normal speed stock → maxed | Stock → maxed PR | All upgrades |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| Alpine Longboard (`longboard`) | 1 | Starter grant | Granted on new and migrated saves | 26.9 → 31.05 m/s | 390.4 → 917.6 | 5,311 coins |
| Summit Speed (`speed`) | 2 | 3,200 | Reach Level 9, earn 28 total stars, own a 455 PR board, own Alpine Longboard with speed and handling at tier 2 | 31.8 → 34.3 m/s | 555.5 → 1,022.3 | 7,892 coins |
| Ridge Carver (`handling`) | 2 | 2,800 | Reach Level 9, earn 28 total stars, own Alpine Longboard with stability and landing control at tier 2 | 26.9 → 31.15 m/s | 654.4 → 1,156.1 | 7,310 coins |

| Board | Acceleration | Handling | Stability | Recovery | Landing control |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alpine Longboard | 1.00 + 0.083/tier | 1.00 + 0.080/tier | 1.00 + 0.075/tier | 1.00 + 0.140/tier | 1.00 + 0.140/tier |
| Summit Speed | 1.52 + 0.062/tier | 0.90 + 0.085/tier | 0.90 + 0.075/tier | 0.95 + 0.135/tier | 0.90 + 0.130/tier |
| Ridge Carver | 1.00 + 0.075/tier | 1.54 + 0.075/tier | 1.45 + 0.085/tier | 1.20 + 0.130/tier | 1.25 + 0.125/tier |

Each initial track has five tiers. Normal speed increases by 0.83, 0.50 and 0.85 m/s per tier respectively. The Longboard's speed tiers cost **95, 140, 200, 290 and 415** coins. Other tracks use growth 1.43. The starter's formula tracks begin at 60–85 coins. Summit Speed and Ridge Carver apply a 1.35 or 1.25 multiplier to their respective formula prices.

## Deterministic benchmark

The existing fixed-step harness sends steering inputs through the player path, with the existing rival fields, road pads and collectibles. Every entry uses zero purchased boosters. Partial means tier 2 on all six attributes. Launch is speed at 3 seconds on a flat course. Corner is the speed left after 1.2 seconds of full steering starting at 26 m/s in a controlled wide section. The course columns report finish times with stock geometry. Across all runs there were zero player obstacle or rail impacts.

| Board / upgrades | PR | Normal cap m/s | Alpine peak m/s | Launch m/s | Corner m/s | Alpine finish / place | Pickups / payout | Zones finish |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: |
| Longboard stock | 390.4 | 26.90 | 30.00 | 12.81 | 20.07 | 54.08 s / 4th | 294 / 0 | 53.13 s |
| Longboard partial | 601.3 | 28.56 | 31.66 | 15.03 | 21.53 | 50.41 s / 2nd | 304 / 1,620 | 49.71 s |
| Longboard max | 917.6 | 31.05 | 34.15 | 18.34 | 23.76 | 46.50 s / 1st | 315 / 1,705 | 45.29 s |
| Speed stock | 555.5 | 31.80 | 32.30 | 19.72 | 19.49 | 46.78 s / 1st | 312 / 1,690 | 46.45 s |
| Speed partial | 742.2 | 32.80 | 33.30 | 21.34 | 20.97 | 44.99 s / 1st | 317 / 1,715 | 44.41 s |
| Speed max | 1,022.3 | 34.30 | 34.80 | 23.76 | 23.37 | 42.65 s / 1st | 312 / 1,690 | 41.98 s |
| Carver stock | 654.4 | 26.90 | 30.00 | 12.81 | 24.34 | 53.55 s / 4th | 295 / 0 | 52.38 s |
| Carver partial | 855.1 | 28.60 | 31.70 | 14.82 | 25.50 | 50.57 s / 2nd | 304 / 1,620 | 49.04 s |
| Carver max | 1,156.1 | 31.15 | 34.25 | 17.81 | 27.28 | 46.01 s / 1st | 314 / 1,700 | 44.93 s |

The existing production wallet begins at 1,245 coins. Taking every starter track to tier 2 costs 1,111 and leaves 134. The measured second-place run adds two stars and 1,620 coins. At that payout, two podium completions cover either Tier 2 purchase. Summit Speed leaves 174 coins and Ridge Carver leaves 574. At 150 pickups and second place, the 850-coin payout puts either purchase at four podiums. Summit Speed's and Ridge Carver's own tier-2 sets cost 1,656 and 1,534 coins respectively.

The baseline podium rule pays zero for fourth place, even with many pickups. Players who spend their initial wallet on upgrades with little effect on their line or pace may take longer to earn the next board. The stock Carver also placed fourth in this Alpine replay despite its higher PR. Use the cornering advantage and course times alongside PR when tuning future recommendations. Zones paid a theoretical 2,405 coins per win at 455 pickups in this replay. The fixture pays nothing into saves. Alpine pickup and payout measurements come from scripted lines. Human pickup counts, good spending paths for new players, and the lifespan across a multi-level campaign require playtesting and more campaign content. The quoted prices and thresholds are proposals configured for review.

## Manual verification

Start the existing Vite server with `npm.cmd run dev`. These URLs use its default port. If Vite chooses a different port, use the one printed by the server.

| Scenario | URL |
| --- | --- |
| Production shop and Alpine race | [http://127.0.0.1:4173/](http://127.0.0.1:4173/) |
| Isolated garage and soft recommendation | [http://127.0.0.1:4173/?debug=1&course=zones&equipment=soft](http://127.0.0.1:4173/?debug=1&course=zones&equipment=soft) |
| Same isolated garage and hard gate | [http://127.0.0.1:4173/?debug=1&course=zones&equipment=hard](http://127.0.0.1:4173/?debug=1&course=zones&equipment=hard) |
| Separate empty-wallet fixture | [http://127.0.0.1:4173/?debug=1&course=zones&equipment=soft&wallet=low](http://127.0.0.1:4173/?debug=1&course=zones&equipment=soft&wallet=low) |
| Garage with staged-race geometry | [http://127.0.0.1:4173/?debug=1&course=zones&stages=1&equipment=soft](http://127.0.0.1:4173/?debug=1&course=zones&stages=1&equipment=soft) |

1. Open hard mode with a fresh equipment test slot. Both the map and garage should show **Upgrade your skateboard** with a partially filled readiness meter. Check that **PLAY** and **Race** explain the block. Open soft mode and confirm the same board sees a recommendation and can enter.
2. Open **Shop**. Compare the workshop, lighting, platform and hierarchy against the approved mockup. Browse with arrows, keyboard, dots, and a quick touch swipe. Check drag rotation, board transition, unlock goals, wallet and all six upgrade rows. Try a narrow portrait screen, a safe-area device and centered desktop. Check that the header and Race footer remain reachable and that short screens can scroll the center without a visible scrollbar. Close with Back and Escape. Confirm focus returns to the map. In reduced-motion mode, the board should sit still until dragged.
3. In the funded test garage, upgrade the Longboard's maximum speed, acceleration and handling twice each. Summit Speed should become available. Buy it, check the coin deduction once, then equip it separately. Try a rapid double-tap on an upgrade and confirm every completed tier has a corresponding charge. Upgrade stability and landing control twice on the Longboard to make Ridge Carver available. Buy and equip it, then switch back and confirm each board retained its own upgrades.
4. Bring each track to its configurable cap and check that its final segment lights up and the price becomes **Max**. Use the empty-wallet URL to check dimmed prices and the coin shortfall message. Confirm buying, equipping and upgrading each give feedback. The funded slot starts with 28,000 coins and milestone stars.
5. Equip a qualifying board in hard mode. Browse away from it, press the garage's **Race** button, and verify the equipped board starts the race. Compare launch, cornering and speed in the uncapped fixture. Inspect `window.__DL.state().player.performance` for actual race values. Press **B** or use the HUD booster. Check a single half-speed impact on an obstacle, shorter recovery when upgraded, and stability and landing response in play. Use **Back to Map** from pause or a loss, or **Next** from a podium result, to return to Shop.
6. Refresh and confirm the fixture wallet, ownership, equipped board and individual tiers persisted. Open production separately and verify its wallet, boosters and progress are independent. The normal and low-wallet fixtures each have their own browser save key. Soft and hard modes share the normal fixture key. Clear only `downhill-legends-equipment-test-v1` or `downhill-legends-equipment-test-low-v1` from local storage if you need a fresh fixture.

Standard debug routes retain their board overrides. The equipment fixtures use the garage's equipped board and accept the existing rival count and speed options. All debug runs keep their per-run booster and reward behavior. Equipment writes use the fixture's own save slot. The Phase 6A.1 design is visually accepted. The compact layout, manual equipment feel and Phase 4F.2 stunt acceptance remain for device review.

## Automated verification

Phase 6A.3 passed 61 focused regressions, standalone TypeScript and one production build. Tests cover production equipment application, deterministic comparison presets, pad and booster speed limits, HUD conversion, exact collision loss, all six upgrade tracks and stock through maxed benchmark runs. Vite reported its existing font stylesheet and bundle-size warnings. Hands-on approval of the perceived differences remains pending.

Phase 6A.2 passed 55 focused regressions, including independent tier comparisons for all boards, ground and airborne contact, the exact obstacle penalty, landing paths, manual steering, debug and save isolation, and garage interaction. Standalone TypeScript and one production build passed. Device layout and rendered handling review remain pending.

Phase 6A.1 passed 16 focused tests, including swipe classification, readiness presentation, lock and purchase rules, save migration, debug isolation and equipped-board simulation. Standalone TypeScript and one production build passed. Vite reported the existing runtime font stylesheet and bundle-size warnings. Browser layout, Three.js presentation and device gestures await manual review.

At the original Phase 6A checkpoint, `npm.cmd test` passed all 89 tests. The eight Phase 6A cases covered migration, purchase and unlock rules, independent upgrades and transaction failures, PR, race entry and debug isolation, production reward concurrency, actual simulation outcomes and fixed-step economy benchmarks.

## Changed files

| Area | Files |
| --- | --- |
| Catalog, qualification and debug fixture | `src/content/equipment.ts`, `src/content/equipmentTest.ts`, `src/content/levels.ts`, `src/content/roster.ts`, `src/app/debug.ts` |
| Garage, home and model preview | `index.html`, `src/home/home.ts`, `src/home/home.css`, `src/home/garage.ts`, `src/rendering/boardPreview.ts` |
| Equipment transactions and save migration | `src/persistence/equipment.ts`, `src/persistence/save.ts` |
| Race setup, results and return to map | `src/app/game.ts`, `src/race/race.ts`, `src/race/stages.ts`, `src/race/hud.ts` |
| Automated verification | `tests/race.test.mjs` |
| Project documentation | `README.md`, `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT_ROADMAP.md`, `docs/EQUIPMENT.md`, `docs/MASTER_REQUIREMENTS.md`, `docs/PROJECT_HANDOVER.md`, `docs/RACING-MECHANICS.md` |

Phase 6A.1 adds `src/home/garage.css` and updates the existing home, garage, preview, rendering and token files. Equipment and app changes supply player-facing unlock messages, readiness, and transaction results to those views.

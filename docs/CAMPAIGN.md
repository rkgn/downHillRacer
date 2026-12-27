# Phase 6B Campaign, race results and rewards

Phase 6B is implemented on `feature/racing-mechanics`. The approved winding map from `fd360f2` hosts the playable markers and star gates. Production opens the existing Alpine race as Level 9. Other production markers indicate future races. The six-level campaign uses isolated saves and existing courses, artwork, riders and skateboard assets. Visual verification of the restored map and Phase 6B race transitions is pending.

## Phase 8A production registration

Follow the [publishing guide](PUBLISHING.md). The initial registry is empty and Alpine remains playable as Level 9. Production reads the checked-in registry on startup. The author chooses an unused number to place a race on the path. Studio assigns that same number as its permanent numeric save key. Updates keep both values and the campaign group fixed. Replacements increment the revision, including an explicit replacement of built-in Alpine from version 1. They cannot delete races or change a shared group's rules.

The existing ten marker positions repeat for populated ranges of ten. Swipe vertically, scroll or use Page Up and Page Down on the map. Empty slots stay unavailable. Normal selection uses the first unlocked race without stars, then the last unlocked race when all eligible races have stars. Existing race entry and Next Level checks still apply.

Content revisions never change the save key. Existing records, including legacy placeholder records for the same numeric key, retain their stars, best times and completion history. New keys start with zero stars and no best time. Progression derives availability and preserves earned unlocks. Wallet, inventory, board ownership, equipment selection, tiers and attempt claims keep their existing persistence rules. New reward settings apply to future results. The publisher never touches player storage. Older game builds cannot be relied on to preserve flags or claims for newer levels they do not recognize.

## Phase 8A.1 production progression

With no additions, Alpine 9 is open. When a preceding number exists, the campaign default requires two stars on it. Thus adding 1–8 and 10 puts Alpine behind 8 without changing its course, revision or save key. On a fresh save only 1 opens. Third place records one star and keeps the next race locked. Second or first opens it. Home selects the next unstarred open race. Completed races can be replayed, and a worse finish keeps the best stars.

Studio's **Campaign default** uses the preceding number if present. **Available** explicitly opens the level within its group. Authored star, group and equipment conditions still apply. Previously saved unlocks and completions survive, so an older player can retain Alpine access. Use a fresh profile to verify the default sequence. [Ten-level workflow](PUBLISHING.md#complete-levels-110-around-alpine)

## Configuration and unlocks

The following table describes the isolated development fixture.

| Level | Race | Course | Entry |
| --- | --- | --- | --- |
| 1 | Pine Run | Existing Alpine | Open |
| 2 | Canyon Circuit | Existing continuous zones | Two stars on Level 1. Board upgrades recommended. |
| 3 | Snowline Leap | Existing staged zones | Two stars on Level 2. Two disconnected jumps. |
| 4 | Frontier Rush | Existing continuous zones with upgraded rivals | Frontier Tour unlocked and an upgraded or stronger board equipped. |
| 5 | Summit Showdown | Existing Alpine with upgraded rivals | Two stars on Level 4. |
| 6 | Skyline Relay | Existing staged zones with four rivals | Two stars on Level 5. |

Summit Circuit contains levels 1–3. Frontier Tour contains levels 4–6 and opens at seven of nine Summit Circuit stars. For example, first, second and second will unlock it. A completed optional video opens Frontier Tour once its prerequisite chapter is open. Level 4 still checks the equipped board. Levels 5 and 6 still check their own prerequisites. Equipping or owning a board is independent of opening a chapter.

Level IDs identify saved progress, and author-defined order controls the display number and Next Level. Each chapter is associated through its levels' chapter IDs. Level and chapter rules can combine total stars, stars within a named chapter and best stars on specific levels. A prerequisite chapter can gate the normal and video paths. Each level uses the existing course configuration for road sections, staged jumps, environment zones, rival roster and collectible placements. Frontier rivals use upgraded boards and driving profiles with quicker reactions and lower aim error. Rival entries also accept direct attribute overrides. Board milestone requirements use campaign level order and can combine stars, performance, previous ownership and prior upgrades, including fully upgraded boards.

For a configuration example, Level 2 declares a two-star prerequisite on Level 1 and a soft recommendation. Level 4 declares a hard minimum. The fixture's Summit Speed board requires reaching Level 3, earning four stars, meeting the board performance requirement and buying two starter speed and handling upgrades. On production Alpine, the two purchasable boards require one star with the existing Level 9 milestone, board prerequisites and prices. That preserves the original one-star progression step for fresh saves starting at zero. [Level schema and production Alpine](../src/content/levels.ts) · [Six-level fixture](../src/content/campaignTest.ts) · [Garage rules](EQUIPMENT.md)

## Race payout and records

A first-place finish earns three stars, second earns two, third earns one and every lower place earns zero. The map uses the highest earned stars per level. A faster defeat can improve the time without changing the rating. Every finalized result pays the value of collected coins.

| Development fixture example with two pickups | Collected | Podium | First completion | Replay | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| First attempt, fourth | 2 | 0 | 0 | 0 | 2 |
| Another fourth-place finish | 2 | 0 | 0 | 20 | 22 |
| First podium on the level, second place | 2 | 100 | 50 | 0 | 152 |
| Later podium, third place | 2 | 70 | 0 | 20 | 92 |

One collected coin equals one wallet coin on podium finishes and defeats. New attempts ignore legacy conversion factors. Preserve historical balances and claims. Level Studio edits the five bonus amounts separately. Podium bonuses are 130, 100 and 70. In the fixture, a replay pays 20 after any previous finish unless this run earns the one-time 50-coin first completion. A video can add the eligible payout once. On the 152-coin result, a confirmed video adds 152 for a total of 304. The global multiplier is 2×. Every new positive payout qualifies regardless of place. Legacy per-level component lists and place limits are ignored. Already settled amounts stay unchanged. The production Alpine race keeps the previous podium amounts and adds the pickup payout on defeats. Fixture first-completion, replay and video bonuses use the debug campaign. Final balancing belongs to Phase 6C.

## Save migration and advertisement behavior

The production save key remains `downhill-legends-race-v1`. Loading validates wallet, inventory, board ownership and tiers, ranks and times. Existing numeric level IDs, ratings, times, bonus stars and wallet are carried forward, including records for the earlier map placeholders. Fresh production saves start with zero stars and the existing starting wallet. Named debug presets can seed specific progression states. Prior podiums or legacy completions count as first completions. The migration adds level and chapter unlock flags, first-completion markers and a claim record for each settled attempt. It writes along with the next save transaction.

The finish line commits payout and records together. Retrying, another finish event or refreshing cannot credit that attempt twice. Confirmed race video rewards update the same claim as the wallet in one transaction. Chapter video claims unlock the named chapter without changing stars, wallet or equipment. Browser Web Locks serialize writes by slot where supported. The fallback keeps same-page writes synchronous. Results are shown during the current play session, and a refresh loads committed progress on the campaign screen.

Production has an unavailable provider. Studio and the development full-race debug route offer **Test only** doubling on the current result without writing progression. The isolated campaign fixture uses a direct test claim by default and for the legacy `ad=completed` race preview. It can also exercise cancellation, failure and unavailability. Chapter video fixtures remain separate. No ad SDK or delivery is integrated. The debug campaign profiles use distinct persistent slots, independent of production and other debug modes.

### Ad-free tester build

Run `npm.cmd run build:tester` and then `npm.cmd run preview -- --outDir dist-tester`. Open the printed URL without debug parameters. This explicit Vite mode uses the published campaign and a separate `downhill-legends-ad-free-tester-v1` save for progress, wallet, equipment, boosters and settings. The **Test only** action credits the extra payout once without calling an ad provider. Keep this build separate from commercial distribution. Normal `npm.cmd run build` outputs to `dist` and has no query parameter to enable tester payouts in the production save.

## Phase 6B.1 animated results

The portrait results show actual place, earned stars, finish time, a personal best when applicable and the settled coin payout. First, second and third place use gold, silver and bronze headers with a level-completion ribbon. Defeat shows Race Lost, three empty stars and any earned pickup or replay coins. The existing finish coast leads into a front three-quarter view that uses the same renderer, finish straight, equipped rider and board model. First and second reuse the Celebrate clip. Third uses a smile and nod. Defeat uses the idle stance, disappointed expression and a chest bow. The current boards share one model, and the existing clip celebrates with the rider standing on the deck.

Podium confetti, staggered stars, a coin count-up and the action entrance run during the results. The controls respond as soon as the settlement allows them. Reduced motion shows a fixed rider pose and final totals. Fitting the rider into the opening above the stats uses the available stage space, including on shorter viewports. The UI stays mounted through payout and ad updates so the entrance runs once per finish.

Next Level appears for an accessible next course. A hard equipment block offers Upgrade with the next level selected. Defeat offers Retry and, when the garage is available, Upgrade. An eligible video offer displays its exact additional payout. The **2× Coins** button stays visible on victory and defeat, disabled while pending, unavailable, ineligible or already claimed. Completing the video animates the added coins into the total after the existing claim succeeds. A cancelled, failed or unavailable video preserves the settled earnings.

### Direct results previews

These URLs open the Level 1 result with two simulated pickups and a fixed finish time. They settle through the existing isolated campaign test wallet. Reload any link to repeat the placement. Previous attempts in the same profile can change the first-clear, replay and personal-best indicators. Use a fresh private browsing session to see first-clear payouts again.

| Preview | URL |
| --- | --- |
| First place, three stars | [Open first place](http://127.0.0.1:4173/?debug=1&campaign=1&result=1) |
| Second place, two stars | [Open second place](http://127.0.0.1:4173/?debug=1&campaign=1&result=2) |
| Third place, one star | [Open third place](http://127.0.0.1:4173/?debug=1&campaign=1&result=3) |
| Fourth place, zero stars with earned coins | [Open defeat](http://127.0.0.1:4173/?debug=1&campaign=1&result=4) |
| Successful double coins | [Open victory with test coins](http://127.0.0.1:4173/?debug=1&campaign=1&result=1&ad=completed) or [open defeat with test coins](http://127.0.0.1:4173/?debug=1&campaign=1&result=4&ad=completed) |
| Cancelled, failed or unavailable ad | [Cancelled](http://127.0.0.1:4173/?debug=1&campaign=1&result=4&ad=cancelled), [failed](http://127.0.0.1:4173/?debug=1&campaign=1&result=4&ad=failed), [unavailable](http://127.0.0.1:4173/?debug=1&campaign=1&result=4&ad=unavailable) |

- Review all four results on a phone and desktop portrait, including a short 320 × 568 viewport, a device safe area and reduced motion. Check the rider and deck crop, facial expression, star contrast, text wrapping and touch access to each action. On extremely short viewports the overlay can scroll to keep actions reachable.
- Try test coins and cancellation on separate runs. Check that the displayed bonus matches the offer, a successful reward can be claimed once, cancellation keeps the original coins and the unavailable provider leaves the button visible and disabled. Press Retry and Next Level during the entrance to verify that the animations leave the controls usable.
- In a fresh campaign slot, open third place before earning other stars and confirm the next level remains gated. Use the garage profile, play Level 3 and run `window.__DL.finish(2, 2)` to see Upgrade for the locked equipment at Level 4 while using the starter board.
- Finish a real race on the [unified zones route](http://127.0.0.1:4173/?debug=1&course=zones) to review the cut from the finish coast into results. The direct previews start at the result and skip the coast.

## Exact manual testing URLs

The development server uses port 4173. Each named campaign profile starts with the seed below in a fresh browser profile and then persists through reloads. A new private browsing session can repeat a clean run.

| URL | Starting state or behavior |
| --- | --- |
| [Production Alpine](http://127.0.0.1:4173/) | Alpine Level 9 and the production wallet |
| [Campaign start with test coins](http://127.0.0.1:4173/?debug=1&campaign=1&ad=completed) | Level 1, zero earned stars and the starter board |
| [Chapter gate with simulated success](http://127.0.0.1:4173/?debug=1&campaign=1&progress=chapter&ad=completed) | Six Summit Circuit stars, Frontier Tour locked |
| [Chapter gate with a cancelled ad](http://127.0.0.1:4173/?debug=1&campaign=1&progress=chapter&ad=cancelled) | Same chapter slot, video cancels |
| [Chapter gate with a failed ad](http://127.0.0.1:4173/?debug=1&campaign=1&progress=chapter&ad=failed) | Same chapter slot, video fails |
| [Chapter gate with ads unavailable](http://127.0.0.1:4173/?debug=1&campaign=1&progress=chapter&ad=unavailable) | Same chapter slot, chapter offer hidden and results button disabled |
| [Garage and hard entry](http://127.0.0.1:4173/?debug=1&campaign=1&progress=garage&ad=completed) | Seven Summit Circuit stars, Frontier Tour open, stocked test wallet and starter board |
| [Unified staged regression](http://127.0.0.1:4173/?debug=1&course=zones&stages=1) | Original staged race benchmark |
| [Unified rivals and speed regression](http://127.0.0.1:4173/?debug=1&course=zones&rivals=10&maxSpeed=40) | Original continuous benchmark with ten rivals and a 40 km/h cap |

## Manual acceptance checklist

- In the fresh campaign, select a locked race and read its requirement. Complete Pine Run in third and check that Canyon Circuit remains locked. Improve to second or first and click Next Level into Canyon Circuit. Confirm it uses the zones course. Retry and confirm the same course and an independent run.
- Check a fourth-place finish after collecting coins. Inspect the pickup and wallet after Home and refresh. Replay for the 20-coin fixture bonus. Compare first and repeat podium payouts. On a successful ad profile, press 2× Coins and confirm the bonus appears once, including after rapid taps and refresh.
- With the six-star profile, try failed and cancelled chapter ads first. Confirm Frontier Tour stays locked. Use a separate fresh session to complete a chapter ad, check that stars remain at six, and confirm that Frontier Rush still requires a better board. In the unavailable profile, improve any two-star Summit finish to three stars for the normal unlock.
- In the garage profile, select Frontier Rush and check the readiness meter, text and blocked Play and Race actions. Buy two speed, acceleration and handling upgrades on the starter and try Race from the garage. Confirm that availability alone leaves equipment unchanged. Purchasing equips the board immediately. Manually equip another owned board and check the next race. Confirm finishing Frontier Rush in second opens Summit Showdown.
- On a short portrait viewport and a phone, check the restored artwork, markers, PLAY and bottom navigation. Tap a locked marker or the stone gate to reveal its requirement. An eligible, available video action appears in the gate message after tapping the gate. Tap an unavailable production marker and confirm that PLAY shows its status. Run Snowline Leap through both disconnected jumps. Alternate it with Alpine or a zones race and inspect the course transition, roster, frame pacing and touch steering.
- For quick results checks, start a race on a campaign debug URL and run `window.__DL.finish(4, 2)` in the console for fourth place and two pickups. Use `window.__DL.finish(2, 2)` for second or `window.__DL.finish(1, 2)` for first on a new attempt. Finish and reload the production URL separately to check debug isolation.

## Automated verification

All 107 race tests passed after restoring the path, along with standalone TypeScript checking and one Vite production build. Coverage includes the original marker coordinates, saved ratings and wallet, automatic selection on return Home, and replay of a previously unlocked course. The suite also covers the existing 320-level configuration, both fixture chapters, finish-line payouts, migration, equipment gates and concurrent reward claims. The build retained its runtime font stylesheet and JavaScript chunk-size warnings.

The follow-up home cleanup passed seven focused regressions, including a production URL with campaign, advertisement and equipment fixture parameters. That URL kept Alpine, the production save, and the unavailable ad provider.

Phase 6B.1 passed 29 focused regressions, standalone TypeScript checking and one production build. The tests cover locked crossing order, all four placements, payout and best-record preservation, coin animation and cancellation, exactly-once ad claims, debug isolation, Retry and Next routing, and the hard equipment gate. The actual GLB rider and board fit inside a sampled 320 × 568 portrait layout's camera opening during the results poses on the Alpine, continuous zones and staged courses. The build reports the existing runtime font stylesheet and large JavaScript chunk warnings. Rendered composition, responsive layout and device performance await user verification.

## Changed files

- Campaign data and rival equipment in [levels.ts](../src/content/levels.ts), [campaignTest.ts](../src/content/campaignTest.ts) and [equipment.ts](../src/content/equipment.ts).
- Race entry, navigation, scoped input and development controls in [game.ts](../src/app/game.ts), [debug.ts](../src/app/debug.ts) and [input.ts](../src/race/input.ts).
- Progression, reward pricing and provider contract in [progression.ts](../src/race/progression.ts), [rewards.ts](../src/race/rewards.ts) and [rewardedAds.ts](../src/app/rewardedAds.ts).
- Saved progress and wallet transactions in [save.ts](../src/persistence/save.ts), [campaign.ts](../src/persistence/campaign.ts) and [equipment.ts](../src/persistence/equipment.ts).
- Campaign and result presentation in [index.html](../index.html), [home.ts](../src/home/home.ts), [home.css](../src/home/home.css), [garage.ts](../src/home/garage.ts), [hud.ts](../src/race/hud.ts) and [style.css](../src/style.css).
- Course and rider resource lifecycle in [world.ts](../src/rendering/world.ts), [alpineRoad.ts](../src/rendering/alpineRoad.ts) and [rider.ts](../src/rendering/rider.ts).
- Regression coverage in [race.test.mjs](../tests/race.test.mjs).
- Project records in this guide, the [README](../README.md), [roadmap](DEVELOPMENT_ROADMAP.md), [handover](PROJECT_HANDOVER.md), [requirements](MASTER_REQUIREMENTS.md), [architecture](ARCHITECTURE.md), [equipment guide](EQUIPMENT.md), [racing mechanics](RACING-MECHANICS.md) and [staged racing guide](STAGED_RACING.md).

# Developer Level Studio

The owner accepted the Phase 7A and 7B race-authoring screens. Phase 7C diagnostics and 8A publishing await interactive review. Phase 8B production authoring is postponed.

## Prepare for Publication

Follow the [junior developer guide](PUBLISHING.md) for single levels, batches and replacements. Select the working draft or saved drafts. Changing the selection clears approval. Review the compiled counts, road environments, jumps, entry rules, rewards and validation messages. Expand a matching analysis report when available. Studio keeps the latest 100 reports in memory for this session and hides stale results.

Approval requires your own actual-game playtest. **Export publication package** produces a ready file. The browser never writes production content. **Edit published** opens a working copy with a fixed number and expected revision. **Duplicate Level** clears replacement intent. A saved draft remains separate from the published campaign. After export, follow the displayed PowerShell preview and apply instructions. Only the local command applies reviewed changes. **Playtest** uses isolated test coins and leaves production coins, stars and progression unchanged.

## Start

From the repository root run `npm.cmd run studio`. Open [Level Studio](http://127.0.0.1:4174/tools/level-studio/). The separate Vite entry uses loopback and strict port 4174. Allow pop-ups for this origin. The root URL serves the game.

**New Level → Save & Playtest** is the shortest path. The suggested number skips production and saved levels. A 1,000 m Easy Mountain / Alpine race already has a paved road, collectibles, obstacles and rivals. A different target is allowed. Adjust road lengths or use **Fit Roads to Target** before testing.

## Author a mixed race

1. Start a new level. In **Roads**, set Road 1 to 200 m. Select **Add Road** three times. Set the new environments and lengths to Desert 200 m, Snow 300 m and Countryside 300 m. Check the 1,000 m total.
2. Select a road by its number or in the layout summary. Choose full width, surface, curves, downhill steepness and edges. Advanced Options includes individual bends, tilt and separate sides. Positive tilt raises the right edge. Surface materials share the game's handling rules.
3. Drag a card or use **Move Up** and **Move Down**. The start-to-finish summary shows actual compiled counts and positions within each road. The strips are distance diagrams. Use Playtest to judge curvature, banking and scenery.
4. **Add Road** can extend a full course. Fit explicitly redistributes editable stretches with a 10 m minimum, reserving locked lengths, approach and landing geometry. Unlock a road before reshaping it. Starter placements adjust to length edits until you customize objects. Manually edited placements keep their local distances. If a road becomes too short, move an object, shorten a trail or lengthen the road again.
5. **Cinematic Jump** connects to the next road. Prepare both roads when prompted. Choose a 42 m gap with 29 m drop or a 46 m gap with 34 m drop. Production jump physics, straight approach, checkpoint and landing checks still apply. Road length includes the takeoff and excludes open air. Reordering changes the landing destination. Keep custom landing geometry with its approach, or change to **Continue directly** first.
6. Difficulty presets initialize bends, grades, obstacle frequency, coin patterns, magnets and rival behaviour. Applying a preset replaces unlocked shapes, ground objects, connected ramps and rival tuning after confirmation. Save a duplicate before comparing alternate layouts.

## Obstacles & Collectibles

Select the road first. Distances start at zero for that road. Use **Quantity** or **Spacing**. The end is a limit, and protected or occupied areas can reduce the result. Compare the placement message with the actual compiled counts in the summary. Expand **Edit placement** to move objects within or between roads. Remove a specific placement or explicitly clear a road before rebuilding it.

For a repeatable example on a clear 200 m second road, use these settings.

| Object | Controls | Expected result |
| --- | --- | --- |
| Rock | Automatic, spacing 40 m, start 10 m, end 90 m | Three rocks at 10, 50 and 90 m |
| Coins | Start 105 m, end 125 m, quantity 12, three straight trails, lead magnet enabled | Four coins per trail and one magnet 6 m before the first row |
| Standard Ramp | Start 135 m, end 190 m, quantity one | One connected ramp with space to land |

Automatic placement keeps space for a clear approach and landing. Reserve roughly 75 m for a ramp. The game supports one standard ramp and multiple tilted ramps. For airborne pickups expand **Over Ramp** below the ramp or **Across Jump** on its takeoff road. Select a trail count, coins per trail and optional airborne magnet. Flights use benchmark reference paths. Standalone floating magnets and arbitrary air coordinates are outside the course format. Engine clearance can filter pickups. Use the compiled totals and playtest before accepting the layout.

## Rivals and rewards

Set **Number of Rivals** to zero for solo, or choose a field within the existing Studio limit of 64 rivals. Leave enough starting space before the first jump. Difficulty adjusts actual driving decisions and recommended boards. Expand Individual riders for character and skateboard choices. Risk, steering error and obstacle anticipation affect the existing AI. The normal player always uses the equipped owned board with purchased upgrades. Buying equips that board. Manual garage changes persist until another purchase or equipment selection.

**Unlock & Rewards** starts with **Campaign default**. It requires two stars on the preceding number when present and opens entry otherwise. **Available** explicitly removes the level gate. Other choices include a previous podium, earlier-level stars, board recommendations and hard performance requirements. A podium needs one star. Choose two or three stars for a higher threshold. A stock board can fill in the performance score. Any qualifying board works. Campaign group options include total stars and an optional group video unlock. Race playtests bypass access checks.

Each pickup pays one wallet coin. The five editable bonuses are podium places 1–3, first completion and replay. Place alone sets stars at 3, 2, 1 or 0. Fourth or lower is defeat. Time remains independent. **2× Coins** stays visible on both results. It is disabled when unavailable, pending, ineligible or claimed. In production only confirmed ad completion doubles the race payout once. The isolated **Test only** action requires no ad. Historical balances and claims stay unchanged. See [campaign checks](CAMPAIGN.md#direct-results-previews).

## Generate & Playtest

For one level, select an unused number, target, difficulty, number of roads and environment. For a mix, use percentages totaling 100 with at least one road per selected environment. Try 40% Mountain, 30% Desert and 30% Snow on three roads. Choose obstacle, coin, magnet, ramp, jump, pad and rival counts. Select **Generate**. Inspect the actual counts and warnings. Edit the working draft, save it or use **Generate Another Layout**. Reduce density or request more road length if space runs out.

For multiple levels choose a starting number and **Number of Levels** from 1 to 100. Keep difficulty fixed or step up one tier per level to Expert. Each entry uses the chosen road length. The count means new drafts. Published numbers are skipped and saved draft conflicts block the batch. [Prepare nine additions around Alpine 9](PUBLISHING.md#complete-levels-110-around-alpine). **Open Draft** loads a separate working copy. Results are temporary until individually saved or exported. Nothing publishes to the campaign.

**Playtest** uses the actual debug game in a new tab. Close it to return to the same draft. A temporary session-storage snapshot is revalidated before the countdown. The bridge copies the equipped board from this browser origin, which can differ from a game running on port 4173. A fresh origin uses the starter. Gameplay uses the isolated race debug slot without production rewards, inventory spending or campaign changes. Optional speed limits in km/h below a required jump speed are ignored.

## Persistence and compatibility

**Save Draft** stores version 1 JSON under `downhill.studio.1.<key>` in local storage for this origin and profile. Reopen it with **Select Level**. **Export** creates a portable JSON backup. **Import** accepts a Studio version 1 export up to about 2 MB. Save an imported draft explicitly. Matching keys require replacement confirmation. Use **Duplicate Level** for a separate identity and number. Unsaved changes prompt before leaving.

The production race and six debug fixtures open as independent copies. Legacy spline and zoned routes retain their definitions on an unchanged round trip. Explicit conversion enables road editing and can change scenery transitions or replace a spline's original bends. Keep an export of the source. A road-specific position list retains attachment when an edit moves a placement past a road end. Invalid distances or compilation errors block the playtest. Warnings allow testing. No production files are written.

## Authoring field review

The game format remains the source of truth. A is the normal workflow, B is optional detail, C is automatic or preserved on import. Internal field names in this table are developer references only.

| Area | A · normal | B · optional | C · internal |
| --- | --- | --- | --- |
| Draft and level | Level number, target metres, difficulty, default environment | Duplicate, import and export | Version, key, name, order, setting, preview, chapter identity, base lighting, seeds and road options |
| Course | Road order, environment, metres, locks, full width, surface, curves, steepness, edges | Bend direction, angle and length, tilt, percentage, separate edges | Stages and section IDs, origin, heading, profile knots, half-width conversion, grade, banking defaults, easing, inherited seams, custom assets, spline controls, zones, sampling, fence clearance and finish inset |
| Connections | Continue or jump, gap, drop, next road and landing size | Air trails and magnets | Endpoints, yaw, lateral offset, takeoff dimensions, speed envelope, gravity, turn rate, airtime, tricks, checkpoint, camera, reference flight |
| Objects | Type, mode, local range, quantity or spacing, position, trails, pattern, magnet and ramp type | Precise lateral distance, individual movement, airborne counts | Fractions, local anchors, collision dimensions, pad size, trail offsets, wave details, sample times, magnet physics, ramp launch, landing and tricks, legacy seeded collections |
| Riders | Count, difficulty, recommended or manual equipment | Individual character and board, risk, steering error and anticipation | Grid, common launch, player setup, IDs, names, start positions, line bias, personality, reaction, cornering, pace, exit steering, attribute overrides and tiers |
| Progress | Level access, stars, board score, podium, first completion and replay bonuses | Group stars and optional rewarded unlock | Chapter IDs, prerequisite references, place-to-star mapping, pickup value, video components and multiplier |
| Generation | Number, length, difficulty, mix, road and object quantities, rivals | Multiple levels and progression | Random sequence, section bounds, curve frequency, heights, materials, protected windows and generated identities |

## Analyze Level

Select **Analyze Level** for the current working copy, including unsaved changes. For several layouts, generate multiple levels and choose **Analyze Batch** after generation completes. Open a comparison row for details. Each row summarizes validation, finish count, time, podium share and pickups. **Stop and close** cancels the worker. Reports are temporary. Closing the dialog leaves the draft untouched. Saving, playtesting and publishing remain separate decisions.

- Fix blocking errors before racing. Placed counts come from the course compiler. Authored counts reflect the current objects. New generated drafts also remember the original request when quantities differ. Clearance filtering and subsequent edits can both explain shortfalls.
- Distances run from course origin and include gap spans. Road sections cover up to 80 m with samples every 4 m. Review width, turn rate, grade, edges, repeated layouts, dense obstacle groups and clear recovery stretches. Sections with three or more simulated incidents in 50 m deserve a manual run. Width and clearance estimates cannot guarantee a safe line.
- Generation keeps shuffled obstacle spacing and avoids three obstacles inside 55 m. Magnets favour valuable upcoming trails, especially nearby multi-row starts when enabled. The estimated opportunity covers six seconds at 80% of stock starter speed, about 129 m. Fewer magnets may fit than requested. Speed, steering and boosts change actual coverage.
- Ground and air coverage counts distinct coins seen across races and successful flight trials, including attraction. Check uncollected coins in Playtest. A missed pickup alone cannot establish that it is unreachable.
- Solo jump trials start 5 cm before each lip, aligned and centred, with neutral steering. Each of four setups samples three speeds from 15 m/s for connected ramps or the configured cinematic minimum to the lower of the board and jump limits. Read the measured landing distances, check margins under 3 m and review unsafe trials. Tilted landings must stay in the authored zone. Standard ramps use the available road. These samples exclude the approach, rivals and sustained steering.
- Eight fixed-step races compare two steering policies on each stock board and a starter with tier 3 speed, acceleration and handling. Novice steering updates every 200 ms with lateral error and centres on gap approach. Practised steering updates every 50 ms and aims for clear paths, ramps and magnets. The draft supplies rivals and seed. Change **Number of Rivals** and analyze again to compare fields. No inventory boosters are spent. A podium is automatic for any finisher with at most two rivals.
- Runs stop at the smallest of 300 seconds, 4,200 seconds divided by rider count and a course budget of finish distance divided by 9 m/s plus 30 seconds with a 90-second minimum. Timeouts count against podium share and are excluded from time and earnings averages. Long courses and large fields can exhaust the budget. Jump misses include unsafe landings and unfinished flights. Bypassed ramps are separate.
- Economy estimates assume replays after first completion. Each pickup pays one coin even on defeat. The optional ad column adds only the configured eligible amount once on confirmed success. Without an ad rule it equals ordinary earnings. Prices cover each purchasable board and first upgrade tier from zero balance, ignoring prerequisites and prior spending. No save or ad provider is used.

The results describe these eight deterministic scenarios. They cannot predict a human success rate or replace rendered playtesting.

## Verification

Run `npm.cmd run test:studio`, `npm.cmd test`, `node_modules\.bin\tsc.cmd --noEmit` and one `npm.cmd run build`. Check the production output for editor paths, labels and storage keys. Node form doubles and real simulation checks cannot establish rendered usability.

For Phase 7C acceptance, analyze the same unsaved draft twice, compare results and confirm no edits. Try an Expert layout with two gaps and airborne coins. Inspect landing margins and ride it manually. Generate three drafts, compare their reports and cancel a second batch midway. Check that the production wallet and progression remain unchanged.

## Owner acceptance checklist

- [ ] A · Create, save and playtest a 1,000 m Easy Mountain race in under one minute.
- [ ] B · Build and reorder the four-road example in under two minutes. Test locks, fit, different curves and both jump presets.
- [ ] C · Verify Road 2 counts, airborne and ground pickups, ramps, speed pads and placement after reorder. Shorten and repair a road.
- [ ] D · Try zero, three and ten rivals. Change difficulty, character and board. Confirm manual player steering and equipped upgrades.
- [ ] E · Generate one race, another layout and multiple races. Check shortfalls and independently open a result.
- [ ] F · Save, reload, export, reimport, compare and duplicate. Test unsaved warnings, blocked drafts, return to editor and production save isolation.
- [ ] G · Collect 100 coins before bonuses. Check both results and all four debug ad outcomes. Buy a board, manually equip another, upgrade, reload and race. Verify approved screens and normal campaign operation.

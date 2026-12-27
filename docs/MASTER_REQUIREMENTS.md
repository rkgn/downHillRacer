# Downhill Racer — Master Requirements
**Snapshot:** 27 December 2026 | **Product:** Downhill Legends

Explicitly approved requirements supersede older conflicting proposals. See the [project handover](PROJECT_HANDOVER.md) for implementation and verification status.

**Approved** records a product decision. **Implemented** records work present in the repository. **Reported implemented** attributes implementation to a prior report. **User-tested** records a manual outcome. **Proposed** requires approval. **Deferred** is outside current scope.

## 1. Product vision (approved)
- Original, premium-feeling, accessible arcade downhill skateboard racing game; Three.js + TypeScript + Vite. Do not restart or switch engines.
- First milestone: one exceptionally polished 60–90-second race enjoyable even after 20 playthroughs. Then expand to 10 polished levels, not hundreds at launch.
- Tricky Madness is a quality reference for fluid movement, animation, camera and polish, not a game to copy. Subway Surfers is an accessibility/collectible-feedback reference, not a design or asset to reproduce.
- Target mobile, desktop and web; portrait 9:16 gameplay is the current direction. Responsive input and HUD, stable performance on representative devices.
- Focus on responsive controls, convincing movement, speed sensation, reliable systems, competitive rivals, attractive environments and replayability. Quality over quantity.
- Preserve existing character models, skateboard assets, animations, tracks and working mechanics. Redesign of any approved screen requires explicit permission.

## 2. Race and controls (approved)
- Competitive position-based racing with existing hero and rivals. Countdown, aggressive automatic kick-push launch, automatic acceleration, tuck at speed, natural movement and finish/results.
- Manual directional steering only: rider retains actual travel heading when no steering is applied. **Never automatically align the rider with the road spline or follow road curves.** Player actively steers around left/right curves like an arcade car. Continuous free steering, no predetermined lanes.
- Desktop left/right keys (A/D where supported), mobile horizontal touch/drag or swipe. No mandatory acceleration, brake, tuck or jump control for normal racing. Booster activation is a separate optional action.
- Automatic kick-pushing at low speed when needed; front foot on deck, rear pushing foot contacts road. Smooth blend into riding; no blocked push loops.
- Jump automatically from designated ramps. Phase 4G adds contextual skateboard tricks without controls or rewards. Shortcuts remain planned.
- Real speedometer in km/h and race position. Speed derived from simulation, not fabricated. Maintain existing useful HUD.
- Turn-related speed loss is based on actual turning intensity, speed and board handling; gentle turns lose less, sharp/sustained turns lose more. Do not penalize merely because a curve lies ahead. Resume normal acceleration on straight travel.
- Preserve satisfying existing straight-line acceleration (user found approximately six seconds to top speed acceptable; not a mandatory universal timing).

## 3. Obstacle and roadside collision (approved, latest authoritative rule)
Every collision encounter: **impact → smooth physical lateral deflection + 50% reduction in current speed → continue racing.**
- Applies to direct and edge hits, all speeds, obstacle types and angles, including roadside barriers.
- Exactly halve speed at impact, once per encounter. A new encounter requires genuine separation/recontact, not another frame of the same overlap.
- Resolve contact and move the rider naturally toward a clear side, without penetration, blocked movement, forward teleportation or shortcut exploitation. Roadside impacts deflect toward clear road space.
- No fall, stumble, remount, recovery state or waiting due to obstacle collisions. Resume ordinary acceleration immediately.
- Preserve race progress, timer, coins and other race state.
- The old 90%-forward-motion-loss fall trigger, speed-dependent fall thresholds, and sustained barrier-specific speed cap are superseded for obstacle/roadside encounters.
- Keep tunable collision parameters centralized. Preserve unrelated rules and animation states.
- Rider-vs-rider combat, off-cliff hazards and future traffic-specific rules require separate decisions; do not silently reuse removed fall rules or invent special cases.

## 4. Equipment and difficulty (approved direction)
The six independent board attributes are maximum normal speed, acceleration, handling, stability, recovery and landing control. The catalog extends the existing starter, speed and handling profiles and their simulation behavior.
- Higher handling retains momentum through turns; acceleration affects time to top speed; recovery affects ordinary post-impact acceleration; landing control affects landing momentum where applicable.
- The latest universal 50% obstacle loss must not be modified by stability or recovery attributes.
- Board progression should avoid unbounded speed escalation. Vary level demands using curves, straights, obstacles, rivals, traffic, landing and other route characteristics.
- Stronger equipment makes difficult races manageable. Clean racing, boosters and skill should matter.
- Phase 6A implements a configurable catalog, starter ownership, coin-funded board purchases and six independently capped upgrades. Availability can require campaign milestones, prior ownership and prior upgrades. Buying a board equips it in the same transaction. Normal races use the equipped owned skateboard with its purchased upgrades. Manual garage choices persist until another purchase or explicit equip action. Persist the equipped board and each owned board's upgrade tiers alongside existing progress, coins and booster stock.
- Use comparable PR calculated from actual board attributes. Level configuration supports a soft recommendation and an explicit hard minimum. Existing production Level 9 retains open equipment eligibility. Prioritize longer board lifespans and an ordinary-play progression path. Initial prices, tuning, and qualification thresholds are proposed for playtesting. [Phase 6A design and manual verification](EQUIPMENT.md)
- Phase 6A.1 uses the approved portrait garage direction with a live skateboard on a workshop platform, six segmented upgrade rows, configured coin prices and a Race action. Player-facing qualification uses a readiness meter and guidance. The Performance Rating remains an internal balancing and eligibility metric. [Phase 6A.1 garage review](EQUIPMENT.md#phase-6a1-portrait-garage)
- Phase 6A.2 preserves the accepted design and uses the available portrait space to show the owned-board upgrade screen. The garage center may scroll for long locked-board requirements or short viewports. Stability resists contact-related sideways drift and speed loss. Recovery improves immediate drive during and after clearance. Every attribute was verified in isolation through the race simulation. [Measured performance and responsive checks](EQUIPMENT.md#phase-6a2-independent-upgrade-measurements)
- Phase 6A.3 uses bounded improvement and viable later-board specialties. The user manually accepted Phase 6A through Phase 6A.3. [Phase 6A.3 A/B comparisons](EQUIPMENT.md#phase-6a3-perceptible-equipment-comparison)

## 5. Boosters and collectibles
### Existing road boost pads (preserve)
Existing track-integrated boost pads activate when ridden over. Keep behavior, placement rules and visuals unchanged unless separately approved; distinct from purchased booster.

Phase 6A.3 proposes a ceiling that carries board speed and the stock boost allowance through pads and near misses, bounded by the authored 35 m/s maximum. The purchased booster uses the equipped normal cap.

### Purchased speed booster (approved, reported implemented)
- Consumable inventory; future shop supplies it. Right-side rounded lightning-art icon, quantity badge and active countdown ring; existing user-supplied artwork. Touch/click and keyboard B.
- Available if owned and current speed is below equipped board maximum, including 95% or 99%; no 90% restriction. Disabled at/above maximum, during invalid race states, or while the same boost is active.
- Rapidly reach board maximum and sustain up to that maximum for an initially configurable four seconds under normal conditions. Never raise maximum or negate steering/collision penalties. One charge per valid activation; invalid attempt consumes none. Normal simulation resumes after expiry.
- Unused production stock persists. Last activation remains visible through expiry even at zero inventory. Test stocks separate from production.
- Development test mode reportedly uses five charges per race/retry via documented debug URL. No final production grant or shop yet.

### Coins and magnets (approved, reported implemented)
- Collect coins on the road and through the existing ramp flight. Ground trails support straight, curved, staggered and parallel patterns. The production Alpine course and unified zones course place three airborne trails on each course's existing ramp. Correctly aligned approaches can reach the centre trail with free steering.
- A floating magnet can auto-activate on the road or midair. It attracts nearby uncollected coins in 3D along smooth, visibly curved paths. Direct and attracted pickups share one claim and reward path.
- Configurable duration, radius, attraction speed and placement, simultaneous activation with purchased booster; no new attraction after expiry.
- Coin spacing, trail layout, magnet placement and density are reusable level data. The production and unified debug fixtures have different placement and keep their rewards isolated. Placement counts and economy balance remain tunable.

## 6. Animation, camera and visuals (approved quality expectations)
- Natural stance and weight shifting, board/rider synchronization, no skating foot clipping, fluid blends and transitions matching real gameplay state. Existing models/rigs retained.
- Camera chase view should communicate speed, keep road/obstacles visible and respect actual heading; restrained effects, smooth motion. Do not disguise automatic steering through camera.
- Finish crossing should lock timing/place, decelerate naturally and provide appropriate celebration/results (existing implementation to be reviewed when polishing).
- Attractive original stylized environments; existing Alpine course is baseline. Do not replace assets or generate images without explicit user permission.
- The user tested and approved the Alpine hybrid approach. The road deck, markings, shoulders and terrain are generated from the course path and use CC0 asphalt textures and selected CC0 scenery and roadside assets. Preserve the approved Alpine visuals and the existing course and collision geometry as the baseline for Phase 4D. [Asset credits](../CREDITS.md)
- Preserve existing rig/model interoperability. For new compatible rider assets use actual hero rig contract; historical brief calls for exact 51-bone rig, same hierarchy/names, 21 facial shapes, in-place 30 fps clips and sideways skate stance. Verify against actual GLBs before editing or ordering assets.

## 7. Current Phase 4 baseline and deferred work
- Phase 3B rival kicking is deferred. The feasibility assessment is complete and contextual kicks were discussed. Trigger, direction, eligibility, AI attacks, reaction, speed penalty, cooldown and animation approach still require explicit approval.
- Phase 4D introduced typed road configuration. Phase 4E completed implementation of an isolated full-race debug route with Alpine, desert, green countryside and snow. Environment zones can be reordered independently of road sections. The approved Alpine course remains the production baseline. See the [handover](PROJECT_HANDOVER.md#phase-4e-implementation-and-verification) for regression and manual testing status.
- Phase 4E rider contact applies to player–AI and AI–AI pairs, including side contact while steering and overtaking. Riders physically separate, use the existing contact lean and continue racing with the existing stability-scaled speed loss once per encounter. Kicking, combat and rider-contact falls remain deferred.
- Future route features include scenic terrain, traffic (cars/trucks), alternate routes and shortcuts. Plan and test before finalizing level design.
- Cosmetics (shirts, helmets, outfits, riders) and further economy categories remain future work.
- Versioned levels, placement, difficulty, unlock rules, rewards and developer Level Studio. Ten polished levels first.
- Immersive wheels/wind/landing/impact audio, voice reactions, celebrations and particle effects. Confirm audio asset scope before implementation. New external assets must be free CC0. Original audio may be authored with approval.
- Phase 6B approves optional rewarded ads for eligible race coins and alternative chapter entry. Shields, additional boosters and a separate escape or chase mode remain proposals.

## 8. Nonfunctional and acceptance requirements
- Reusable typed configuration with sensible module ownership; avoid speculative frameworks, hardcoded balancing or empty modules.
- Preserve strict TypeScript, existing saves, build compatibility, working assets and mobile performance.
- Target responsive controls, frame-rate independent simulation and smooth visual feedback. Aim for 60 FPS where feasible; verify rather than guarantee.
- For collision verification: controlled direct and edge impacts at low, medium and high speeds, plus roadside contact. Check exact one-time half-speed loss, smooth deflection, no blockage and normal continuation. Do not rely on keyboard-only reproduction or automated tests alone.
- Focused visual verification for any 3D mechanics/animation changes; automated checks complement it. Report any unavailable/unverified checks honestly.
- Use the [unified full-race debug route](CONFIGURABLE_ROAD.md#environment-zones-and-unified-benchmark) for routine manual checks of rivals, obstacles, ramps, road pads, test booster stock, coins, magnets, start and finish. It runs at normal speed by default and supports a 40 km/h review cap. Keep debug rewards out of production saves and keep the HUD focused. The user performs visual checks. Follow [AGENTS.md](../AGENTS.md) for automated checks and browser restrictions.

## 9. Phase 4F–4I direction

### Road and environment direction

Continue the approved hybrid of procedural Three.js roads and free CC0 road and environment assets. Keep sections and environment zones independently configurable, reorderable and reusable by the future editor. Use rapid wide-to-narrow transitions while maintaining continuous geometry at connected seams. Exact widths, gradients and curvature remain level-design tuning.

Phase 4G requires environment-specific routes with configurable surfaces, widths, curvature, gradients, elevation, terrain and roadside details. Alpine and snow use winding mountain descents. Desert includes firm sand and compacted dirt through a canyon. Countryside combines rural asphalt, gravel and rolling farm terrain. Concrete is also reusable. All surfaces retain the same handling and speed rules. Rails and collision must follow one boundary through width changes, curves, banking and slopes.

Phase 4G.1 adds genuinely different route shapes and elevation profiles, including hairpins, S-curves, and smooth rolling grades. Choose boundaries by section and side. Metal, stone, rock, snowbanks, natural terrain and invisible boundaries share the same collision geometry. Use clear surface transitions where the edge has no structure. Rivals plan from road geometry and board handling. Their configurable reaction, accuracy, anticipation, risk, cornering, pace and recovery affect decisions. Contact and speed loss come from the shared race simulation.

Phase 4G.2 requires terrain and scenery to clear the full road and barrier corridor across adjacent and banked sections. Benchmark rivals share the player's applicable physics and collision response. Winning with starter equipment must be possible without purchased boosters. Tune each rival's decisions through content settings and verify human difficulty through playtesting.

Phase 4G.3 lets each course select its participants, equipped boards, board attribute overrides and independent rival intelligence profiles. Support a 35 m/s normal board cap and multipliers such as 1.35 acceleration and 1.24 recovery as tuning options. The benchmark uses equal starter equipment. Seeded variation can affect line choice, obstacle anticipation and corner entry pace. Speed loss follows physical contact under the shared collision rules. Rival pace is independent of player rank.

### Cinematic jumps and skateboard tricks

The Jump and Collectible Experience milestone polishes the existing automatic ramp with takeoff preparation, simulated board alignment, native Jump/Air/Land clips, impact-based landing compression and eased camera framing. The existing launch, air steering, landing and control rules still apply.

Phase 4F envisions physically disconnected roads at different elevations. A cinematic jump carries riders across open space from the takeoff edge to the landing road. Takeoff, flight and landing should reflect real skateboarding. Longer jumps may feature hand-to-board grabs, with simpler motion on short jumps. Board flips need independent board motion, credible foot release and replant, and a return to riding stance. Preserve the existing characters and evaluate authored clips, clip reuse or retargeting, and selective contact IK against the actual rigs.

**Approved and implemented for Phase 4G** are automatic Ollies, Indy and Melon grabs, Kickflips and Heelflips on the existing connected ramps. Keep short flights simple. Longer flights must allow release, contact and preparation for landing. Rotate the deck independently during flips. The selection thresholds and poses still need rendered review.

**Approved for Phase 4F** are ordered continuous or airborne connections, bounded directional air control, physical touchdown on the destination surface, and checkpoint recovery after a genuine miss. Timer, pickups, consumed inventory and validated stage progression survive recovery. The obstacle collision contract continues to apply. [Staged authoring and acceptance](STAGED_RACING.md)

**Approved for Phase 4F.1** are larger cinematic drops with approximately two to three seconds of genuine flight and per-connection trick eligibility. Major jumps use sustained Indy or Melon grabs, with a balancing free arm and release before landing. Suitable ordinary ramps retain kickflips and heelflips.

**Approved for Phase 4F.2** are configurable connected straight and tilted ramps, automatic full-body left and right rolls when geometry and airtime permit, and safe use of existing poses for shorter flights. Stunt poses leave steering, camera heading, rewards and accepted cinematic grabs intact. [Advanced ramps](STAGED_RACING.md#phase-4f2-advanced-ramps)

### Collectibles and feedback

The current layouts place 419 coins on production Alpine and 455 in the Phase 4G.1 benchmark, including 30 airborne coins on each. Typical collection and resulting coin payouts need manual tuning.

Plan original voice reactions, pop, wind and landing sounds, coin and magnet feedback, and original roadside posters, signs and billboards. Confirm asset scope before authoring or generation.

## 18. Updated race rating and rival requirements (approved)

- Each level configures its rival lineup. Support solo races and races with more than three rivals. Rankings, AI navigation, collision detection, jumps, HUD and results use the configured field.
- First place earns 3 stars, second earns 2, third earns 1, and fourth or lower earns 0 and counts as a loss. The same rule applies to every field size. Any podium finish completes the level.
- The gameplay HUD shows live position, participant count and the rating associated with that position. The result shows the final place and stars. Finish time remains available for statistics, personal records and balance tuning.
- Retries preserve the highest earned rating and track the fastest finish independently. Existing stars, records and other saved progress carry forward.
- Keep level and chapter unlock requirements in content configuration. Use regression coverage for field sizes, final positions, scoring and retries.

## Developer Level Studio (approved)

- Phase 7A and 7B provide [dedicated race authoring](LEVEL_STUDIO.md). The generic engine inspector failed owner acceptance. Give authors familiar terms, full widths, distances in metres, named catalogues and populated defaults. Manage all internal identifiers, seeds, grid starts, geometry sampling and safety tolerances automatically.
- Start with a playable 1,000 m Easy draft. Make roads and road-specific objects the main workflow. Preserve object ownership on reorder, flag shortened roads, fit around locks and jumps, and confirm replacement of manual work. Difficulty presets affect geometry, objects and rival performance.
- Offer editable single and multiple generation with clear shortfalls, a selectable route summary and isolated actual-game playtests. Preserve unknown draft fields and production content. No automatic publication or production payouts.
- The owner accepted Phase 7A and 7B. Phase 7C adds read-only single and batch diagnostics, road and pickup analysis, protected obstacle spacing and speed-aware magnet generation. Use bounded deterministic actual-engine simulations and landing trials. Steering policies belong exclusively to Studio. Show measured runs, estimates, assumptions and actionable warnings. Preserve production saves, gameplay, rewards, prices and original drafts. Human verification and final economy balancing remain separate.

### Phase 8A approved publishing requirements

- Separate drafts, reviewed packages and published campaign data. Require manual gameplay approval for each selected version. Validate the entire package, surface advisory warnings and block invalid changes. Preview locally before explicit apply. Require additional confirmation and current revisions for replacements.
- Preserve permanent save keys, path numbers, existing production geometry, progression, records, inventory, rewards and screens. Register serializable content without per-level engine edits. Build only the selected race. Keep the editor and file writer outside the game.
- Follow the [approved development sequence](DEVELOPMENT_ROADMAP.md#approved-sequence). Phase 8B authoring and Phase 6C balancing remain postponed.

### Phase 8A.1 approved release corrections

- Apply the global **2× Coins** offer to all new race payouts, including generated content and Alpine. Keep it visible on both results screens. Disable it for zero earnings, unavailability, pending claims and completed claims. Only a confirmed eligible ad can add the settled payout once in production. Use clearly labelled, isolated test rewards in developer playtests and the explicit tester build.
- A fresh default campaign of Levels 1–10 opens Level 1 alone. Each following race, including Alpine 9, requires two stars on its predecessor by default. Preserve configured alternatives, earned unlocks, completed races, best stars, replay and automatic selection on the existing path.
- Distinguish saving, isolated playtesting, exporting a reviewed package and applying it locally. Support one reviewed batch around existing published levels. Keep publication and replacement approval explicit.

## 19. Phase 6B campaign progression and rewards (approved)

- Use configurable level IDs, display order, course and stage data, rival grids, entry requirements and payouts. Chapters may require stars and prerequisite chapters. The development configuration starts with two chapters of three races and uses two stars on the preceding level within a chapter and seven stars across the previous chapter for the next chapter.
- Players can preview unlocked and locked races, see best stars and chapter progress, and read entry requirements in player-facing language. A soft board requirement recommends upgrades. A hard requirement blocks entry at Play, Race, Retry and Next Level until the equipped board qualifies.
- Every collected coin pays one wallet coin on every finished race, including defeat. Configure podium, first-completion and replay bonuses separately. Preserve historical rewards and wallets. Optional videos double only eligible components once. Persist each claim alongside the wallet and keep the highest stars and fastest time as separate records.
- A confirmed, optional video may add eligible race coins or unlock its configured chapter. A video chapter unlock preserves earned stars and board ownership and still checks all race requirements. Ordinary play provides an alternative with no daily restrictions. Phase 6B includes the provider interface and isolated debug outcomes. Production video delivery and advertising placements are future work.
- Preserve the existing production save and isolate development slots. The six-level debug campaign uses existing assets and routes. Production continues with Alpine Level 9. Economy balancing is reserved for Phase 6C, traffic is postponed, and Level Studio remains developer-only. [Phase 6B configuration and acceptance](CAMPAIGN.md)

## 20. Phase 6B.1 animated race results (approved)

- Present the actual outcome in portrait with the equipped rider and board in the race environment. Use the existing clips and rigs, with sequential earned stars, confetti and animated payouts for podium finishes. Defeat shows the actual place, zero stars, earned coins and Retry, with a disappointed rider where supported.
- Keep finish time and the personal best separate from positional stars. Use the settled payout. Always show **2× Coins** on victory and defeat. Disable when unavailable, ineligible, pending or claimed. Credit one additional eligible amount only after confirmed completion. Cancellation and failure leave the base payout intact. Retry, Home, Upgrade and Next Level follow the existing availability and equipment gates. [Phase 6B.1 presentation and previews](CAMPAIGN.md#phase-6b1-animated-results)

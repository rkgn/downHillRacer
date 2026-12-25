# Downhill Racer — Master Requirements
**Snapshot:** 25 December 2026 | **Product:** Downhill Legends

Explicitly approved requirements supersede older conflicting proposals. See the [project handover](PROJECT_HANDOVER.md) for implementation and verification status.

**Approved** records a product decision. **Implemented** records work present in the repository. **Reported implemented** attributes implementation to a prior report. **User-tested** records a manual outcome. **Proposed** requires approval. **Deferred** is outside current scope.

## 1. Product vision (approved)
- Original, premium-feeling, accessible arcade downhill skateboard racing game; Three.js + TypeScript + Vite. Do not restart or switch engines.
- First milestone: one exceptionally polished 60–90-second race enjoyable even after 20 playthroughs. Then expand to 10 polished levels, not hundreds at launch.
- Tricky Madness is a quality reference for fluid movement, animation, camera and polish, not a game to copy. Subway Surfers is an accessibility/collectible-feedback reference, not a design or asset to reproduce.
- Target mobile, desktop and web; portrait 9:16 gameplay is the current direction. Responsive input and HUD, stable performance on representative devices.
- Focus on responsive controls, convincing movement, speed sensation, reliable systems, competitive rivals, attractive environments and replayability. Quality over quantity.
- Preserve existing character models, skateboard assets, animations, tracks and working mechanics.

## 2. Race and controls (approved)
- Competitive position-based racing with existing hero and rivals. Countdown, aggressive automatic kick-push launch, automatic acceleration, tuck at speed, natural movement and finish/results.
- Manual directional steering only: rider retains actual travel heading when no steering is applied. **Never automatically align the rider with the road spline or follow road curves.** Player actively steers around left/right curves like an arcade car. Continuous free steering, no predetermined lanes.
- Desktop left/right keys (A/D where supported), mobile horizontal touch/drag or swipe. No mandatory acceleration, brake, tuck or jump control for normal racing. Booster activation is a separate optional action.
- Automatic kick-pushing at low speed when needed; front foot on deck, rear pushing foot contacts road. Smooth blend into riding; no blocked push loops.
- Jump from designated ramps automatically; additional stunts and shortcuts are planned, not required in the current implementation.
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
Independent board attributes: maximum normal speed, acceleration, handling, stability, recovery and landing control. Use existing typed definitions and actual simulation behavior. Existing starter, speed and handling test profiles are reported implemented; verify current values in repo. Exact tuning, upgrade tiers and prices remain open.
- Higher handling retains momentum through turns; acceleration affects time to top speed; recovery affects ordinary post-impact acceleration; landing control affects landing momentum where applicable.
- The latest universal 50% obstacle loss must not be modified by stability or recovery attributes.
- Board progression should avoid unbounded speed escalation. Vary level demands using curves, straights, obstacles, rivals, traffic, landing and other route characteristics.
- Stronger equipment makes difficult races manageable; clean racing, boosters and skill should matter. Mandatory upgrade gates and exact qualification/economy balance remain proposed.

## 5. Boosters and collectibles
### Existing road boost pads (preserve)
Existing track-integrated boost pads activate when ridden over. Keep behavior, placement rules and visuals unchanged unless separately approved; distinct from purchased booster.

### Purchased speed booster (approved, reported implemented)
- Consumable inventory; future shop supplies it. Right-side rounded lightning-art icon, quantity badge and active countdown ring; existing user-supplied artwork. Touch/click and keyboard B.
- Available if owned and current speed is below equipped board maximum, including 95% or 99%; no 90% restriction. Disabled at/above maximum, during invalid race states, or while the same boost is active.
- Rapidly reach board maximum and sustain up to that maximum for an initially configurable four seconds under normal conditions. Never raise maximum or negate steering/collision penalties. One charge per valid activation; invalid attempt consumes none. Normal simulation resumes after expiry.
- Unused production stock persists. Last activation remains visible through expiry even at zero inventory. Test stocks separate from production.
- Development test mode reportedly uses five charges per race/retry via documented debug URL. No final production grant or shop yet.

### Coins and magnets (approved, reported implemented)
- Collect coins on the road. Floating recognizable magnet auto-activates on pickup; attracts nearby uncollected coins with visually smooth motion, curved trajectories, subtle feedback and exactly-once reward.
- Configurable duration, radius, attraction speed and placement, simultaneous activation with purchased booster; no new attraction after expiry.
- Dense coin trails and frequent magnets in test mode; enough coin opportunities during duration. Configuration-driven, separate from production. Current settings in handover are reported, not fixed balancing requirements.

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
- Equipment inventory, board upgrades, cosmetics (shirts, helmets, outfits, riders), shop and economy using coins; exact costs/stats undecided.
- Versioned levels, placement, difficulty, unlock rules, rewards and eventual visual editor. Ten polished levels first.
- Immersive wheels/wind/landing/impact audio, voice reactions, celebrations and particle effects. Confirm audio asset scope before implementation. New external assets must be free CC0. Original audio may be authored with approval.
- Optional rewarded-ad 2×/4× rewards, shields/additional boosters, and separate escape/chase/police mode are proposals; do not implement without approval. Monetization should not force ads to progress.

## 8. Nonfunctional and acceptance requirements
- Reusable typed configuration with sensible module ownership; avoid speculative frameworks, hardcoded balancing or empty modules.
- Preserve strict TypeScript, existing saves, build compatibility, working assets and mobile performance.
- Target responsive controls, frame-rate independent simulation and smooth visual feedback. Aim for 60 FPS where feasible; verify rather than guarantee.
- For collision verification: controlled direct and edge impacts at low, medium and high speeds, plus roadside contact. Check exact one-time half-speed loss, smooth deflection, no blockage and normal continuation. Do not rely on keyboard-only reproduction or automated tests alone.
- Focused visual verification for any 3D mechanics/animation changes; automated checks complement it. Report any unavailable/unverified checks honestly.
- Use the [unified full-race debug route](CONFIGURABLE_ROAD.md#phase-4e-environment-zones) for routine manual checks of rivals, obstacles, ramps, road pads, test booster stock, coins, magnets, start and finish. It runs at normal speed by default and supports a 40 km/h review cap. Keep debug rewards out of production saves and keep the HUD focused. The user performs visual checks. Follow [AGENTS.md](../AGENTS.md) for automated checks and browser restrictions.

## 9. Planned Phase 4F–4I

### Road and environment direction

Continue the approved hybrid of procedural Three.js roads and free CC0 road and environment assets. Keep sections and environment zones independently configurable, reorderable and reusable by the future editor. Use rapid wide-to-narrow transitions while maintaining continuous geometry at connected seams. Exact widths, gradients and curvature remain level-design tuning.

### Cinematic jumps and skateboard tricks

Plan cinematic jumps across gaps between distinct road sections and environments. Takeoff, flight and landing should reflect real skateboarding. Longer jumps may feature hand-to-board grabs, with simpler motion on short jumps. Board flips need independent board motion, credible foot release and replant, and a return to riding stance. Preserve the existing characters and evaluate authored clips, clip reuse or retargeting, and selective contact IK against the actual rigs.

**Pending decisions** include missed-jump and off-road outcomes for the new route, air-steering authority, safe trajectories and landing margins, trick triggers and selection, rewards, and additional animation or audio assets. Automatic contextual tricks remain proposed. Changes to current controls, physics, failure rules or rewards require approval. The obstacle collision contract continues to apply.

### Collectibles and feedback

The approved direction is denser ground coins and three parallel airborne coin trails on major jumps, with at least one reachable on a properly approached jump. Preserve free steering and the existing coin asset. Make density, placement, patterns and attraction configurable. Extend magnets to airborne pickups while retaining exactly-once collection. Proposed starting values for a 60–90-second race are 300–500 placed coins, 100–200 typically collected and 10–20 per major airborne trail. Tune these through play.

Plan original voice reactions, pop, wind and landing sounds, coin and magnet feedback, and original roadside posters, signs and billboards. Confirm asset scope before authoring or generation.

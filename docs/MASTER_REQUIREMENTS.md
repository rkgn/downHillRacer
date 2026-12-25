# Downhill Legends master requirements

Downhill Legends is an accessible arcade downhill skateboard racing game. Players steer left and right to choose racing lines, avoid hazards, collect pickups and overtake rivals. The game manages speed and rider actions so these decisions can be made with steering alone.

## Feature status

Each status applies to the scope described in its section. An approved expansion can build on an implemented mechanic.

### Implemented

- Portrait browser play with continuous manual heading control on keyboard and touch. The rider holds their heading when input is released. The simulation manages acceleration, kick-pushes, tucking, speed loss during actual turns, ramp jumps and crash recovery.
- One playable Alpine race at level 9, with three AI rivals, live ranking and simulated overtakes, drafting, near misses, a ramp, coin pickups and speed boost pads.
- Phase 3A adds a manually activated speed booster with persistent inventory, and course magnets that pull coins toward the rider. A debug allocation supplies test inventory before the shop is delivered.
- Solid obstacle, fence, off-road and rider contact handling, with distinct scrapes and direct impacts, speed restriction during sustained barrier contact, and safe remounts.
- Countdown, finish presentation, placement reactions, first-place qualification, time-based stars, coin rewards, saved progress and the home-map return flow.
- Three configurable board performance profiles with six simulation attributes and independent rider assignments. All profiles share the shipped longboard model. The course and home map are authored, and browser audio supplies wind and race cues.

See [racing mechanics](RACING-MECHANICS.md) for current controls and behavior.

### Approved

| Area | Requirement |
| --- | --- |
| Controls | Carry the shared steering and automatic race mechanics across supported platforms. |
| Level difficulty | Configure difficulty through equipment, road characteristics, obstacle placement and opponent tuning. Evaluate these factors together for each playable level. |
| Collision and recovery | Resolve solid obstacles without allowing riders to pass through them. Show a visible reaction appropriate to the impact. Support configurable crash and recovery behavior, including a safe return to the race. |
| Pickups and power-ups | Support coins, speed boosters, magnets and shields. Keep pickup effects extensible as new power-ups are delivered. |
| Rivals | Support AI rivals, overtaking and contextual rival attacks. Make attack cues and effects readable during steering-only play. |
| Roads and course features | Support varied roads and environments, dynamic traffic, ramps, shortcuts and alternate routes. Keep progress and race placement meaningful across route choices. |
| Presentation | Support cinematic transitions, stunts, celebrations and animation events. Use race state and events to keep presentation aligned with gameplay. |
| Equipment and economy | Support equipment upgrades, characters, helmets, outfits, inventory and a shop. Save ownership and equipped choices when those features ship. |
| Campaign | Make playable level order, unlock conditions and progression configurable. Keep playable availability distinct from home-map presentation. |

### Proposed

- Optional rewarded ads that multiply eligible rewards by **2×** or **4×**. Reward eligibility, multiplier availability and placement remain open. The base reward flow remains available without an ad.
- Additional game modes. Escape/chase is a candidate whose rules, controls and progression remain open.

### Deferred

- Visual level editor, after the campaign and authored course formats support the required content.
- Expanded audio integration, retention and platform integrations, after the core race and progression work. Existing browser audio remains part of the current game.
- Delivery of additional modes and any approved rewarded-ad integration belongs to future work. The proposed features require a scope decision before implementation.

See the [development roadmap](DEVELOPMENT_ROADMAP.md) for delivery order and [architecture](ARCHITECTURE.md) for module ownership.

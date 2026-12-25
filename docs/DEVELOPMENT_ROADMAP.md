# Downhill Legends development roadmap

Deliver these phases in order. Each phase extends the playable build and uses the existing module owners while they fit. Feature status follows the [master requirements](MASTER_REQUIREMENTS.md).

| Phase | Scope | Completion check |
| --- | --- | --- |
| 1. Racing foundation and collision corrections | Make steering the primary control and complete automatic acceleration, kick-pushing, tucking, turn-related braking, jumping and recovery. Correct solid obstacle resolution and connect visible impacts to configurable reactions and recovery. | Complete the Alpine race with steering alone on touch and keyboard. Confirm solid contacts stop or redirect riders, barrier contact keeps speed restricted after the initial hit, and recovery returns the rider safely to the race. |
| 2. Equipment attributes and handling physics | Add board top speed, acceleration, handling, stability, recovery and landing control to existing equipment definitions and race tuning. | Demonstrate each attribute's effect under comparable race conditions and keep shared mechanics consistent across supported input devices. |
| 3. Pickups and competitive interactions | Extend coins and speed boosters with magnets and shields. Refine AI overtaking and add contextual rival attacks. | Verify pickup effects, expiry where applicable, race reset behavior, and readable rival interactions during normal racing. |
| 4. Roads and environments | Expand authored road characteristics and environment options. Combine equipment, road, obstacle and opponent settings into configurable level difficulty. | Verify that authored settings change the intended race conditions and that road geometry and visual boundaries agree. |
| 5. Traffic and cinematic course features | Add dynamic traffic, expand ramps, and deliver shortcuts and alternate routes. Add cinematic transitions, stunts, celebrations and animation events as needed by these experiences. | Verify traffic and ramp interactions, route progress and finish ordering, and transitions through race, retry and results. |
| 6. Equipment, inventory and economy | Deliver upgrades, characters, helmets, outfits, inventory and shop flows using saved ownership, loadouts and coin balances. | Verify purchase, equip and upgrade flows and compatibility with existing saves. |
| 7. Campaign and level editor | Deliver configurable course selection, level order and unlock progression. Revisit the deferred visual editor once the authored formats have stabilized. | Verify progression from fresh and existing saves. When editor work begins, check that authored output loads through the same course and campaign paths used by the game. |
| 8. Retention, audio and platform integrations | Scope retention features, expanded audio and platform integrations. Evaluate the proposed optional 2× and 4× rewarded-ad multipliers during this phase. | For selected integrations, verify shared race behavior and a complete base reward flow when ads are unavailable or skipped. |

Phases 1, 2 and 3A are implemented in the browser race. Phase 3A delivers consumable speed boosters and coin magnets. Shields, rival interaction changes and the shop remain scheduled work. Deterministic checks cover driving, board profiles, and power-up behavior. Hands-on keyboard and touch verification is pending. See [racing mechanics](RACING-MECHANICS.md) for profile selection and power-up testing.

Additional modes, including the proposed escape/chase mode, sit outside this sequence pending a scope and scheduling decision.

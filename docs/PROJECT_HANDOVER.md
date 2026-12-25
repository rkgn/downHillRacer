# Downhill Racer — Project Handover
As of 25 December 2026. Start here when opening a new chat.

## Project identity
- Game title used in discussion: Downhill Legends; project/repository: DownHillRacer.
- User's local Windows repository: `D:\GitHub\DownHillRacer`; previously referenced remote `rkgn/downHillRacer` (verify via Git if needed).
- Stack: Three.js, TypeScript, Vite; user collaborates through VS Code Codex.
- Active development branch last reported: `feature/racing-mechanics`. `main` is protected by user instruction. `develop` is integration branch.
- Last reported toolchain: Node v26.13.1, npm 11.20.0, TypeScript 5.9.3, Vite 7.3.8; package lock repaired earlier. These are historical, not new pin requirements.

## Read in this order
1. This handover.
2. MASTER_REQUIREMENTS.md (latest approved product behavior).
3. RACING-MECHANICS.md (precise acceptance scenarios).
4. DEVELOPMENT_ROADMAP.md.
5. ARCHITECTURE.md (reported module structure, not live audit).
6. AGENTS.md (workflow guidance, merge with actual repository instructions).

## Progress
- Initial code organization moved game files into app/race/rendering/audio/persistence/shared. Home JavaScript migrated to TypeScript; debug/camera separated; typed config, content and CSS tokens introduced. Codex reported strict TS and build passing, 24,000-frame parity for architecture pass; user manually accepted original behavior.
- First racing iteration introduced acceleration, steering-related speed loss, board performance profiles, AI, speed HUD, push/tuck, collision changes. A mistaken automatic road-following requirement was corrected. User checked all nine acceptance criteria for manual steering and speed penalties.
- Phase 3A introduced inventory-based speed booster (distinct from track boost pads), coin magnets, coin attraction, HUD and test configuration. User discovered that the missing booster issue was caused by checking the wrong URL; do not reopen speculative missing-HUD changes.
- Codex reported booster test URL `http://127.0.0.1:4173/?debug&boosters`, run `npm.cmd run dev` in PowerShell, PLAY, five test charges, B/touch activation and retries restore charges. Actual port may vary; use dev server output. Reported test config: `src/content/powerUpTest.ts`, 11 magnets, 80 background coins, trails starting 2 m after magnets with 6 m spacing for up to 180 m. These are historical test values, not approved production values.
- A rider immobilization bug caused a blocked push animation, zero speed and later fall. Earlier fix fell immediately when >=90% forward motion was blocked. Codex reported Chrome Alpine checks with cone/hay/fence, 23 tests, strict TS/build passed. That rule was rejected because even low-speed direct hits could trigger a fall.
- Latest approved rule: any obstacle/roadside encounter smoothly physically deflects rider laterally, halves current speed once, immediately continues; no falling/remount/recovery delay. User subsequently said the implemented gameplay looks good; treat as manual acceptance, but latest corrective diff/test transcript not supplied and independently unverified.
- User requested Git push and was given commands; **actual final push/commit remains unconfirmed**. Check before starting a new implementation. Do not revisit completed fixes merely because formal records are incomplete.

## Immediate next step
Phase 3B — rival interactions/kicking. Discuss and finalize rules first. Do not yet implement:
- Player trigger (automatic/contextual vs other).
- Whether AI may attack the player and under what conditions.
- Distance/side relation, cooldown and safe interactions.
- What effect a kick applies and what animations are appropriate.
- Existing GLB clips/rig capabilities and whether new animation assets are required.

The approved obstacle collision rule applies to obstacle/roadside encounters; do not silently extend it to opponent kicks. A previous suggested one-way player kick was not fully finalized.

## New chat starter
Paste the following in a new conversation within the same DownHill Racer project and provide these handover files:

> Continue Downhill Racer from the attached project handover, master requirements, racing mechanics, roadmap, architecture and development instructions. Do not restart or rewrite the game. The latest requirements override older conflicting decisions. Confirm Git status only if needed; current next milestone is Phase 3B rival interaction design and existing animation capability check. Discuss rules before implementing. Provide self-contained Codex prompts with model and lowest suitable effort; preserve working mechanics and do not generate images without consent.

## Updating this handover
After a meaningful milestone record date, actual branch/commit if known, implemented vs approved vs proposed, manual visual outcomes, unresolved defects, updated decisions and exactly one next action. Remove obsolete rules or annotate superseded decisions. Do not claim repository files updated unless actually edited.

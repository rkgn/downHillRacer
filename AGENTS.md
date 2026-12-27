# Downhill Racer — AI Development Guidance
User-approved workflow preferences as of 27 December 2026.

## Project
Original arcade skateboard racing game, Three.js + TypeScript + Vite. First target one excellent 60–90-second race, then 10 polished levels. Read docs/MASTER_REQUIREMENTS.md, docs/RACING-MECHANICS.md and relevant roadmap sections. Read docs/PROJECT_HANDOVER.md for current status and the next milestone. Latest user-approved requirements override old conflicting proposals.

## Scope and implementation
- Work on the user-approved feature branch. Never modify main directly; do not commit, push, merge or switch branches without user instruction.
- Inspect relevant source before editing; don't conduct exhaustive audits for routine tasks. Identify and fix root causes.
- Preserve working gameplay, assets, animations, saves and visual appearance unless change is specifically approved.
- Manual steering only; no automatic road following. Automatic acceleration/push/tuck. Current obstacle rule: single exact 50% speed loss plus smooth physical lateral clearance, immediate continuation, no fall/recovery/remount. Do not bring back superseded rules.
- Use typed configuration and existing module owners. Avoid unnecessary abstractions, dependencies, refactors, unbounded tuning and speculative empty modules.
- Keep UI responsive and use existing design tokens. Preserve rig/clip contracts. Obtain explicit approval before generating images or replacing assets. Use only free CC0 external assets for new work and retain attribution and license records.
- Explicitly distinguish approved, proposed, implemented and verified; no new gameplay requirements without approval.
- Use the unified full-race debug entry point for routine manual review, with an optional speed override. Keep debug rewards out of production saves and keep the HUD focused.

## Codex usage and workflow
- Every prompt is self-contained; include recommended model and minimum suitable reasoning effort. Preferred GPT-6.2 Sol Low for configuration, docs, simple UI or scoped edits; Medium for nontrivial physics/animation/collision reasoning; High only if justified. Usage cannot be guaranteed.
- Group meaningful coherent changes, avoid both needless tiny cycles and giant coupled rewrites.
- The user handles routine Git, server startup and visual gameplay testing. For implementation changes, Codex runs focused automated regression checks, a TypeScript check and one production build. Avoid repeated builds and unrelated checks.
- Significant 3D changes require manual rendered verification by the user. Launching Chrome, headless Chrome, browser automation or screenshot capture requires explicit authorization. Clean up temporary processes and record visual checks as pending until the user performs them.
- For documentation-only changes, skip tests and builds. Report changed files, relevant verification steps and limitations.
- Typical local commands (PowerShell): `npm.cmd run dev`, `npm run build`. Follow repo scripts for actual test commands.

## Developer Level Studio
- For Phase 7 work, read [LEVEL_STUDIO.md](docs/LEVEL_STUDIO.md). Use `npm.cmd run studio` on loopback port 4174 and `npm.cmd run test:studio` for focused checks. Keep the editor out of the production bundle and test the actual debug game without production progression.
- Level Studio is a dedicated authoring tool. Use friendly, populated controls for roads, road-local placements, rivals, unlocks, bonuses and generation. Manage IDs, start positions, seeds and engine parameters automatically. Keep raw schema editors out of both normal and advanced workflows.
- Preserve unknown draft fields, locked lengths, reproducibility and existing course formats. Never promote generated content into production automatically. Phase 7C diagnostics and 8A publishing await interactive review.
- Read [Publishing](docs/PUBLISHING.md) for campaign work. Require human playtest approval, validate the whole package, preview locally and apply only with explicit authorization. Replacements also require `--replace`. Use temporary fixtures and `npm.cmd run test:publication`. Keep published numbers and save keys stable.
- Follow the [approved sequence](docs/DEVELOPMENT_ROADMAP.md#approved-sequence) from 8A to 10A, 10B, 8B, 6C, 5, 9 and 10C. Phase 8B awaits the owner. Phase 5 awaits suitable assets.

## Approved global rules
- Pay one wallet coin per collected coin on victory and defeat. Keep bonuses separate and leave historical rewards and balances intact.
- Always show **2× Coins** on both results screens. Disable it unless eligible and available. Only confirmed success grants the additional eligible earnings once.
- Purchasing equips the new board. Use the equipped owned skateboard with its purchased upgrades in normal races. Respect explicit garage selection regardless of relative performance.
- No redesign of approved screens without express owner approval.

## Quality gate
Think as senior gameplay engineer, designer, animator, architect and QA. Flag mistakes, tradeoffs and regressions rather than simply agreeing. Animation is a gameplay system. Focus on one polished race before multiplying content. Do not treat successful compilation as completion.

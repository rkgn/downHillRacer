# Downhill Racer — AI Development Guidance (handover draft)
This file captures user-approved workflow preferences as of 25 December 2026. Merge with the existing repository AGENTS.md and preserve repository-specific instructions. Do not blindly overwrite working configuration or other authoritative file contents.

## Project
Original arcade skateboard racing game, Three.js + TypeScript + Vite. First target one excellent 60–90-second race, then 10 polished levels. Read docs/MASTER_REQUIREMENTS.md, docs/RACING-MECHANICS.md and relevant roadmap sections. Read docs/PROJECT_HANDOVER.md for current status and the next milestone. Latest user-approved requirements override old conflicting proposals.

## Scope and implementation
- Work on the user-approved feature branch. Never modify main directly; do not commit, push, merge or switch branches without user instruction.
- Inspect relevant source before editing; don't conduct exhaustive audits for routine tasks. Identify and fix root causes.
- Preserve working gameplay, assets, animations, saves and visual appearance unless change is specifically approved.
- Manual steering only; no automatic road following. Automatic acceleration/push/tuck. Current obstacle rule: single exact 50% speed loss plus smooth physical lateral clearance, immediate continuation, no fall/recovery/remount. Do not bring back superseded rules.
- Use typed configuration and existing module owners. Avoid unnecessary abstractions, dependencies, refactors, unbounded tuning and speculative empty modules.
- Keep UI responsive, use existing design tokens. Preserve rig/clip contracts. No new images without explicit user consent; no asset replacement without approval. Use licensed assets; CC0 preferred.
- Explicitly distinguish approved, proposed, implemented and verified; no new gameplay requirements without approval.

## Codex usage and workflow
- Every prompt is self-contained; include recommended model and minimum suitable reasoning effort. Preferred GPT-6.2 Sol Low for configuration, docs, simple UI or scoped edits; Medium for nontrivial physics/animation/collision reasoning; High only if justified. Usage cannot be guaranteed.
- Group meaningful coherent changes, avoid both needless tiny cycles and giant coupled rewrites.
- User handles routine Git, builds, server startup and gameplay testing when practical. Do not rerun builds repeatedly or test unrelated features.
- For changes requiring verification: one appropriate build and focused regression checks when warranted; actual rendered visual verification for significant 3D changes. If unavailable, identify unverified checks. Never claim visual success from source or automated tests.
- For docs-only changes, no build required. Report concise summary, changed files, exact test steps and limitations.
- Typical local commands (PowerShell): `npm.cmd run dev`, `npm run build`. Follow repo scripts for actual test commands.

## Quality gate
Think as senior gameplay engineer, designer, animator, architect and QA. Flag mistakes, tradeoffs and regressions rather than simply agreeing. Animation is a gameplay system. Focus on one polished race before multiplying content. Do not treat successful compilation as completion.

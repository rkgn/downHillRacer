# DownHillRacer

Downhill Legends is an accessible arcade downhill skateboard racing game. Players steer the rider's heading left and right. The simulation manages acceleration, kick-pushing, tucking, turn-related speed loss, ramp jumps and recovery. Racing mechanics are shared across platforms, with device-specific input and presentation. The current portrait browser implementation uses strict TypeScript, Vite, Three.js, browser DOM and Canvas APIs, Web Audio, and localStorage.

## Product and delivery

- Read [master requirements](docs/MASTER_REQUIREMENTS.md) for feature status and [development roadmap](docs/DEVELOPMENT_ROADMAP.md) for implementation order. Consult [architecture](docs/ARCHITECTURE.md) for ownership and [racing mechanics](docs/RACING-MECHANICS.md) for the existing race behavior.
- Keep implemented behavior, approved direction, proposals and deferred work distinct. Product direction does not authorize gameplay edits in documentation or structural tasks.
- Extend existing owners when delivering a feature. Introduce modules only when a concrete implementation needs them. Avoid placeholder systems for future features.

## Module ownership

- `src/main.ts` loads styles in cascade order and starts home and game.
- `src/app/` owns lifecycle, race orchestration and the optional `?debug` hooks.
- `src/home/` owns the map, home interactions and projection of the save into home state.
- `src/race/` owns course construction, simulation, input, scoring and the race HUD.
- `src/rendering/` owns camera tracking, scene construction, rider rigs, effects and GLTF loading.
- `src/audio/` owns browser audio. `src/persistence/` owns the serialized save and localStorage.
- `src/config/` owns shared tuning. `src/content/` owns authored course, map, equipment and roster data. `src/shared/` contains small shared utilities and CSS tokens.

## Coding and configuration

- Use strict TypeScript and explicit types at module and browser boundaries. Avoid `any`, circular imports, and speculative abstractions.
- Put shared race, physics, input and render settings in `src/config/`. Keep numerical tolerances, unit conversions and implementation-specific geometry local. Preserve units, arithmetic order, event order and seeded random draw order when moving a value.
- Put authored content and stable IDs in `src/content/`. Race slots reference character and board IDs. Level map entries describe the home display independently of playable course availability.
- Put reused presentation values in `src/shared/tokens.css`. Keep component artwork and one-off layout values in component styles. Keep the portrait media query synchronized with the stage aspect token because CSS variables cannot be used in media query conditions.
- Preserve the save key and serialized shape, the current level 9 flow, controls, visuals, audio, animations, and `window.__DL` during structural work. Obtain approval for behavior changes.

## Assets

- Keep shipped models under `public/models/` and home artwork and fonts under `public/home/assets/`. Preserve case, filenames and relative public URLs for Vite's relative base.
- Verify rider clips, skeleton and mesh names, board transforms and shared resources when adding models. Document provenance and licenses in `CREDITS.md`.

## Verification

- For documentation-only work, review the complete diff and check changed links and claims against the repository. Skip dependency installation, builds and browser tests.
- Install from the lockfile with `npm ci`.
- Run `npm exec -- tsc --noEmit` for the strict type check and `npm run build` for the production build.
- Use `npm run dev` for local gameplay and `npm run preview` to inspect the production output. Smoke-test home, PLAY, mobile and keyboard controls, pause, retry, results, NEXT, both quality settings, and debug hooks. Check asset requests and test with a fresh and existing save.
- Review the complete Git diff before handing off changes.

## Git

- Check the active branch and working tree before edits. Use the authorized feature branch. The architecture migration belongs on `feature/codeOrganize`.
- Never modify `main` or `develop` directly.
- Never commit, push or merge without explicit user approval.

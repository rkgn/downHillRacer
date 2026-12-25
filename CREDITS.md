# Credits

Rider models, the longboard, and the home-screen artwork were supplied for Downhill Legends. They are not third-party downloads.

## Game assets

| Asset | Source | License | Use |
| --- | --- | --- | --- |
| `hero.glb`, `rival_girl.glb`, `rival_frost.glb`, `rival_zip.glb` | Provided with the project | Project asset, used as supplied | Player and the three race rivals |
| `board.glb` | Provided with the project | Project asset, used as supplied | Longboard for every rider |
| Home screen (`index.html`, `styles.css`, `app.js`, map art, fonts) | Provided with the project | Project asset, used as supplied | Level map and home screen |
| `speed-booster.webp` | User-supplied lightning artwork | Used as supplied for this project | Race HUD speed booster |

`rival_brick_raw.glb` was supplied as an extra rival and is not included in the game bundle.

The Alpine road deck, paint, shoulders, terrain, sky, clouds, wooden fences, ramp, obstacles, boost pads, start line, and finish arch use original Three.js rendering.

The Phase 4E demo shares the Alpine runtime assets listed below. The broadleaf trees and cacti are procedural Three.js meshes.

## Alpine environment assets

The following source assets are [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). The game ships the selected runtime derivatives in `src/assets/alpine/`. Original downloads belong in the local, Git-ignored `asset-source/` directory.

| Runtime asset | Source and license record | Use and adaptation |
| --- | --- | --- |
| `asphalt-color.jpg`, `asphalt-roughness.jpg` | Rob Tuytel / [Poly Haven, Aerial Asphalt 01](https://polyhaven.com/a/aerial_asphalt_01) | Diffuse and roughness maps downsampled to 1024² and 256². The low graphics preset loads the diffuse map. |
| `pine.glb`, `boulder.glb`, `shrub.glb` | Quaternius / [Stylized Nature MegaKit](https://quaternius.com/packs/stylizednaturemegakit.html) | Selected `Pine.glb`, `Rock Medium.glb`, and `Bush.glb`. Base color textures reduced to 256², unused channels removed, foliage converted to alpha cutouts, and models instanced. |
| `mountain.glb` | Quaternius / [Mountain](https://poly.pizza/m/7HYR2s9JVi) | Instanced in world-space ridges with an elevation-based snow palette. |
| `bridge-rail.glb` | Agent On Air / [50 Low Poly Modular Road Kit](https://agentonair.itch.io/50-low-poly-modular-road-kit-free-3d-pack), bundled `README.txt` and `LICENSE.txt` | Metal rail primitive extracted from `Road_36_Country_Bridge.glb` and fitted to selected spans along the existing fence line. |
| `warning-sign.glb` | [Kenney / City Kit Roads](https://kenney.nl/assets/city-kit-roads), bundled `License.txt` | `road-sign-warning.glb` with its palette embedded for roadside curve warnings. |

## Fonts

| Font | Author | License |
| --- | --- | --- |
| Fredoka | The Fredoka Project Authors | SIL Open Font License 1.1 |
| Lilita One | Juan Montoreano | SIL Open Font License 1.1 |

Font files ship with the home screen. Fredoka and Lilita One are also available from the Fontsource packages under the same license.

## Engine

Three.js, MIT License. https://threejs.org

meshoptimizer / MeshoptDecoder, MIT License. Used to load the compressed rider and board GLBs.

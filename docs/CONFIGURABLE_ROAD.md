# Configurable Road System

Open `http://127.0.0.1:4173/?debug=1&course=road` and select PLAY. The debug course is isolated from production progression.

## Authoring

Supply a `SectionedRoad` as `CourseDefinition.road`. Set the course's sampling step and roadside fence clearance. Station and section length are in metres along the horizontal centreline. Positive lateral offsets point right when facing downhill.

- Give each section a unique, durable ID. An optional name appears in the debug HUD. Changing its length moves the stations of later sections.
- Omit `controls` for a straight. For a curve, provide the first handle length, second handle position and end position of a local cubic Bézier. The compiler scales the curve to the section length and aligns its entry with the previous exit heading.
- Specify the entry width, grade and bank in `initial`. Each section inherits its predecessor’s exit profile. Use increasing profile positions in `(0, 1]`, ending at 1. Each knot sets paved half-width, signed rise per horizontal metre and bank angle in degrees. Negative grade descends and positive bank raises the right edge. Elevation integrates grade from the course origin.
- Choose a material ID to set the deck appearance. Traction and speed rules apply across all materials.
- A section can include a static glTF or GLB kit. After optional yaw, local +Z runs from 0 to `sourceLength` and `baseY` is the height reference. Set the target repetition distance through `tileLength`. For deck kits, `sourceHalfWidth` scales to the paved half-width. For fence kits, it identifies the absolute local X of each road-facing surface. That face follows the shared collision edge, and rail thickness stays in metres as width changes.
- For `replacesDeck`, author a continuous top at `baseY` across the tile's full width and length. Tessellate the mesh for the tightest curves and changes in width or bank where it will be used. The renderer deforms its vertices onto the shared road frame. Mesh relief and arbitrary mesh colliders require a separate surface model.

The compiler joins centreline position, heading, grade, width and bank at every seam. Keep ribbons clear of self-intersection so local projection and terrain placement stay well defined.

## Verification

Run `npm.cmd test` and `npm.cmd run build`. The build includes TypeScript. Start Vite with `npm.cmd run dev`. Append `&quality=low` to use the low preset.

The lower-right debug HUD reports the current section name, paved width, signed centreline grade and signed bank angle. Values update with the rider's position and display to one decimal place. Negative grade descends. Negative bank lowers the right edge.

| Station (m) | Section | Width (m) | Centreline grade | Bank | Driving feature |
| --- | --- | --- | --- | --- | --- |
| 0–175 | Mountain Approach | 5 | −3.5% → −5.5% | 0° | Gentle sweep |
| 175–320 | Banked Switch | 5 | −5.5% → −16% → −15% → −7% | 0° → −10° → +10° → 0° | Tighter right and left corners |
| 320–420 | Standard Road | 5 → 8.3 at 360, then holds | −7% → −3.5% at 360, then holds | 0° | Gentle sweep |
| 420–470 | Highway Merge | 8.3 → 14 | −3.5% → 0% | 0° | Straight transition |
| 470–598 | Highway Bridge | 14 | 0% | 0° | Flat straight and imported rails |
| 598–828 | Mountain Return | 14 → 8.3 at 724.5, then holds | 0% → −10% at 724.5 → −3.5% | 0° → −5° at 724.5 → 0° | Sweeping return |

The Banked Switch reaches its right and left bank targets at metres 195.3 and 296.8.

Use `window.__DL.roadProbe()` in DevTools to compare rendered deck and terrain with the shared geometry on both sides of each seam. For a rolling start, start the race and call `window.__DL.skipTo(205, 25)`. The second argument is metres per second and the optional third supplies lateral position. Repeat with `http://127.0.0.1:4173/?debug=1` to inspect Alpine.

For a controlled manual rail hit, start the debug race and call `window.__DL.skipTo(505, 25, 6.4)`, then steer toward the right rail. Watch the board clear the rail face, move back onto the pavement and accelerate. You can repeat on the other side with lateral position `-6.4`.

The roadside regressions check imported rail alignment and both contact sides on flat and banked roads. The roadside fix has been manually approved. Visual verification of the latest width changes and HUD remains pending.

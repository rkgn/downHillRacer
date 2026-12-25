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

## Phase 4E environment zones

Start with `npm.cmd run dev`, then open the [unified debug race](http://127.0.0.1:4173/?debug=1&course=zones) and select PLAY. The 828 m route has six configurable road sections, four riders, obstacles, barriers, the automatic ramp, track boost pads, coins, magnets, and the regular countdown, animations and finish sequence. It gives the player five purchased-booster test charges on entry and retry. Activate them with B or the existing HUD button. Debug finishes and spending leave production rewards and inventory intact.

| URL or option | Behavior |
| --- | --- |
| `?debug=1&course=zones` | Full race at normal racing speeds with the regular HUD |
| `&maxSpeed=40` | Caps all four riders at 40 km/h. Other positive caps up to 108 km/h are supported. The ramp still requires its normal takeoff speed. |
| `&board=longboard`, `&board=speed`, `&board=handling` | Changes the player's board profile. |
| `&quality=low`, `&quality=high` | Selects the graphics preset for the debug session. With no override, the saved preference applies. |
| `?debug=1`, `?debug=1&boosters`, `?debug=1&course=road` | Alpine debug race, Alpine power-up fixture, and the road-only fixture with geometry HUD |

### Authoring zones

Define `CourseDefinition.environments` alongside `CourseDefinition.road`. The two arrays are independent. A zone specifies an `environment` preset ID, contiguous `start` and `end` fractions of total course length, and optionally `blendMetres` and a `profile` override. The list must cover 0 through 1. Boundaries can fall inside a road section. To reorder scenery, change preset IDs in the zone list. To reorder the road, reorder `road.sections`.

```ts
environments: [
  { environment: "alpine", start: 0, end: 0.4 },
  {
    environment: "snow", start: 0.4, end: 1, blendMetres: 60,
    profile: {
      road: { roughness: 0.75 },
      trees: { density: 0.6 },
      lighting: { fog: { near: 32 } },
    },
  },
]
```

Presets in `src/content/environments.ts` define road tint and roughness over the selected section asphalt, terrain colors and relief, roadside palette and scale, vegetation and rock density, sky colors, sun, hemisphere and ambient lighting, and fog. Density ranges from 0 to 2 relative to the graphics preset's spacing. The incoming zone's blend defaults to 56 metres centred on its boundary. The compiler shortens windows on short zones so adjacent blends cannot overlap.

The demonstration in `src/content/roadDebug.ts` runs through Alpine, desert, green countryside and snow, with boundaries at 190.44, 380.88 and 604.44 m. One continuous deck and terrain use the existing course geometry. Static scenery is seeded and batched by distance. Lights and fog blend with the player's station. The existing Alpine course uses its original single-environment setup.

### Manual acceptance

1. Run the full demo with and without `&maxSpeed=40`. Watch all four riders launch, then continue through the ramp and finish. Activate a purchased boost below board maximum, collect a magnet and coins, and retry to confirm the five test charges reset.
2. Steer alongside rivals and into a passing attempt. Check board and body clearance, visible lean, and continued movement under sustained steering. Repeat beside a barrier and watch both AI riders and the player take contact.
3. Compare low and high quality near the three zone boundaries. Check gradual vegetation, surface and sky changes, steady lighting and fog, and ground joining both shoulders. In DevTools, `window.__DL.state()` lists the transition ranges and `window.__DL.roadProbe()` measures deck and terrain height around them. With the race active, `window.__DL.skipTo(155, 14)`, `skipTo(345, 14)` or `skipTo(570, 14)` on the same object gives a rolling start before a transition. Speed arguments to `skipTo` are in m/s.

The automated checks exercise collision, the normal and capped demos, configuration validation, and geometry at the transitions. Rendered appearance and mobile frame timing await manual testing.

For the collision and jump regression checks, use the same unified race. With the race active, use `window.__DL.skipTo(505, 20, 6.3)` and steer toward the bridge rail. Repeat with `-6.3` for the left rail. Use `window.__DL.skipTo(196.72, 14, -1.85)` for a direct hit on the banked obstacle. Check that the speed halves once and the rider moves sideways and continues. For the ramp, use `window.__DL.skipTo(window.__DL.state().rampStart - 6, 18)` and hold the approach near the middle of the ramp.

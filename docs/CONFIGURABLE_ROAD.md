# Configurable Road System

Use the [unified race](http://127.0.0.1:4173/?debug=1&course=zones) for full-race review. The separate `?debug=1&course=road` geometry fixture below retains its original sections and diagnostic HUD. Both isolate production progression.

## Authoring

Supply a `SectionedRoad` as `CourseDefinition.road`. Set the course's sampling step and roadside fence clearance. Station and section length are in metres along the horizontal centreline. Positive lateral offsets point right when facing downhill.

- Give each section a unique, durable ID. An optional name appears in the debug HUD. Changing its length moves the stations of later sections.
- Omit `controls` for a straight. For a curve, provide the first handle length, second handle position and end position of a local cubic Bézier. The compiler scales the curve to the section length and aligns its entry with the previous exit heading.
- Set `turn: { degrees, ease }` in place of `controls` for a curve with a signed heading change up to 180°. Positive angles turn right. `ease` is the fraction of length spent easing curvature in and again easing it out, up to 0.5 on each end. Longer lengths make the same turn gentler. Join opposite turns for an S-curve. Check that the available width and board steering authority suit the resulting radius.
- Specify the entry width, grade and bank in `initial`. Each section inherits its predecessor’s exit profile. Use increasing profile positions in `(0, 1]`, ending at 1. Each knot sets paved half-width, signed rise per horizontal metre and bank angle in degrees. Negative grade descends and positive bank raises the right edge. Elevation integrates grade from the course origin.
- Set `surface` on each section. Use `alpine-asphalt` or `highway-asphalt` for textured pavement. The other IDs are `concrete`, `compacted-dirt`, `gravel`, `sand` and `snow`. The latter five use procedural shading on a smooth deck. Only pavement and concrete receive road paint. Configure grain, wear, colour, paint and roughness in `ROAD_SURFACES`. All materials share the same handling and speed rules.
- Set `boundary` on a section to one style for both sides or a pair ordered left, then right. Choose `timber`, `metal`, `stone`, `rock`, `snowbank`, `terrain` or `invisible`. Timber is the default. An imported fence kit supplies the visible faces for its section. The preset dimensions and colours are in `ROAD_BOUNDARIES`. The collision position comes from road width and course `fenceClearance`. Reserve invisible boundaries for readable edges such as the firm sand meeting the darker wash shoulder.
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

The former wider-road fix was approved before penetration recurred. Phase 4G replaces the single estimated rail direction with finite spans through profile knots and kit divisions. Set `faceSegments` to the number of equal longitudinal spans in each imported fence tile. The current CC0 kit has 16. Use sufficient mesh divisions to follow bends and width transitions. The collider, posts and rails share `RaceCourse.fenceRows`. The raised fence footprint includes extra room for rider poses. Obstacle dimensions and the single half-speed response remain unchanged. Rendered clearance still needs review.

## Environment zones and unified benchmark

Start with `npm.cmd run dev`, then open the [unified debug race](http://127.0.0.1:4173/?debug=1&course=zones) and select PLAY. The 1,332 m route has 14 sections, four riders, obstacles, roadside boundaries, the automatic ramp, pads, coins and magnets. It gives the player five purchased-booster test charges on entry and retry. Activate them with B or the existing HUD button. Debug finishes and spending leave production rewards and inventory intact.

The same route has dense ground trails, three airborne trails and a midair magnet at the existing ramp. Use the normal-speed route for the reference flight. [Jump and collectible checks](RACING-MECHANICS.md#jump-and-collectible-experience-acceptance)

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

Presets in `src/content/environments.ts` define road tint and roughness over the selected section material, terrain colours and relief, mountain slope, canyon height, farm fields, snowbanks, roadside palette and scale, vegetation and rock density, sky, lights and fog. Density ranges from 0 to 2 relative to the graphics preset's spacing. The incoming zone's blend defaults to 56 metres centred on its boundary. The compiler shortens windows on short zones so adjacent blends cannot overlap.

The unified fixture assembles `ENVIRONMENT_ROUTES` in `src/content/roadDebug.ts` and derives each zone's start and end from its sections. Edit the group order to move scenery and geometry together. Each section inherits the previous heading, width, grade, bank and elevation. Recheck fraction-based ramp and pickup placement after changing lengths or order. Production Alpine keeps its approved layout.

| Station | Route | Road experience |
| --- | --- | --- |
| 0–392 m | Alpine | Ridge straight, cliffs, 22.5% descent and a banked 174° hairpin, with metal and stone at the exposed edges |
| 392–712 m | Desert | Rolling open sand wash with invisible boundaries, then a rocky dirt canyon and straight ramp run-out |
| 712–1,024 m | Countryside | Narrow rolling S-bends, field berms, a concrete bridge widening to 14 m and a gravel descent |
| 1,024–1,332 m | Snow | Steep snowy bends, exposed asphalt through the cleared traverse, snowbanks and a straight finish |

Terrain profile overrides include hill relief, mountain slope, canyon height, dunes, farm fields and roadside snow. These shape terrain outside the riding surface. Smooth road grades and banks are authored separately in the section profiles.

### Manual acceptance

Use `&rivals=0` for a solo run or `&rivals=10` for an 11-rider grid on `/?debug=1&course=zones`. Combine either with `&maxSpeed=40` for slower review.

Add `&stages=1` for the Phase 4F variant with two physically disconnected stage jumps. [Authoring and manual checks](STAGED_RACING.md)

Phase 4G.2 protects the entire road and barrier corridor, including other legs of the route near a hairpin. Terrain cells that overlap the corridor are capped below the lowest relevant banked edge. Decorative meshes use their transformed bounds and move outward when those bounds would overlap a road section. The existing hills and mountain assets remain in use.

Configure `ALPINE_ART.clearance` in `src/config/rendering.ts`. Defaults protect 0.75 m beyond the road and barrier for terrain and hold terrain at least 0.30 m below the protected surface. Scenery uses a 1.8 m side margin and warning signs use 0.35 m. Placement checks the whole route before retrying outward in 3 m steps, with a maximum of 100 retries. The bounds are conservative and can relocate scenery that would clear with a tighter mesh test.

1. Run the full demo with and without `&maxSpeed=40`. Watch the configured field launch, then continue through the ramp and finish. Activate a purchased boost below board maximum, collect a magnet and coins, and retry to confirm the five test charges reset. [Race rating and retry checks](RACING-MECHANICS.md#race-ratings-and-retry-acceptance)
2. Steer alongside rivals and into a passing attempt. Check board and body clearance, visible lean, and continued movement under sustained steering. Repeat beside a barrier and watch both AI riders and the player take contact.
3. Compare low and high quality near the three zone boundaries. In DevTools, `window.__DL.state()` lists the sections, boundary styles and transition ranges. `window.__DL.roadProbe()` measures deck and terrain height around them. With the race active, use `window.__DL.skipTo(365, 14)`, `skipTo(685, 14)` or `skipTo(997, 14)` on the same object for a rolling start before a transition. Speed arguments are in m/s.

4. Check the bridge joins at 872 and 936 m. Start with `window.__DL.skipTo(904, 20, 6.3)` and steer toward the right rail. Repeat with `-6.3` for the left rail. In the open wash, check that the dark shoulder and rising sand make the playable edge readable. Check entry to the hairpin and the transition onto exposed asphalt in the snow zone.
5. Approach the existing ramp with `window.__DL.skipTo(window.__DL.state().rampStart - 6, 18)` and hold near the middle. The five controlled trick approaches are in the racing mechanics guide.
6. For clearance review at both graphics presets, approach the Alpine hairpin with `window.__DL.skipTo(155, 17)` and the snow descent with `window.__DL.skipTo(1005, 17)`. Steer through both and look across the neighboring road legs. Check for clear pavement and rail faces, with slopes and ridges still visible beyond the shoulder.

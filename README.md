# Downhill Legends

A mobile-first Three.js prototype of a one-thumb downhill longboard time trial. Ride five alpine courses, chase 1/2/3-star times, and race a ghost of your best run.

## Play

```bash
npm install
npm run dev
```

Open the local URL on a phone or in a portrait browser window.

- Drag left or right to steer. Arrow keys or A/D also steer.
- Hold **TUCK**, Shift, or Space to go faster with less grip.
- Leave the road, miss a gap, or hit an obstacle and the run ends. Tap to retry.
- Finish under the 1-star time to earn stars. Later courses unlock from total stars.

Progress, best times, and ghosts are stored in `localStorage` under `downhill-legends-v1`.

## Tuning

| Knob | Where |
| --- | --- |
| Speed, drag, tuck, steering, camera, FOV, ramp launch | `src/game/tuning.ts` |
| Star target times, course shape, obstacles, gaps, boosts | `src/game/courses.ts` |
| Star gates between courses | `starsRequired` on each course in `src/game/courses.ts` |

`?bot=1` is a hidden test driver used to verify that every course can be finished. It is not part of the player controls.

## Build

```bash
npm run build
npm run preview
```

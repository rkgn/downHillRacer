# Downhill Legends

A portrait downhill longboard race. Finish 1st for 3 stars, 2nd for 2 stars or 3rd for 1 star. Fourth place and below award 0 stars and count as a loss. Each level sets its rival lineup. Retries keep your highest rating and fastest finish independently.

## Play

```bash
npm install
npm run dev
```

Open the local URL, then press PLAY.

- Drag left or right on a phone, or use the left and right arrow keys or A and D on desktop.
- The rider accelerates, tucks and jumps automatically. Obstacles and fences halve your speed once per encounter and deflect the rider toward clear space.

For a full development race, open [the environment-zone demo](http://127.0.0.1:4173/?debug=1&course=zones) and select PLAY. Add `&maxSpeed=40` for an all-rider speed cap in km/h, `&board=handling` to test the player's handling board, or `&quality=low` for low graphics. The demo grants five purchased-booster test charges on each run. Debug runs use isolated rewards and inventory.

The [road and environment guide](docs/CONFIGURABLE_ROAD.md) covers authoring and manual checks. The Alpine, booster, and road-only debug URLs remain available.

## Build

```bash
npm run build
npm run preview
```

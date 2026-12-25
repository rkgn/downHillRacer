# Downhill Legends

A portrait downhill longboard race. Finish 1st to pass the level. Stars come from your finish time. Hitting a fence or obstacle is a wipeout.

## Play

```bash
npm install
npm run dev
```

Open the local URL, then press PLAY.

- Phone: drag left or right to carve, swipe up to jump, swipe down to tuck.
- Desktop: arrow keys or WASD. Up jumps, down tucks.

For a full development race, open [the environment-zone demo](http://127.0.0.1:4173/?debug=1&course=zones) and select PLAY. Add `&maxSpeed=40` for an all-rider speed cap in km/h, `&board=handling` to test the player's handling board, or `&quality=low` for low graphics. The demo grants five purchased-booster test charges on each run. Debug runs use isolated rewards and inventory.

The [road and environment guide](docs/CONFIGURABLE_ROAD.md) covers authoring and manual checks. The Alpine, booster, and road-only debug URLs remain available.

## Build

```bash
npm run build
npm run preview
```

# Downhill Legends

A portrait downhill longboard race. Finish 1st for 3 stars, 2nd for 2 stars or 3rd for 1 star. Fourth place and below award 0 stars and count as a loss. Every finished race pays the coins you collected. Each level sets its rival lineup. Retries keep your highest rating and fastest finish independently.

## Play

```bash
npm install
npm run dev
```

Open the local URL, select a level on the map, then press **PLAY**. Open **Shop** for the garage. Use the arrows or swipe to browse, drag to rotate the skateboard, and press **Race** to enter the selected level with your equipped deck. The map and garage show a readiness meter for races with equipment requirements.

- Drag left or right on a phone, or use the left and right arrow keys or A and D on desktop.
- The rider accelerates, tucks and jumps automatically. Obstacles and fences halve your speed once per encounter and deflect the rider toward clear space.

For a full development race, open [the environment-zone demo](http://127.0.0.1:4173/?debug=1&course=zones) and select PLAY. Add `&maxSpeed=40` for an all-rider speed cap in km/h, `&board=handling` to test the player's handling board, or `&quality=low` for low graphics. The demo grants five purchased-booster test charges on each run. Debug runs use isolated rewards and inventory.

The six-level development campaign has separate progression, wallets and simulated video outcomes. The normal game opens Alpine Level 9. [Development campaign](http://127.0.0.1:4173/?debug=1&campaign=1&ad=completed) · [Campaign configuration and manual checks](docs/CAMPAIGN.md)

The [road and environment guide](docs/CONFIGURABLE_ROAD.md) covers authoring and manual checks. The Alpine, booster, and road-only debug URLs remain available.

Use the [isolated equipment demo](http://127.0.0.1:4173/?debug=1&course=zones&equipment=soft) to test the garage and enter the full race with saved upgrades. The equipment guide covers the catalog, economy benchmark, and the hard-qualification and empty-wallet fixtures. [Phase 6A equipment guide](docs/EQUIPMENT.md)

Compare the [stock starter](http://127.0.0.1:4173/?debug=1&course=zones&equipment=stock) and [maxed starter](http://127.0.0.1:4173/?debug=1&course=zones&equipment=max) on the same seeded race. Each preset applies its own setup independently of garage saves. [Phase 6A.3 approval runs](docs/EQUIPMENT.md#approval-runs)

## Build

```bash
npm run build
npm run preview
```

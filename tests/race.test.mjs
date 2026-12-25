import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { createServer } from "vite";
import { AnimationMixer, Group, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, PropertyBinding, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { PHYSICS, POWER_UPS, RACE_RULES } = await vite.ssrLoadModule("/src/config/gameplay.ts");
const { PLAYABLE_LEVEL } = await vite.ssrLoadModule("/src/content/levels.ts");
const { ROAD_DEBUG_COURSE, ZONE_DEBUG_COURSE } = await vite.ssrLoadModule("/src/content/roadDebug.ts");
const { compileEnvironmentZones } = await vite.ssrLoadModule("/src/content/environments.ts");
const { RaceCourse } = await vite.ssrLoadModule("/src/race/course.ts");
const { RaceSim } = await vite.ssrLoadModule("/src/race/race.ts");
const { RaceHud } = await vite.ssrLoadModule("/src/race/hud.ts");
const { makeObstacle, sweepObstacle, withinObstacle } = await vite.ssrLoadModule("/src/race/obstacles.ts");
const { debugPlayerBoard, debugRaceSpeedLimit } = await vite.ssrLoadModule("/src/app/debug.ts");
const { Game } = await vite.ssrLoadModule("/src/app/game.ts");
const { changeSpeedBoosterQuantity, loadSave } = await vite.ssrLoadModule("/src/persistence/save.ts");
const { poseAttractedCoin } = await vite.ssrLoadModule("/src/rendering/effects.ts");
const { makeAlpineRoad } = await vite.ssrLoadModule("/src/rendering/alpineRoad.ts");
const { makeAlpineTerrain } = await vite.ssrLoadModule("/src/rendering/alpineScenery.ts");
const { RiderView } = await vite.ssrLoadModule("/src/rendering/rider.ts");
const { RIDER_CLIPS, selectRiderClip } = await vite.ssrLoadModule("/src/rendering/riderAnimation.ts");
const { loadGltf, cloneScene } = await vite.ssrLoadModule("/src/rendering/assets.ts");
const { RaceWorld } = await vite.ssrLoadModule("/src/rendering/world.ts");
const { RACE_ROSTER } = await vite.ssrLoadModule("/src/content/roster.ts");
const { CHARACTERS, SKATEBOARDS } = await vite.ssrLoadModule("/src/content/equipment.ts");

const neutral = { steer: 0 };
const alpine = PLAYABLE_LEVEL.course;

function cleanCourse(options = {}) {
  return new RaceCourse({
    ...alpine, spline: { ...alpine.spline, descent: 0 }, bends: [[0, 0], [0, 0]],
    obstacles: [], boosts: [], coins: { ...alpine.coins, count: 0 }, ...options,
  });
}

function start(course = cleanCourse(), singleRider = true, board) {
  const sim = new RaceSim(course, board);
  if (singleRider) sim.racers.splice(1);
  sim.start();
  return sim;
}

function advance(sim, seconds, input = neutral, fps = 60, autopilot = false) {
  const events = [];
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    sim.update(1 / fps, input, autopilot);
    events.push(...sim.events);
  }
  return events;
}

function addObstacle(course, kind, s, lat) {
  const { position, normal } = course.sample(s);
  const obstacle = makeObstacle(kind, s, lat, position.addScaledVector(normal, lat), normal);
  course.obstacles.push(obstacle);
  return obstacle;
}

function placeRider(sim, s, lat, speed) {
  Object.assign(sim.player, { s, lat, speed, y: sim.course.groundHeight(s, lat), push: 0 });
  sim.alignForStart(sim.player);
}

function steerToward(sim, lateral, look, gain = 8) {
  const { course, player } = sim;
  const from = course.worldPosition(player.s, player.lat);
  const target = course.worldPosition(player.s + look, lateral);
  const error = Math.atan2(target.x - from.x, target.z - from.z) - player.heading;
  return Math.max(-1, Math.min(1, -Math.atan2(Math.sin(error), Math.cos(error)) * gain));
}

function arrangeRider(sim, racer, s, lat, speed, heading = 0) {
  Object.assign(racer, { s, lat, speed, heading, y: sim.course.groundHeight(s, lat), push: 0 });
}

test("side-by-side riders remain separated while steering, including AI pairs and a rider beside the fence", () => {
  const { riderRadius, riderLoss, cooldown } = PHYSICS.collision;
  for (const [indices, byFence] of [[[0, 1], false], [[1, 2], false], [[0, 3], true]]) {
    const sim = start(cleanCourse({ ramp: null }), false);
    const [a, b] = indices.map(index => sim.racers[index]);
    const s = 50;
    const outside = byFence ? sim.course.fenceLimitAt(s) - 0.005 : riderRadius + 0.02;
    sim.racers.forEach((racer, i) => arrangeRider(sim, racer, s + 40 + 12 * i, 0, 16));
    arrangeRider(sim, a, s, outside - riderRadius * 2 - 0.006, 16, 0.14);
    arrangeRider(sim, b, s, outside, 16);
    sim.aiSteer = racer => racer === a ? 0.3 : 0;
    const approach = start(sim.course);
    arrangeRider(approach, approach.player, s, a.lat, a.speed, a.heading);
    // Use the same board and stability for the isolated movement reference.
    approach.player.performance = a.performance;
    approach.update(PHYSICS.step, { steer: -0.3 }, false);
    const hit = [];
    for (let i = 0; i < 28; i++) {
      const before = { s: a.s, lat: a.lat };
      sim.update(PHYSICS.step, { steer: -0.3 }, false);
      assert.ok(Math.hypot(a.s - b.s, a.lat - b.lat) >= 2 * riderRadius - 0.001);
      assert.ok(b.lat >= a.lat);
      assert.ok(Math.hypot(a.s - before.s, a.lat - before.lat) < 0.21);
      assert.ok(b.lat <= sim.course.fenceLimitAt(b.s, b.heading, 1) + 1e-7);
      const bumps = sim.events.filter(event => event.type === "bump");
      for (const event of bumps) {
        // An outward rider impulse can also carry the outside rider into the independent fence collider.
        if (i > 0 && byFence && event.id === b.id && b.fenceContact) continue;
        hit.push(event);
      }
      if (i === 0) {
        assert.equal(a.speed, approach.player.speed * (1 - riderLoss / a.performance.stability));
        assert.equal(a.contactCooldown, cooldown);
        assert.equal(Math.sign(a.impactLean), -Math.sign(b.impactLean));
      }
    }
    assert.deepEqual(hit.map(event => event.id).sort(), [a.id, b.id].sort());
    sim.aiSteer = () => 0;
    advance(sim, 0.5);
    assert.ok(!a.crashed && !b.crashed && a.s > s + 4 && b.s > s + 4, `${a.id}/${b.id}`);
  }
});

test("a faster rider cannot cross through the rider ahead and can overtake once clear", () => {
  const sim = start(cleanCourse({ ramp: null }), false);
  const [a, b] = sim.racers;
  sim.racers.splice(2);
  sim.aiSteer = () => 0;
  arrangeRider(sim, a, 40, 0, 26);
  arrangeRider(sim, b, 41.03, 0.04, 10);
  const diameter = 2 * PHYSICS.collision.riderRadius;
  let bumps = 0;
  let passed = false;
  for (let i = 0; i < 280; i++) {
    sim.update(PHYSICS.step, { steer: i > 5 && i < 35 ? 0.65 : i >= 35 && i < 67 ? -0.65 : 0 }, false);
    bumps += sim.events.filter(event => event.type === "bump").length;
    assert.ok(Math.hypot(a.s - b.s, a.lat - b.lat) >= diameter - 1e-5);
    if (i === 0) {
      assert.equal(bumps, 2);
      assert.ok(a.s < b.s);
    }
    if (a.s > b.s) {
      assert.ok(Math.abs(a.lat - b.lat) >= diameter - 0.03);
      passed = true;
      break;
    }
  }
  assert.ok(passed);
  assert.equal(bumps, 2);
});

test("a grazing overtake is detected even when both substep endpoints are clear", () => {
  const sim = start(cleanCourse({ ramp: null }), false);
  const [a, b] = sim.racers;
  sim.racers.splice(2);
  sim.aiSteer = () => 0;
  const diameter = 2 * PHYSICS.collision.riderRadius;
  arrangeRider(sim, a, 40, 0, 26);
  arrangeRider(sim, b, 40.07, diameter - 0.001, 10);
  const reference = start(sim.course, false);
  reference.resolveRiderCollisions = () => {};
  reference.aiSteer = () => 0;
  reference.racers.splice(2);
  arrangeRider(reference, reference.racers[0], a.s, a.lat, a.speed);
  arrangeRider(reference, reference.racers[1], b.s, b.lat, b.speed);
  reference.update(PHYSICS.step, neutral, false);
  const [before, after] = reference.racers;
  assert.ok(Math.hypot(a.s - b.s, a.lat - b.lat) > diameter);
  assert.ok(before.s > after.s && Math.hypot(before.s - after.s, before.lat - after.lat) > diameter);
  sim.update(PHYSICS.step, neutral, false);
  assert.equal(sim.events.filter(event => event.type === "bump").length, 2);
  assert.ok(Math.hypot(a.s - b.s, a.lat - b.lat) >= diameter);
});

test("environment zones can be reordered independently and reject gaps, overlaps and bad ranges", () => {
  const original = new RaceCourse(ZONE_DEBUG_COURSE);
  const definitions = ZONE_DEBUG_COURSE.environments;
  const reordered = new RaceCourse({ ...ZONE_DEBUG_COURSE, environments: definitions.map((zone, i) => ({
    ...zone, environment: definitions[definitions.length - i - 1].environment,
  })) });
  assert.deepEqual(reordered.environments.zones.map(zone => zone.environment), ["snow", "countryside", "desert", "alpine"]);
  assert.deepEqual(reordered.sections.map(({ id, start, end }) => [id, start, end]),
    original.sections.map(({ id, start, end }) => [id, start, end]));
  assert.deepEqual(reordered.worldPosition(375, 2), original.worldPosition(375, 2));
  const custom = new RaceCourse({ ...ZONE_DEBUG_COURSE, environments: [{
    environment: "desert", start: 0, end: 1,
    profile: { rocks: { density: 0.5 }, lighting: { fog: { near: 25 } }, road: { roughness: 0.42 } },
  }] }).environmentAt(0).from;
  assert.equal(custom.rocks.density, 0.5);
  assert.equal(custom.rocks.scale, original.environmentAt(300).from.rocks.scale);
  assert.equal(custom.lighting.fog.near, 25);
  assert.equal(custom.lighting.fog.highFar, original.environmentAt(300).from.lighting.fog.highFar);
  assert.equal(custom.road.roughness, 0.42);
  assert.equal(new RaceCourse(alpine).environmentAt(0), undefined);
  for (const definitions of [
    [],
    [{ environment: "alpine", start: 0.01, end: 1 }],
    [{ environment: "desert", start: 0, end: 1.1 }],
    [{ environment: "unknown", start: 0, end: 1 }],
    [{ environment: "snow", start: 0, end: 1, blendMetres: Infinity }],
    [{ environment: "snow", start: 0, end: 1, profile: { rocks: { density: 3 } } }],
    [{ environment: "alpine", start: 0, end: 0.6 }, { environment: "snow", start: 0.5, end: 1 }],
  ]) {
    assert.throws(() => compileEnvironmentZones(definitions, 100), /environment/i);
  }
});

test("zone boundaries blend inside one continuous road and terrain at both quality settings", () => {
  const course = new RaceCourse(ZONE_DEBUG_COURSE);
  const bridge = course.sections.find(section => section.asset).asset;
  const assets = { colorMap: null, roughnessMap: null, roadModels: new Map([[bridge.url, new Group()]]) };
  for (const segments of [140, 180]) {
    const terrain = makeAlpineTerrain(course, segments, false);
    const road = makeAlpineRoad(course, assets, false, terrain.height);
    const deck = road.getObjectByName("road");
    const geometry = deck.children[0].geometry;
    assert.equal(geometry.getAttribute("color").count, geometry.getAttribute("position").count);
    assert.equal(geometry.getAttribute("zoneRoughness").count, geometry.getAttribute("position").count);
    assert.ok(terrain.group.children.every(mesh => mesh.geometry.getAttribute("zoneRoughness")));
    for (const transition of course.environments.transitions) {
      const { start, end, from, to } = transition;
      const middle = to.start;
      const fogNearAt = s => {
        const blend = course.environmentAt(s);
        return blend.from.lighting.fog.near * (1 - blend.mix) + blend.to.lighting.fog.near * blend.mix;
      };
      assert.equal(course.environmentAt(start).mix, 0);
      assert.equal(course.environmentAt(middle).mix, 0.5);
      assert.equal(course.environmentAt(end).mix, 1);
      assert.equal(fogNearAt(start - 0.01), from.profile.lighting.fog.near);
      assert.ok(Math.abs(fogNearAt(end - 0.01) - to.profile.lighting.fog.near) < 0.001);
      const midRow = course.samples.findIndex(sample => sample.s === middle) * 2;
      const roughness = geometry.getAttribute("zoneRoughness").getX(midRow);
      assert.ok(Math.abs(roughness - (from.profile.road.roughness + to.profile.road.roughness) / 2) < 1e-6);
      for (const s of [start - 0.05, start + 0.05, middle - 0.05, middle + 0.05, end - 0.05, end + 0.05]) {
        const width = course.halfWidth(s);
        for (const lat of [-width + 0.12, 0, width - 0.12]) {
          const point = course.worldPosition(s, lat, 2);
          const hit = new Raycaster(point, new Vector3(0, -1, 0)).intersectObject(deck, true)[0];
          assert.ok(hit && Math.abs(hit.point.y - (course.worldPosition(s, lat).y + 0.06)) < 0.01);
          assert.ok(terrain.height(point.x, point.z) < hit.point.y);
        }
        for (const side of [-1, 1]) {
          const point = course.worldPosition(s, side * (width + 3.1), 5);
          assert.ok(new Raycaster(point, new Vector3(0, -1, 0)).intersectObject(terrain.group, true).length);
        }
      }
    }
  }
});

test("the unified debug race reaches the finish with all features, optional speed cap and isolated rewards", async t => {
  const location = { search: "?debug=1&course=zones" };
  const saved = new Map();
  for (const [key, value] of Object.entries({
    location,
    window: { setTimeout() {} },
    document: { body: { classList: { add() {} } }, getElementById: () => null },
    localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  const game = new Game({});
  game.resize = () => {};
  const { sim, course } = game;
  assert.equal(course.definition, ZONE_DEBUG_COURSE);
  assert.equal(sim.maxRaceSpeed, undefined);
  assert.equal(sim.racers.length, 4);
  assert.equal(course.environments.zones.length, 4);
  assert.ok(course.sections.some(section => section.asset?.anchor === "fence"));
  assert.ok(course.obstacles.length && course.boosts.length && course.coins.length && course.magnets.length);
  assert.ok(course.rampEnd > course.rampStart);
  await game.beginRace();
  assert.equal(game.mode, "countdown");
  assert.equal(game.speedBoosterQuantity, 5);
  game.mode = "race";
  sim.start();
  game.activateSpeedBooster();
  assert.equal(game.speedBoosterQuantity, 4);
  assert.ok(sim.player.speedBooster > 0);
  const crossed = new Set();
  const jumpClips = new Map(sim.racers.map(racer => [racer.id, new Set()]));
  let maxSpeed = 0;
  for (let i = 0; i < 120 * 60 && !sim.racers.every(racer => racer.finished); i++) {
    sim.update(1 / 60, neutral, true);
    for (const zone of course.environments.zones) {
      if (sim.racers.every(racer => racer.s > zone.start)) crossed.add(zone.environment);
    }
    for (const racer of sim.racers) {
      if (racer.rampAir || racer.landTimer > 0) {
        jumpClips.get(racer.id).add(selectRiderClip(racer, sim.pushPhase(racer), null, ""));
      }
    }
    maxSpeed = Math.max(maxSpeed, sim.player.speed);
  }
  assert.equal(crossed.size, 4);
  for (const phases of jumpClips.values()) assert.deepEqual([...phases], ["Jump", "Air", "Land"]);
  assert.ok(maxSpeed > 40 / 3.6);
  assert.ok(sim.racers.every(racer => racer.finished && racer.finishTime > 0));
  assert.ok(sim.coins > 0);
  // Exercise the winning results path even if the seeded player happens to finish behind a rival.
  sim.player.place = 1;
  sim.player.finishElapsed = PHYSICS.finish.sequenceSeconds;
  game.checkEnd();
  assert.equal(game.mode, "win");
  assert.equal(saved.size, 0);
  await game.beginRace();
  assert.equal(game.speedBoosterQuantity, 5);
  assert.equal(sim.coins, 0);
  assert.equal(sim.player.finished, false);
  location.search += "&maxSpeed=40&board=handling";
  const capped = new Game({}).sim;
  assert.equal(capped.maxRaceSpeed, 40 / 3.6);
  assert.equal(capped.player.board, "handling");
  capped.start();
  let cappedLaunch = false;
  for (let i = 0; i < 150 * 60 && !capped.racers.every(racer => racer.finished); i++) {
    capped.update(1 / 60, neutral, true);
    assert.ok(capped.racers.every(racer => racer.speed <= capped.maxRaceSpeed));
    cappedLaunch ||= capped.racers.some(racer => racer.rampAir);
  }
  assert.ok(cappedLaunch && capped.racers.every(racer => racer.finished));
  location.search = "?course=zones";
  assert.equal(new Game({}).course.definition, alpine);
});

test("the debug 40 km/h URL runs the complete Alpine race with a cap for all four riders", t => {
  const location = { search: "?debug=1&maxSpeed=40" };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: location });
  t.after(() => previous ? Object.defineProperty(globalThis, "location", previous) : delete globalThis.location);
  const { sim, course } = new Game({});
  const limit = 40 / 3.6;
  assert.equal(course.definition, PLAYABLE_LEVEL.course);
  assert.equal(sim.maxRaceSpeed, limit);
  assert.equal(sim.racers.length, 4);
  assert.ok(course.obstacles.length && course.boosts.length && course.coins.length && course.magnets.length);
  assert.ok(course.rampEnd > course.rampStart);
  const reachedCap = new Set();
  let rampLaunch = false;
  sim.start();
  for (let i = 0; i < 180 * 60 && sim.racers.some(racer => !racer.finished); i++) {
    sim.update(1 / 60, neutral, true);
    for (const racer of sim.racers) {
      assert.ok(racer.speed <= limit, racer.id);
      if (racer.speed === limit) reachedCap.add(racer.id);
      rampLaunch ||= racer.rampAir;
    }
  }
  assert.ok(sim.racers.every(racer => racer.finished));
  assert.equal(reachedCap.size, 4);
  assert.ok(rampLaunch);

  location.search = "?maxSpeed=40";
  const normal = new Game({}).sim;
  assert.equal(normal.maxRaceSpeed, undefined);
  normal.start();
  advance(normal, 5, neutral, 60, true);
  assert.ok(normal.racers.every(racer => racer.speed > limit));
  for (const invalid of ["", "-1", "NaN", "Infinity", "109"]) {
    assert.equal(debugRaceSpeedLimit(new URLSearchParams("debug=1&maxSpeed=" + invalid)), undefined);
  }

  location.search = "?debug=1&course=road&maxSpeed=32";
  const road = new Game({}).sim;
  assert.equal(road.course.definition, ROAD_DEBUG_COURSE);
  assert.equal(road.maxRaceSpeed, 32 / 3.6);
});

test("Alpine pads and purchased boosters remain usable under the debug ceiling", () => {
  const course = new RaceCourse(alpine);
  const limit = 40 / 3.6;
  const sim = new RaceSim(course, undefined, limit);
  sim.racers.splice(1);
  sim.start();
  const [pad] = course.boosts;
  placeRider(sim, pad.s, pad.lat, limit);
  const padEvents = advance(sim, 0.25);
  assert.ok(padEvents.some(event => event.type === "boost"));
  assert.equal(sim.player.speed, limit);

  sim.reset();
  sim.start();
  placeRider(sim, 30, 0, limit - 1);
  let spent = 0;
  const consume = () => { spent++; return true; };
  assert.ok(sim.activateSpeedBooster(1, consume));
  advance(sim, 0.25);
  assert.equal(sim.player.speed, limit);
  assert.equal(spent, 1);
  sim.player.speedBooster = 0;
  assert.equal(sim.activateSpeedBooster(1, consume), false);
  assert.equal(spent, 1);
});

test("rider clip priority handles launch, tuck, carve hysteresis, contact and the finish", () => {
  const { player } = new RaceSim(cleanCourse());
  const clip = (phase = -1, countdown = null, previous = "") => selectRiderClip(player, phase, countdown, previous);
  assert.equal(clip(0, 2), "Idle");
  assert.equal(clip(0, 0.9), "Tuck");
  assert.equal(clip(0.5), "Push");
  assert.equal(clip(), "Cruise");
  Object.assign(player, { speed: 20, tuck: true });
  assert.equal(clip(), "Tuck");
  player.steer = 0.4;
  assert.equal(clip(), "CarveLeft");
  player.steer = 0.22;
  assert.equal(clip(-1, null, "CarveLeft"), "CarveLeft");
  assert.equal(clip(), "Tuck");
  player.steer = -0.4;
  assert.equal(clip(-1, null, "CarveLeft"), "CarveRight");
  player.braking = "foot";
  assert.equal(clip(), "Push");
  Object.assign(player, { speed: 8, steer: 0, braking: "none", deflection: { lat: 1 } });
  assert.equal(clip(), "Cruise");
  Object.assign(player, { air: true, jumpTimer: 0.1, finished: true, place: 1 });
  assert.equal(clip(0.5), "Jump");
  player.jumpTimer = 0;
  assert.equal(clip(0.5), "Air");
  Object.assign(player, { air: false, landTimer: 0.25 });
  assert.equal(clip(0.5), "Land");
  player.landTimer = 0;
  assert.equal(clip(0.5), "Celebrate");
  Object.assign(player, { place: 2, finishElapsed: 1.2 });
  assert.equal(clip(), "Cruise");
  player.speed = 0;
  assert.equal(clip(), "Idle");
});

test("a full Alpine replay gives every rider both carves and the ramp animation sequence", () => {
  const sim = start(new RaceCourse(alpine), false);
  const histories = new Map(sim.racers.map(racer => [racer.id, []]));
  for (let frame = 0; frame < 60 * 90 && sim.racers.some(racer => !racer.finished); frame++) {
    sim.update(1 / 60, neutral, true);
    for (const racer of sim.racers) {
      const history = histories.get(racer.id);
      const previous = history.at(-1) ?? "";
      const clip = selectRiderClip(racer, sim.pushPhase(racer), null, previous);
      if (clip !== previous) history.push(clip);
    }
  }
  for (const racer of sim.racers) {
    const history = histories.get(racer.id);
    assert.ok(racer.finished, racer.id);
    assert.equal(history[0], "Push", racer.id);
    for (const clip of ["Cruise", "Tuck", "CarveLeft", "CarveRight"]) assert.ok(history.includes(clip), racer.id + " " + clip);
    const jump = history.indexOf("Jump");
    assert.ok(jump > 0, racer.id);
    assert.deepEqual(history.slice(jump, jump + 3), ["Jump", "Air", "Land"], racer.id);
  }
});

test("a finish during flight preserves the takeoff and landing timers while coasting", () => {
  const sim = start();
  const { player } = sim;
  Object.assign(player, { finished: true, air: true, jumpTimer: 0.02, y: player.y + 2, vy: 0 });
  advance(sim, 0.1);
  assert.equal(selectRiderClip(player, -1, null, "Jump"), "Air");
  advance(sim, 0.5);
  assert.equal(selectRiderClip(player, -1, null, "Air"), "Land");
  advance(sim, 0.4);
  assert.equal(selectRiderClip(player, -1, null, "Land"), "Celebrate");
});

test("the Alpine ramp mesh follows the shared surface through the approach and lip", () => {
  const course = new RaceCourse(alpine);
  const ramp = RaceWorld.prototype.makeRamp.call({ course, quality: { low: true } });
  ramp.updateMatrixWorld(true);
  for (const fraction of [0.03, 0.35, 0.5, 0.87, 0.995]) {
    const s = course.rampStart + fraction * (course.rampEnd - course.rampStart);
    for (const lat of [-2.4, 0, 2.4]) {
      const point = course.worldPosition(s, lat, 5);
      const hit = new Raycaster(point, new Vector3(0, -1, 0)).intersectObject(ramp.children[0])[0];
      const gap = hit?.point.y - (course.groundHeight(s, lat) - 0.01);
      assert.ok(Math.abs(gap) < 0.005, s + ", " + lat + ", gap " + gap);
    }
  }
});

test("all four production rider GLBs bind, animate and maintain deck and road contact", async t => {
  // Texture pixels are irrelevant here. The production loader still decodes the mesh and animation data.
  function mockGlobal(name, value) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
  }
  mockGlobal("self", globalThis);
  mockGlobal("createImageBitmap", async () => ({ width: 1, height: 1, close() {} }));
  if (!globalThis.ProgressEvent) mockGlobal("ProgressEvent", Event);
  const modelUrl = async path => "data:model/gltf-binary;base64," + (await readFile(new URL("../public/" + path, import.meta.url))).toString("base64");
  const boardUrl = await modelUrl(SKATEBOARDS.longboard.model);
  const debugRoad = new RaceCourse(ROAD_DEBUG_COURSE);

  for (const { id, character } of RACE_ROSTER) {
    const { model, boardTint } = CHARACTERS[character];
    const url = await modelUrl(model);
    const gltf = await loadGltf(url);
    const root = cloneScene(gltf.scene);
    const skinned = root.getObjectsByProperty("isSkinnedMesh", true);
    assert.ok(skinned.length > 0 && skinned.every(mesh => mesh.skeleton.bones.length === 51), id);
    assert.equal(Object.keys(skinned.find(mesh => mesh.morphTargetDictionary).morphTargetDictionary).length, 21, id);
    const bones = new Set(skinned.flatMap(mesh => mesh.skeleton.bones));
    assert.deepEqual(gltf.animations.map(clip => clip.name).sort(), Object.keys(RIDER_CLIPS).sort(), id);
    const mixer = new AnimationMixer(root);
    for (const clip of gltf.animations) {
      assert.ok(clip.validate() && clip.duration > 0, id + " " + clip.name);
      for (const track of clip.tracks) {
        const { nodeName, propertyName } = PropertyBinding.parseTrackName(track.name);
        const target = PropertyBinding.findNode(root, nodeName);
        assert.ok(target?.[propertyName] && track.values.every(Number.isFinite), id + " " + clip.name + " " + track.name);
        if (propertyName === "morphTargetInfluences") {
          assert.equal(track.getValueSize(), target.morphTargetInfluences.length);
        } else {
          assert.ok(bones.has(target), id + " " + clip.name + " " + track.name);
        }
      }
      const action = mixer.clipAction(clip).play();
      const chest = root.getObjectByName("Chest");
      mixer.update(0);
      const first = chest.quaternion.clone();
      let angle = 0;
      for (let i = 0; i < 8; i++) {
        mixer.update(clip.duration / 8);
        angle = Math.max(angle, first.angleTo(chest.quaternion));
      }
      assert.ok(angle > 0.005, id + " " + clip.name + " advances the chest");
      action.stop();
    }

    const view = new RiderView(id, boardTint);
    await view.load(url, boardUrl);
    const { player } = new RaceSim(debugRoad);
    const frame = (phase = -1, heightAt = () => 0) => {
      const contact = view.driveRace(player, phase, null, 1 / 60);
      view.update(1 / 60, player.speed, contact ? heightAt : undefined);
    };
    view.root.position.y = 0.01;
    for (let i = 0; i < 12; i++) frame(i / 24);
    const push = view.footGaps();
    assert.ok(Math.abs(push.leftGap) < 0.003, id);
    assert.ok(Math.abs(push.right + 0.01) < 0.004, id);
    const { feet } = view.stance();
    assert.ok(feet.FootL[2] > feet.FootR[2] && feet.ToeL[0] < feet.FootL[0], id);

    Object.assign(player, { speed: 20, tuck: true, steer: 0.45 });
    frame();
    assert.equal(view.stance().local.clip, "CarveLeft");
    player.steer = -0.45;
    frame();
    const activeActions = [...view.actions.values()].filter(action => action.isScheduled());
    const positiveWeights = activeActions.map(action => action.getEffectiveWeight()).filter(weight => weight > 0);
    assert.ok(positiveWeights.length > 1 && Math.abs(positiveWeights.reduce((a, b) => a + b) - 1) < 1e-6, id);
    for (let i = 0; i < 30; i++) frame();
    assert.equal(view.stance().local.clip, "CarveRight");
    assert.equal(view.mixer.stats.actions.inUse, 1, id);
    assert.ok(view.actions.get("CarveRight").time > 0, id);
    assert.ok(Math.abs(view.footGaps().rightGap) < 0.004, id);

    for (const [clip, state, frames] of [
      ["Jump", { air: true, jumpTimer: PHYSICS.jump.animationSeconds }, 9],
      ["Air", { jumpTimer: 0 }, 24],
      ["Land", { air: false, landTimer: PHYSICS.jump.landSeconds }, 22],
    ]) {
      Object.assign(player, state);
      const timer = clip === "Jump" ? "jumpTimer" : clip === "Land" ? "landTimer" : null;
      for (let i = 0; i < frames; i++) {
        if (timer) player[timer] = state[timer] * (1 - i / frames);
        frame();
        const gaps = view.footGaps();
        assert.ok(Math.max(Math.abs(gaps.leftGap), Math.abs(gaps.rightGap)) < 0.018, id + " " + clip);
        const action = view.actions.get(clip);
        if (timer) assert.ok(Math.abs(action.time / action.getClip().duration - i / frames) < 1e-7, id + " " + clip);
        else assert.ok(action.time > 0, id);
      }
      assert.equal(view.stance().local.clip, clip);
    }

    for (const s of [110, 195.3, 296.8, 320, 430, 510, 598]) {
      const { tangent } = debugRoad.sample(s);
      const yaw = Math.atan2(tangent.x, tangent.z) + 0.3;
      const slope = debugRoad.surfaceSlopes(s, 0.5, yaw);
      view.setSteerVisual(0, false, null, false, 0, slope, 18);
      const boardNormal = new Vector3(0, 1, 0).applyQuaternion(view.boardRoot.quaternion);
      const roadNormal = new Vector3(-slope.side, 1, -slope.forward).normalize();
      assert.ok(boardNormal.distanceTo(roadNormal) < 1e-6 && Math.abs(view.boardRoot.position.y) < 1e-6, id + " " + s);
    }
    for (const s of [195.3, 296.8]) {
      const { tangent } = debugRoad.sample(s);
      const yaw = Math.atan2(tangent.x, tangent.z) + 0.2;
      const lat = 0.5;
      view.resetPose();
      view.root.position.copy(debugRoad.worldPosition(s, lat));
      view.root.position.y = debugRoad.groundHeight(s, lat);
      view.root.rotation.y = yaw;
      view.setSteerVisual(0, false, null, false, 0, debugRoad.surfaceSlopes(s, lat, yaw), 3);
      Object.assign(player, { landTimer: 0, speed: 3 });
      const roadAt = (x, z) => {
        const location = debugRoad.projectPosition(s, new Vector3(x, view.root.position.y, z));
        return debugRoad.groundHeight(location.s, location.lat) - 0.01;
      };
      for (let i = 0; i < 12; i++) frame(i / 24, roadAt);
      const sole = view.lowestShoeWorld();
      assert.ok(Math.abs(sole.y - roadAt(sole.x, sole.z)) < 0.018, id + " banked push at " + s);
      assert.ok(Math.abs(view.footGaps().leftGap) < 0.004, id);
    }
  }
});

test("section stations, plan frames, and road edges connect across width, grade, and banking changes", () => {
  const course = new RaceCourse(ROAD_DEBUG_COURSE);
  assert.equal(course.length, 828);
  assert.equal(course.sectionAt(175).id, "banked-switch");
  assert.equal(course.sectionAt(470).asset.anchor, "fence");
  for (const s of [0, 80, 175, 265, 320]) assert.equal(course.halfWidth(s) * 2, 5);
  assert.equal(course.halfWidth(395), 4.15);
  assert.equal(course.halfWidth(505), 7);
  for (let i = 1; i < course.sections.length; i++) {
    const previous = course.sections[i - 1];
    const next = course.sections[i];
    const before = previous.sampleAt(next.start);
    const after = next.sampleAt(next.start);
    assert.equal(previous.end, next.start);
    assert.ok(before.position.distanceTo(after.position) < 1e-9);
    assert.ok(before.tangent.distanceTo(after.tangent) < 1e-9);
    assert.ok(Math.abs(before.halfWidth - after.halfWidth) < 1e-9);
    assert.ok(Math.abs(before.crossfall - after.crossfall) < 1e-9);
    for (const side of [-1, 1]) {
      const edge = s => course.worldPosition(s, side * course.halfWidth(s));
      assert.ok(edge(next.start - 0.001).distanceTo(edge(next.start + 0.001)) < 0.004);
    }
  }
  const s = 195.3;
  assert.ok(course.roadHeight(s, 2) < course.roadHeight(s, -2) - 0.65);
  assert.ok(course.roadHeight(s + 1) - course.roadHeight(s) < -0.15);
  assert.ok(Math.abs(course.roadHeight(510) - course.roadHeight(511)) < 1e-9);
  assert.ok(Math.abs(course.fenceLimitAt(510) - course.fenceLimitAt(s) - 4.5) < 1e-9);
  const projected = course.projectPosition(s - 0.3, course.worldPosition(s, -1.9));
  assert.ok(Math.abs(projected.s - s) < 0.001);
  assert.ok(Math.abs(projected.lat + 1.9) < 0.001);
});

test("the road-only HUD shows the live width, signed centreline grade and bank across sections", () => {
  const controls = { addEventListener() {} };
  const fields = new Map(["section", "width", "grade", "bank"].map(name => [`[data-road-${name}]`, { textContent: "" }]));
  const readout = { querySelector: (selector) => fields.get(selector) };
  const root = {
    innerHTML: "",
    querySelector(selector) {
      if (selector === ".road-readout") return this.innerHTML.includes('class="road-readout"') ? readout : null;
      return controls;
    },
  };
  const handlers = { onPause() {}, onSpeedBooster() {} };
  new RaceHud(root, handlers, 4);
  assert.equal(root.querySelector(".road-readout"), null);

  const hud = new RaceHud(root, handlers, 4, true);
  const course = new RaceCourse(ROAD_DEBUG_COURSE);
  for (const [s, section, width, grade, bank] of [
    [0, "Mountain Approach", "5.0", "-3.5", "0.0"],
    [195.3, "Banked Switch", "5.0", "-16.0", "-10.0"],
    [296.8, "Banked Switch", "5.0", "-15.0", "+10.0"],
    [360, "Standard Road", "8.3", "-3.5", "0.0"],
    [450, "Highway Merge", "12.0", "-1.2", "0.0"],
    [470, "Highway Bridge", "14.0", "0.0", "0.0"],
    [724.5, "Mountain Return", "8.3", "-10.0", "-5.0"],
  ]) {
    hud.updateRoad(course.sectionAt(s).name, course.sample(s));
    assert.deepEqual([...fields.values()].map(field => field.textContent),
      [section, `Width ${width} m`, `Grade ${grade}%`, `Bank ${bank}°`], `station ${s}`);
  }
  const headingAt = (s) => {
    const { tangent } = course.sample(s);
    return Math.atan2(tangent.x, tangent.z);
  };
  const turnAt = (s) => headingAt(s + 3) - headingAt(s - 3);
  assert.ok(turnAt(195.3) > 0.025 && turnAt(296.8) < -0.025);
  assert.ok(Math.abs(turnAt(195.3)) > 2 * Math.abs(turnAt(35)));
});

test("manual heading stays independent of a banked turn and rivals complete the debug course", () => {
  const manual = start(new RaceCourse(ROAD_DEBUG_COURSE));
  placeRider(manual, 190, 0, 22);
  const heading = manual.player.heading;
  advance(manual, 0.25);
  assert.equal(manual.player.heading, heading);
  assert.equal(manual.player.air, false);
  assert.equal(manual.player.y, manual.course.groundHeight(manual.player.s, manual.player.lat));
  const sim = start(new RaceCourse(ROAD_DEBUG_COURSE), false);
  for (let i = 0; i < 60 * 75 && !sim.racers.every(racer => racer.finished); i++) sim.update(1 / 60, neutral, true);
  assert.ok(sim.racers.every(racer => racer.finished));
});

test("a narrowing boundary contacts once even when the rider holds a world-space heading", () => {
  const course = new RaceCourse({
    ...ROAD_DEBUG_COURSE, obstacles: [],
    road: {
      origin: [0, 30, 0], initial: { halfWidth: 7, grade: 0, bank: 0 },
      sections: [{ id: "merge", length: 85, surface: "highway-asphalt",
        profile: [{ at: 0.5, halfWidth: 3, grade: 0, bank: 0 }, { at: 1, halfWidth: 3, grade: 0, bank: 0 }] }],
    },
  });
  const sim = start(course);
  placeRider(sim, 14, 5.1, 20);
  let impacts = 0;
  for (let i = 0; i < 170; i++) {
    sim.update(PHYSICS.step, neutral, false);
    impacts += sim.events.filter(event => event.type === "bump").length;
    assert.equal(sim.player.crashed, false);
    assert.ok(Math.abs(sim.player.lat) <= course.fenceLimitAt(sim.player.s) + 1e-6);
  }
  assert.equal(impacts, 1);
  assert.ok(sim.player.s > 35);
});

test("an imported deck tile replaces the procedural span and meets the shared banked surface", () => {
  const profile = { halfWidth: 4, grade: -0.08, bank: 8 };
  const asset = { url: "fixture", sourceLength: 8, sourceHalfWidth: 4, tileLength: 8, anchor: "deck", replacesDeck: true };
  const course = new RaceCourse({
    ...ROAD_DEBUG_COURSE, obstacles: [],
    road: { origin: [0, 20, 0], initial: profile, sections: [
      { id: "procedural", length: 12, surface: "alpine-asphalt", profile: [{ ...profile, at: 1 }] },
      { id: "imported", length: 24, surface: "highway-asphalt", asset, profile: [{ ...profile, at: 1 }] },
    ] },
  });
  const source = new Group();
  const geometry = new PlaneGeometry(8, 8).rotateX(-Math.PI / 2).translate(0, 0, 4);
  source.add(new Mesh(geometry, new MeshStandardMaterial()));
  const assets = { colorMap: null, roughnessMap: null, roadModels: new Map([[asset.url, source]]) };
  const view = makeAlpineRoad(course, assets, false, () => 0).getObjectByName("road");
  view.updateMatrixWorld(true);
  for (const s of [11.99, 12.01, 19.99, 20.01, 35.99]) {
    for (const lat of [-3.9, 0, 3.9]) {
      const position = course.worldPosition(s, lat, 2);
      const hits = new Raycaster(position, new Vector3(0, -1, 0)).intersectObject(view, true);
      assert.ok(hits.length > 0);
      if (s > 12) assert.equal(hits[0].object.parent.name, "imported");
      assert.ok(Math.abs(hits[0].point.y - (course.groundHeight(s, lat) - 0.01)) < 0.00001);
    }
  }
});

function roadsideCourse(halfWidth, bank, asset, fenceClearance = 0.4) {
  const profile = { halfWidth, grade: bank ? -0.13 : 0, bank };
  return new RaceCourse({
    ...ROAD_DEBUG_COURSE, fenceClearance, obstacles: [],
    road: { origin: [0, 20, 0], initial: profile, sections: [{
      id: "roadside", length: 120, surface: "alpine-asphalt", asset,
      controls: bank ? [31, [14, 80], [22, 113]] : undefined,
      profile: [{ ...profile, at: 1 }],
    }] },
  });
}

test("angled roadside contacts clear the board and halve speed once across road widths and banks", () => {
  for (const [halfWidth, bank, side, speed] of [[2.8, -12, 1, 8], [4.15, 0, -1, 16], [7, 12, -1, 25], [7, 0, 1, 25]]) {
    const course = roadsideCourse(halfWidth, bank);
    const sim = start(course);
    const reference = start(roadsideCourse(halfWidth, bank, undefined, 5));
    const s = 34;
    for (const run of [sim, reference]) {
      placeRider(run, s, side * (course.fenceInnerEdge(s) - 0.71), speed);
      run.player.heading += side * Math.PI / 3;
    }
    const label = `${halfWidth * 2} m, ${bank}° bank, side ${side}`;
    let impacts = 0;
    let impactSpeed = 0;
    let impactS = 0;
    let cleared = false;
    for (let i = 0; i < 180; i++) {
      const { s: previous, lat, speed: before } = sim.player;
      if (impacts === 0) reference.update(PHYSICS.step, neutral, false);
      sim.update(PHYSICS.step, neutral, false);
      if (sim.events.some(event => event.type === "bump")) {
        impacts++;
        assert.equal(sim.player.speed, reference.player.speed * 0.5, label);
        impactSpeed = sim.player.speed;
        impactS = sim.player.s;
        // At first contact the board's corner is already at the fence. Its centre
        // must still be farther inboard than the straight-ahead collision limit.
        assert.ok(Math.abs(sim.player.lat) < course.fenceLimitAt(impactS) - 0.12, label);
        assert.ok(sim.player.deflection, label);
      }
      assert.equal(sim.player.crashed, false, label);
      assert.ok(sim.player.speed > 0 && sim.player.s >= previous - 1e-6, label);
      assert.ok(Math.abs(sim.player.lat) <= course.fenceLimitAt(sim.player.s, sim.player.heading, side) + 1e-6, label);
      assert.ok(Math.abs(sim.player.lat - lat) < Math.max(before, PHYSICS.collision.deflectionSpeed) * PHYSICS.step + 0.015, label);
      const { position, yaw } = sim.worldOf(sim.player);
      const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const right = new Vector3(forward.z, 0, -forward.x);
      for (const end of [-1, 1]) {
        for (const edge of [-1, 1]) {
          const corner = position.clone().addScaledVector(forward, end * PHYSICS.collision.riderHalfLength)
            .addScaledVector(right, edge * PHYSICS.collision.riderHalfWidth);
          const projected = course.projectPosition(sim.player.s, corner);
          assert.ok(Math.abs(projected.lat) <= course.fenceInnerEdge(projected.s) + 0.008, label);
        }
      }
      if (impacts && !sim.player.deflection && sim.player.s > impactS + 5) {
        assert.ok(sim.player.speed > impactSpeed, label);
        assert.ok(Math.abs(sim.player.lat) <= course.halfWidth(sim.player.s) - PHYSICS.collision.riderHalfWidth, label);
        cleared = true;
        break;
      }
    }
    assert.equal(impacts, 1, label);
    assert.ok(cleared, label);
  }
});

test("both fences keep the board inside on the legacy road and in all four demo zones", () => {
  const { riderHalfLength, riderHalfWidth } = PHYSICS.collision;
  for (const [definition, station] of [[alpine, 48], [ROAD_DEBUG_COURSE, 195], ...[105, 235, 450, 510, 647].map(s => [ZONE_DEBUG_COURSE, s])]) {
    const course = new RaceCourse({ ...definition, ramp: null, obstacles: [], boosts: [] });
    const reference = start(new RaceCourse({ ...definition, ramp: null, obstacles: [], boosts: [],
      ...(definition.road ? { fenceClearance: 20 } : { fenceOffset: 20 }),
    }));
    for (const side of [-1, 1]) {
      reference.reset();
      reference.start();
      const sim = start(course);
      const tangent = course.sample(station).tangent;
      const heading = Math.atan2(tangent.x, tangent.z) + side * 1.12;
      const lat = side * (course.fenceLimitAt(station, heading, side) - 0.065);
      for (const run of [sim, reference]) arrangeRider(run, run.player, station, lat, 20, heading);
      let hits = 0;
      const label = `station ${station}, side ${side}, width ${course.halfWidth(station) * 2}`;
      for (let i = 0; i < 180; i++) {
        if (hits === 0) reference.update(PHYSICS.step, neutral, false);
        sim.update(PHYSICS.step, neutral, false);
        if (sim.events.some(event => event.type === "bump")) {
          hits++;
          assert.equal(sim.player.speed, reference.player.speed * 0.5, label);
        }
        const { position, yaw } = sim.worldOf(sim.player);
        const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const right = new Vector3(forward.z, 0, -forward.x);
        for (const end of [-1, 1]) for (const edge of [-1, 1]) {
          const point = position.clone().addScaledVector(forward, end * riderHalfLength)
            .addScaledVector(right, edge * riderHalfWidth);
          const corner = course.projectPosition(sim.player.s, point);
          assert.ok(Math.abs(corner.lat) <= course.fenceInnerEdge(corner.s) + 0.005, label);
        }
        assert.equal(sim.player.crashed, false, label);
        if (hits && !sim.player.fenceContact && sim.player.s > station + 5) break;
      }
      assert.equal(hits, 1, label);
      assert.ok(!sim.player.fenceContact && sim.player.s > station + 5, label);
    }
  }
});

test("the imported bridge rail face shares the collider edge on both sides at every tested width", async () => {
  const file = await readFile(new URL("../src/assets/alpine/bridge-rail.glb", import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "");
  const asset = ROAD_DEBUG_COURSE.road.sections.find(section => section.id === "highway-bridge").asset;
  const assets = { colorMap: null, roughnessMap: null, roadModels: new Map([[asset.url, scene]]) };
  for (const [halfWidth, bank] of [[2.8, -12], [4.15, 0], [7, 12]]) {
    const course = roadsideCourse(halfWidth, bank, asset);
    const rail = makeAlpineRoad(course, assets, false, () => 0).getObjectByName("roadside");
    rail.updateWorldMatrix(true, true);
    for (const s of [15.23, 48.31, 81.56]) {
      for (const side of [-1, 1]) {
        const edge = course.fenceInnerEdge(s);
        const origin = course.worldPosition(s, side * (edge - 0.25), 0.68);
        const ray = new Raycaster(origin, course.sample(s).normal.multiplyScalar(side));
        const hit = ray.intersectObject(rail, true)[0];
        assert.ok(hit && Math.abs(hit.distance - 0.25) < 0.004, `${halfWidth} m, station ${s}, side ${side}`);
      }
    }
  }
});

test("purchased booster reaches board speed, expires, and only spends on valid activation", () => {
  const sim = start();
  const max = sim.player.performance.maxNormalSpeed;
  let quantity = 2;
  const activate = () => sim.activateSpeedBooster(quantity, () => {
    quantity--;
    return true;
  });
  assert.equal(activate(), true);
  assert.equal(activate(), false);
  for (let frame = 0; frame < 60; frame++) {
    sim.update(1 / 60, neutral, false);
    assert.ok(sim.player.speed <= max);
  }
  assert.equal(sim.player.speed, max);
  advance(sim, POWER_UPS.speedBooster.duration - 1 - 1 / 60);
  assert.ok(sim.player.speedBooster > 0);
  advance(sim, 1 / 60);
  assert.equal(sim.player.speedBooster, 0);
  assert.equal(activate(), false);
  sim.player.speed = max + 0.1;
  assert.equal(activate(), false);
  advance(sim, 0.2);
  assert.ok(sim.player.speed < max);
  sim.player.crashed = true;
  assert.equal(activate(), false);
  sim.player.crashed = false;
  sim.player.finished = true;
  assert.equal(activate(), false);
  sim.reset();
  assert.equal(activate(), false);
  assert.equal(quantity, 1);
  sim.start();
  sim.player.speed = max - 0.01;
  assert.equal(activate(), true);
  assert.equal(quantity, 0);
});

test("legacy progress and unused boosters survive save reloads", (context) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let stored = JSON.stringify({ coins: 4321, levels: { 9: { stars: 3, bestTime: 44, status: "completed" } } });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => stored, setItem: (_key, value) => { stored = value; } },
  });
  context.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  const save = loadSave();
  assert.equal(save.inventory.speedBoosters, 0);
  assert.equal(changeSpeedBoosterQuantity(save, -1), false);
  assert.equal(changeSpeedBoosterQuantity(save, 3), true);
  assert.equal(changeSpeedBoosterQuantity(loadSave(), -1), true);
  const reloaded = loadSave();
  assert.equal(reloaded.inventory.speedBoosters, 2);
  assert.equal(reloaded.coins, 4321);
  assert.equal(reloaded.levels[9].bestTime, 44);
});

test("magnet moves coins during a speed boost and stops acquiring targets on expiry", () => {
  const course = cleanCourse({ magnets: [[0.05, 0]] });
  const sim = start(course);
  const s = course.magnets[0].s;
  const coin = { s: s + 8, lat: 2, taken: false };
  const secondCoin = { s: s + 9, lat: -2, taken: false };
  course.coins.push(coin, secondCoin);
  placeRider(sim, s, 0, 20);
  assert.equal(sim.activateSpeedBooster(1, () => true), true);
  sim.update(PHYSICS.step, neutral, false);
  assert.ok(sim.player.magnet > 0 && sim.player.speedBooster > 0);
  assert.ok(coin.attraction && !coin.taken);
  assert.ok(secondCoin.attraction && !secondCoin.taken);
  const position = coin.attraction.position.clone();
  sim.update(PHYSICS.step, neutral, false);
  assert.ok(coin.attraction.position.distanceTo(position) > 0);

  sim.player.magnet = PHYSICS.step;
  sim.update(PHYSICS.step, neutral, false);
  assert.equal(sim.player.magnet, 0);
  const laterCoin = { s: sim.player.s + 6, lat: 2, taken: false };
  course.coins.push(laterCoin);
  const events = advance(sim, 1);
  assert.equal(laterCoin.attraction, undefined);
  assert.equal(coin.taken, true);
  assert.equal(secondCoin.taken, true);
  assert.equal(sim.coins, 2);
  const rewards = events.filter((event) => event.type === "coin");
  assert.equal(rewards.length, 2);
  assert.ok(rewards.every((event) => event.attracted && Math.abs(event.position.x) < 0.001));
  sim.reset();
  assert.equal(coin.taken, false);
  assert.equal(course.magnets[0].taken, false);
});

test("coin flight eases into a curve and meets the target at collection", () => {
  const mesh = new Object3D();
  const flight = { origin: new Vector3(), position: new Vector3(), progress: 0, initialDistance: 8, side: 1 };
  poseAttractedCoin(mesh, flight);
  assert.equal(mesh.position.length(), 0);
  flight.progress = 0.25;
  flight.position.z = 2;
  poseAttractedCoin(mesh, flight);
  const firstLeg = mesh.position.z;
  assert.ok(mesh.position.y > 0 && mesh.position.x > 0);
  flight.progress = 0.5;
  flight.position.z = 4;
  poseAttractedCoin(mesh, flight);
  assert.ok(mesh.position.z - firstLeg > firstLeg);
  flight.progress = 1;
  flight.position.set(0.5, 1, 8);
  poseAttractedCoin(mesh, flight);
  assert.ok(mesh.position.distanceTo(flight.position) < 1e-9);
});

test("all riders receive two or three timed push strokes and the launch accelerates progressively", () => {
  const sim = start(cleanCourse(), false);
  const strokes = sim.racers.map(() => 0);
  const contact = sim.racers.map(() => false);
  const launchEnds = sim.racers.map((racer) => racer.push);
  const { contactStart, contactEnd } = PHYSICS.launch;
  let lastSpeed = 0;
  for (let i = 0; i < 180; i++) {
    sim.update(PHYSICS.step, neutral, false);
    for (const [index, racer] of sim.racers.entries()) {
      if (sim.time >= launchEnds[index]) continue;
      const phase = sim.pushPhase(racer);
      const pushing = phase >= contactStart && phase <= contactEnd;
      if (pushing && !contact[index]) strokes[index]++;
      contact[index] = pushing;
    }
    assert.ok(Math.abs(sim.player.speed - lastSpeed) < 0.25);
    lastSpeed = sim.player.speed;
  }
  assert.deepEqual(strokes, [3, 2, 2, 3]);
  assert.ok(sim.player.speed * 3.6 > 10 && sim.player.speed * 3.6 < 21);
});

test("manual steering changes heading and neutral holds it through bends in either direction", () => {
  for (const direction of [-1, 1]) {
    const course = cleanCourse({ bends: [[0.62, direction * 40], [0, 0]], fenceOffset: 20 });
    const sim = start(course);
    placeRider(sim, 58, 0, 22);
    const initialPose = sim.worldOf(sim.player);
    advance(sim, 1.2);
    const pose = sim.worldOf(sim.player);
    assert.equal(pose.yaw, initialPose.yaw);
    assert.ok(Math.abs(sim.player.lat) > 0.5);
    const sideways = pose.position.clone().sub(initialPose.position).dot(initialPose.normal);
    assert.ok(Math.abs(sideways) < 0.001);
    const steer = Math.sign(sim.player.lat) * 0.8;
    advance(sim, 0.4, { steer });
    const steered = sim.worldOf(sim.player);
    assert.ok((steered.yaw - pose.yaw) * steer < -0.1);
    advance(sim, 0.5);
    assert.equal(sim.worldOf(sim.player).yaw, steered.yaw);
  }
});

test("board selections survive reset, affect acceleration, and stay within speed caps", () => {
  const starter = start();
  const speed = start(cleanCourse(), true, "speed");
  advance(starter, 3);
  advance(speed, 3);
  assert.ok(speed.player.speed > starter.player.speed + 2);
  advance(starter, 12);
  advance(speed, 12);
  assert.ok(speed.player.speed > starter.player.speed + 2);
  assert.ok(starter.player.speed <= starter.player.performance.maxNormalSpeed);
  assert.ok(speed.player.speed <= speed.player.performance.maxNormalSpeed);
  speed.player.boost = PHYSICS.pickups.boostSeconds;
  advance(speed, 2);
  assert.equal(speed.player.speed, PHYSICS.speed.maximum);
  assert.equal(debugPlayerBoard(new URLSearchParams("debug&board=starter")), "longboard");
  assert.equal(debugPlayerBoard(new URLSearchParams("debug&board=speed")), "speed");
  assert.equal(debugPlayerBoard(new URLSearchParams("debug&board=handling")), "handling");
  assert.equal(debugPlayerBoard(new URLSearchParams("board=speed")), undefined);
  assert.equal(debugPlayerBoard(new URLSearchParams("debug&board=constructor")), undefined);
  const roster = start(cleanCourse(), false, "handling");
  roster.reset();
  assert.deepEqual(roster.racers.map((racer) => racer.board), ["handling", "longboard", "handling", "speed"]);
});

test("turn intensity and handling determine sustained speed loss, with no road preview penalty", () => {
  const course = cleanCourse({ fenceOffset: 120 });
  const straight = start(course);
  const gentle = start(course);
  const sharp = start(course);
  const handling = start(course, true, "handling");
  const upcomingBend = start(cleanCourse({ bends: [[1, 65], [0, 0]], fenceOffset: 120 }));
  for (const sim of [straight, gentle, sharp, handling, upcomingBend]) {
    placeRider(sim, 70, 0, 26);
    sim.player.tuckAmount = 1;
  }
  advance(straight, 1.2);
  advance(upcomingBend, 1.2);
  advance(gentle, 1.2, { steer: 0.25 });
  advance(sharp, 1.2, { steer: 1 });
  advance(handling, 1.2, { steer: 1 });
  assert.equal(upcomingBend.player.speed, straight.player.speed);
  assert.ok(straight.player.speed > gentle.player.speed);
  assert.ok(gentle.player.speed > sharp.player.speed + 2);
  assert.ok(handling.player.speed > sharp.player.speed + 0.3);
  const turningSpeed = sharp.player.speed;
  advance(sharp, 0.3, { steer: 1 });
  assert.ok(sharp.player.speed <= turningSpeed + 0.1);
  advance(sharp, 1);
  assert.ok(sharp.player.speed > turningSpeed + 1.5);
});

test("board recovery restores momentum after an off-road fall", () => {
  const starter = start(cleanCourse(), true, "longboard");
  const handling = start(cleanCourse(), true, "handling");
  for (const sim of [starter, handling]) sim.recover(sim.player, true);
  assert.ok(handling.player.recovery < starter.player.recovery);
  advance(starter, PHYSICS.collision.offRoadSeconds, neutral, 120);
  advance(handling, PHYSICS.collision.offRoadSeconds, neutral, 120);
  assert.ok(handling.player.speed > starter.player.speed);
});

test("better landing control retains more speed on the same touchdown", () => {
  const land = (board) => {
    const sim = start(cleanCourse(), true, board);
    placeRider(sim, 60, 0, 20);
    Object.assign(sim.player, { y: 0.01, vy: -10, air: true });
    sim.update(PHYSICS.step, neutral, false);
    assert.equal(sim.events[0]?.type, "land");
    return sim.player.speed;
  };
  const starter = land("longboard");
  const handling = land("handling");
  assert.ok(handling > starter + 0.4 && handling < 20);
});

test("fixed steps give the same state at 30 and 120 fps", () => {
  const low = start(new RaceCourse(alpine), false);
  const high = start(new RaceCourse(alpine), false);
  advance(low, 28, neutral, 30, true);
  advance(high, 28, neutral, 120, true);
  const snapshot = (sim) => sim.racers.map(({ s, lat, speed, place }) => [s, lat, speed, place]);
  assert.deepEqual(snapshot(low), snapshot(high));
});

test("riders automatically push, accelerate and tuck on a clear course", () => {
  const flat = start();
  const hill = start(cleanCourse({ spline: { ...alpine.spline, descent: 80 } }));
  advance(flat, 8);
  advance(hill, 8);
  assert.ok(hill.player.speed > flat.player.speed);
  assert.equal(flat.player.tuck, true);
  flat.player.speed = 0;
  advance(flat, 0.25);
  assert.ok(flat.pushPhase(flat.player) >= 0);
  assert.ok(flat.player.speed > 0);
});

test("ramp launches automatically with height and landing feedback", () => {
  const sim = start();
  placeRider(sim, sim.course.rampEnd - 0.15, 0, 20);
  sim.update(1 / 60, neutral, false);
  assert.equal(sim.player.rampAir, true);
  assert.ok(sim.player.y > sim.course.groundHeight(sim.player.s, sim.player.lat) + 1);
  assert.ok(advance(sim, 2).some((event) => event.type === "land"));
});

test("a rider pushed over the ramp lip by contact still goes through Jump, Air and Land", () => {
  const course = new RaceCourse(ZONE_DEBUG_COURSE);
  const sim = start(course, false);
  const [rider, rival] = sim.racers;
  sim.racers.splice(2);
  sim.aiSteer = () => 0;
  for (const [racer, offset, speed] of [[rider, 0.105, 11.5], [rival, 1.095, 25]]) {
    arrangeRider(sim, racer, course.rampEnd - offset, 0, speed);
    sim.alignForStart(racer);
  }
  sim.update(PHYSICS.step, neutral, false);
  assert.ok(sim.events.some(event => event.type === "bump" && event.id === rider.id));
  assert.ok(rider.s > course.rampEnd && rider.rampAir);
  const phases = new Set();
  for (let i = 0; i < 240; i++) {
    phases.add(selectRiderClip(rider, sim.pushPhase(rider), null, ""));
    sim.update(PHYSICS.step, neutral, false);
  }
  assert.deepEqual([...phases].slice(0, 3), ["Jump", "Air", "Land"]);
});

test("solid obstacle sweeps catch crossings between samples and allow air clearance", () => {
  const course = cleanCourse();
  const barrier = addObstacle(course, "barrier", 110, 0);
  const from = course.worldPosition(108, 0, 0.07);
  const to = course.worldPosition(112, 0, 0.07);
  const hit = sweepObstacle(barrier, from, to);
  assert.ok(hit.fraction > 0 && hit.fraction < 0.5);
  assert.ok(hit.normal.dot(barrier.forward) < -0.99);
  from.y = to.y = barrier.position.y + barrier.height + 0.1;
  assert.equal(sweepObstacle(barrier, from, to), null);
  from.z = barrier.position.z;
  to.y = barrier.position.y;
  to.z = barrier.position.z;
  assert.equal(sweepObstacle(barrier, from, to).normal.y, 1);
});

test("direct, edge and roadside impacts halve speed once and clear smoothly", () => {
  for (const [kind, offset, speed] of [
    ["cone", 0, 2], ["cone", 0.45, 2], ["hay", 0, 25], ["hay", 0.77, 25], ["fence", 0, 18],
  ]) {
    const course = cleanCourse();
    const reference = start(cleanCourse({ fenceOffset: 20 }));
    const sim = start(course);
    const obstacle = kind === "fence" ? undefined : addObstacle(course, kind, 110, 0);
    for (const run of [reference, sim]) {
      const lat = obstacle ? offset : course.fenceLimitAt(108.8, Math.PI / 2) - 0.01;
      placeRider(run, 108.8, lat, speed);
      if (!obstacle) run.player.heading = Math.PI / 2;
    }
    let bumps = 0;
    let impactSpeed;
    let lateralTravel = 0;
    const initialLat = sim.player.lat;
    for (let i = 0; i < 5 / PHYSICS.step; i++) {
      const before = sim.player.s;
      const beforeLat = sim.player.lat;
      reference.update(PHYSICS.step, neutral, false);
      sim.update(PHYSICS.step, neutral, false);
      if (sim.events.some((event) => event.type === "bump")) {
        bumps++;
        impactSpeed = sim.player.speed;
        assert.equal(impactSpeed, reference.player.speed * 0.5);
      }
      assert.equal(sim.player.crashed, false);
      assert.equal(sim.player.remounting, false);
      assert.ok(Math.abs(sim.player.lat) <= course.fenceLimit);
      lateralTravel = Math.max(lateralTravel, Math.abs(sim.player.lat - initialLat));
      assert.ok(Math.abs(sim.player.lat - beforeLat) <= PHYSICS.collision.deflectionSpeed * PHYSICS.step + 0.015);
      assert.ok(sim.player.s <= before + (PHYSICS.speed.maximum + 0.1) * PHYSICS.step);
      if (obstacle) assert.equal(withinObstacle(obstacle, sim.worldOf(sim.player).position, 0), false);
    }
    assert.equal(bumps, 1, `${kind} at ${speed} m/s, offset ${offset}`);
    assert.ok(lateralTravel > 0.1, kind);
    assert.ok(sim.player.s > 112 && sim.player.speed > impactSpeed, kind);
  }
});

test("central obstacles on banked and wide zone roads do not accumulate speed against the face", () => {
  const demo = new RaceCourse(ZONE_DEBUG_COURSE);
  for (const [station, kind, speed] of [[105, "hay", 8], [198.72, "barrier", 14],
    [485, "barrier", 25], [668, "log", 18]]) {
    const definition = { ...ZONE_DEBUG_COURSE, ramp: null, boosts: [], obstacles: [] };
    const reference = start(new RaceCourse(definition));
    const course = new RaceCourse({ ...definition, obstacles: [[kind, station / demo.length, 0]] });
    const obstacle = course.obstacles[0];
    const sim = start(course);
    for (const run of [sim, reference]) placeRider(run, obstacle.s - 2, 0, speed);
    const label = `${kind} at ${station} m and ${speed} m/s`;
    let impacts = 0;
    let stalled = 0;
    let impactSpeed = 0;
    let before = sim.worldOf(sim.player).position;
    for (let i = 0; i < 240 && sim.player.s < obstacle.s + 3; i++) {
      if (impacts === 0) reference.update(PHYSICS.step, neutral, false);
      sim.update(PHYSICS.step, neutral, false);
      const current = sim.worldOf(sim.player).position;
      if (sim.events.some(event => event.type === "bump")) {
        impacts++;
        impactSpeed = sim.player.speed;
        assert.equal(impactSpeed, reference.player.speed * 0.5, label);
      } else if (impacts > 0 && sim.player.speed > 4 && current.distanceTo(before) < 0.0005) {
        stalled++;
      } else {
        stalled = 0;
      }
      assert.ok(stalled < 3, label);
      assert.equal(withinObstacle(obstacle, current, 0), false, label);
      assert.equal(sim.player.crashed, false, label);
      assert.ok(current.distanceTo(before) <= (PHYSICS.speed.maximum + 1) * PHYSICS.step, label);
      before = current;
    }
    assert.equal(impacts, 1, label);
    assert.ok(sim.player.s >= obstacle.s + 3 && sim.player.speed > impactSpeed, label);
  }
});

test("deflection chooses the open side between a roadside obstacle and a fence", () => {
  const course = cleanCourse();
  const obstacle = addObstacle(course, "hay", 110, course.fenceLimit - 0.45);
  const sim = start(course);
  placeRider(sim, 108.8, course.fenceLimit - 0.25, 15);
  const events = advance(sim, 3);
  assert.equal(events.filter((event) => event.type === "bump").length, 1);
  assert.equal(events.some((event) => event.type === "crash"), false);
  assert.ok(sim.player.s > obstacle.s + 2 && sim.player.lat < obstacle.lat);
});

test("deflection clears a narrow pocket between an obstacle and the fence", () => {
  const course = cleanCourse();
  const obstacle = addObstacle(course, "hay", 110, course.fenceLimit - 0.94);
  const sim = start(course);
  placeRider(sim, obstacle.s, course.fenceLimit - 0.057, 7);
  sim.player.heading = -0.09;

  let bumps = 0;
  for (let i = 0; i < 3 / PHYSICS.step; i++) {
    sim.update(PHYSICS.step, neutral, false);
    bumps += sim.events.filter((event) => event.type === "bump").length;
    assert.equal(withinObstacle(obstacle, sim.worldOf(sim.player).position, 0), false);
    assert.ok(Math.abs(sim.player.lat) <= course.fenceLimit);
  }
  assert.equal(bumps, 1);
  assert.ok(sim.player.s > obstacle.s + 2 && sim.player.lat < obstacle.lat);
});

test("separate encounters each charge a single speed penalty", () => {
  const course = cleanCourse();
  const first = addObstacle(course, "cone", 100, 0);
  const second = addObstacle(course, "cone", 104, -0.84);
  const sim = start(course);
  placeRider(sim, 98.8, 0, 12);
  const events = advance(sim, 3);
  assert.equal(events.filter((event) => event.type === "bump").length, 2);
  assert.ok(sim.player.nearMisses.has(first) && sim.player.nearMisses.has(second));
  assert.ok(sim.player.s > second.s + 2);
});

test("a rider starting inside a cone is separated on the next physics step", () => {
  const course = cleanCourse();
  const cone = addObstacle(course, "cone", 100, 0);
  const sim = start(course);
  placeRider(sim, cone.s - 0.1, cone.lat, 0);
  assert.equal(withinObstacle(cone, sim.worldOf(sim.player).position, 0), true);
  sim.update(PHYSICS.step, neutral, false);
  assert.equal(withinObstacle(cone, sim.worldOf(sim.player).position, 0), false);
  assert.equal(sim.player.crashed, false);
});


test("pad, near miss, and slipstream benefits use the same physical speed cap", () => {
  const course = cleanCourse();
  addObstacle(course, "cone", 110, 0);
  course.boosts.push({ s: 125, lat: 1, halfWidth: 0.6, halfLength: 2.5 });
  const sim = start(course, false);
  placeRider(sim, 108, 1, 22);
  const leader = sim.racers[1];
  Object.assign(leader, { s: 114, lat: 1, speed: 22, push: 0, y: course.groundHeight(114, 1) });
  sim.update(PHYSICS.step, neutral, false);
  assert.equal(sim.player.drafting, true);
  const events = advance(sim, 2, neutral);
  assert.equal(events.filter((e) => e.id === "hero" && e.type === "nearMiss").length, 1);
  assert.equal(events.filter((e) => e.id === "hero" && e.type === "boost").length, 1);
  assert.ok(sim.player.speed <= PHYSICS.speed.maximum);
});

test("finish order uses substep crossings and remains locked while riders coast", () => {
  const sim = start(cleanCourse(), false);
  placeRider(sim, sim.course.finishS - 0.15, 0, 24);
  Object.assign(sim.racers[1], { s: sim.course.finishS - 0.08, lat: 2, speed: 18, push: 0 });
  sim.update(PHYSICS.step, neutral, false);
  assert.equal(sim.player.place, 2);
  assert.ok(sim.player.finishTime > sim.racers[1].finishTime);
  const time = sim.player.finishTime;
  const { speed, s } = sim.player;
  advance(sim, PHYSICS.finish.sequenceSeconds + 0.2);
  assert.equal(sim.player.finishTime, time);
  assert.equal(sim.player.place, 2);
  assert.ok(sim.player.s > s && sim.player.speed < speed);
  sim.reset();
  assert.equal(sim.time, 0);
  assert.equal(sim.player.finished, false);
  assert.equal(sim.player.speed, 0);
  assert.equal(sim.player.nearMisses.size, 0);
});

test("rivals exchange positions and all finish an Alpine run", () => {
  const sim = start(new RaceCourse(alpine), false);
  const places = new Set();
  let rivalMistake = false;
  for (let i = 0; i < 90 * 60 && !sim.racers.every((racer) => racer.finished); i++) {
    sim.update(1 / 60, neutral, true);
    places.add(sim.rank().map((racer) => racer.id).join());
    rivalMistake ||= sim.racers.some((racer) => !racer.isPlayer && racer.mistakeUntil > sim.time);
  }
  assert.ok(places.size > 2);
  assert.ok(rivalMistake);
  assert.ok(sim.racers.every((racer) => racer.finished));
});

test("Alpine obstacle avoidance allows a clean steering-only run through all six pads", () => {
  const sim = start(new RaceCourse(alpine));
  let pads = 0;
  for (let i = 0; i < 60 * 60 && !sim.player.finished; i++) {
    const p = sim.player;
    const course = sim.course;
    const pad = course.boosts.find((b) => b.s + p.speed * 0.16 > p.s && b.s - p.s < 22);
    const obstacle = course.obstacles.find((o) => o.s + o.halfLength + PHYSICS.collision.riderHalfLength + 1 > p.s && o.s - p.s < 20 && Math.abs(o.lat) < 1.4);
    const ramp = p.s > course.rampStart - 28 && p.s < course.rampEnd + 4;
    let target = pad?.lat ?? (ramp ? 3 : obstacle ? (obstacle.lat < 0 ? 2 : -2) : 0);
    if (obstacle && pad && Math.abs(pad.lat - obstacle.lat) < 1.6) target = pad.lat > obstacle.lat ? 2.5 : -2.5;
    const steer = steerToward(sim, target, Math.max(3, p.speed * 0.23));
    sim.update(1 / 60, { steer }, false);
    pads += sim.events.filter((e) => e.type === "boost").length;
    assert.ok(!sim.events.some((e) => e.type === "crash" || e.type === "bump"));
  }
  assert.equal(pads, 6);
  assert.ok(sim.player.finished && sim.player.finishTime <= RACE_RULES.stars.threeSeconds,
    "finish time: " + sim.player.finishTime.toFixed(3));
});

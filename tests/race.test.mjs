import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { createServer } from "vite";
import { AnimationMixer, Box3, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, PropertyBinding, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { BENCHMARK_RIVALS, COLLECTIBLES, PHYSICS, POWER_UPS, RACE_RULES } = await vite.ssrLoadModule("/src/config/gameplay.ts");
const { ALPINE_ART, speedCueRatio } = await vite.ssrLoadModule("/src/config/rendering.ts");
const { PLAYABLE_LEVEL } = await vite.ssrLoadModule("/src/content/levels.ts");
const { DEVELOPMENT_CAMPAIGN } = await vite.ssrLoadModule("/src/content/campaignTest.ts");
const { campaignProgress, nextCampaignLevel } = await vite.ssrLoadModule("/src/race/progression.ts");
const { raceRewards } = await vite.ssrLoadModule("/src/race/rewards.ts");
const { claimRewardedAd, settleRace } = await vite.ssrLoadModule("/src/persistence/campaign.ts");
const { debugRewardedAds, unavailableRewardedAds } = await vite.ssrLoadModule("/src/app/rewardedAds.ts");
const { ROAD_DEBUG_COURSE, ZONE_DEBUG_COURSE, zoneDebugCourse } = await vite.ssrLoadModule("/src/content/roadDebug.ts");
const { referenceFlight, inspectGap, landingFrame } = await vite.ssrLoadModule("/src/race/stages.ts");
const { compileEnvironmentZones } = await vite.ssrLoadModule("/src/content/environments.ts");
const { RaceCourse } = await vite.ssrLoadModule("/src/race/course.ts");
const { RaceSim } = await vite.ssrLoadModule("/src/race/race.ts");
const { RaceHud } = await vite.ssrLoadModule("/src/race/hud.ts");
const { starsForPlace } = await vite.ssrLoadModule("/src/race/scoring.ts");
const { makeObstacle, sweepObstacle, withinObstacle } = await vite.ssrLoadModule("/src/race/obstacles.ts");
const { debugPlayerBoard, debugRaceSpeedLimit, debugResultsPlace } = await vite.ssrLoadModule("/src/app/debug.ts");
const { Game } = await vite.ssrLoadModule("/src/app/game.ts");
const { homeStateFromSave } = await vite.ssrLoadModule("/src/home/home.ts");
const { renderRaceReadiness, swipeBoardDirection } = await vite.ssrLoadModule("/src/home/garage.ts");
const { changeSpeedBoosterQuantity, defaultSave, loadSave, newAttemptId, withSaveLock, writeSave } = await vite.ssrLoadModule("/src/persistence/save.ts");
const { equippedBoard, purchaseRequirements, transactEquipment } = await vite.ssrLoadModule("/src/persistence/equipment.ts");
const { poseAttractedCoin } = await vite.ssrLoadModule("/src/rendering/effects.ts");
const { makeAlpineRoad, makeAlpineFences } = await vite.ssrLoadModule("/src/rendering/alpineRoad.ts");
const { makeAlpineTerrain, makeAlpineScenery, makeAlpineMountains } = await vite.ssrLoadModule("/src/rendering/alpineScenery.ts");
const { RiderView } = await vite.ssrLoadModule("/src/rendering/rider.ts");
const { RIDER_CLIPS, selectRiderClip, selectTrick, trickPose } = await vite.ssrLoadModule("/src/rendering/riderAnimation.ts");
const { loadGltf, cloneScene } = await vite.ssrLoadModule("/src/rendering/assets.ts");
const { RaceWorld } = await vite.ssrLoadModule("/src/rendering/world.ts");
const { RaceCamera } = await vite.ssrLoadModule("/src/rendering/camera.ts");
const { ResultsShot } = await vite.ssrLoadModule("/src/rendering/resultsShot.ts");
const { DEFAULT_RIVALS, PLAYER_ENTRY } = await vite.ssrLoadModule("/src/content/roster.ts");
const {
  BOARD_ATTRIBUTE_KEYS, CHARACTERS, PERFORMANCE_RATING, SKATEBOARDS, SKATEBOARD_IDS, STARTER_BOARD,
  boardRating, qualifyEquipment, resolveBoardPerformance, upgradePrice, upgradedBoard,
} = await vite.ssrLoadModule("/src/content/equipment.ts");

const neutral = { steer: 0 };
const alpine = PLAYABLE_LEVEL.course;

function cleanCourse(options = {}) {
  return new RaceCourse({
    ...alpine, spline: { ...alpine.spline, descent: 0 }, bends: [[0, 0], [0, 0]],
    obstacles: [], boosts: [], groundCoinTrails: undefined, rampCoinTrails: undefined, ...options,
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

function benchmarkSteer(sim) {
  const { course, player } = sim;
  let line = 0;
  for (const obstacle of course.obstacles) {
    const ahead = obstacle.s - player.s;
    if (ahead < -5 || ahead > 30) continue;
    const weight = Math.max(0, Math.min(1, (30 - ahead) / 18, (ahead + 5) / 4));
    const margin = Math.max(0, obstacle.halfWidth + 0.95 - Math.abs(obstacle.lat));
    line += weight * margin * (obstacle.lat > 0 ? -1 : 1);
  }
  return steerToward(sim, player.push > 0 ? 0 : line, Math.max(4, player.speed * 0.26), 5.5);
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
  const zone = original.environments.zones.find(zone => zone.environment === "desert");
  const desert = original.environmentAt((zone.start + zone.end) / 2).from;
  assert.equal(custom.rocks.density, 0.5);
  assert.equal(custom.rocks.scale, desert.rocks.scale);
  assert.equal(custom.lighting.fog.near, 25);
  assert.equal(custom.lighting.fog.highFar, desert.lighting.fog.highFar);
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

test("the four routes have distinct grades, surface finishes and paint without surface physics", () => {
  const course = new RaceCourse(ZONE_DEBUG_COURSE);
  const { zones } = course.environments;
  const ranges = zones.map(zone => course.samples.filter(row => row.s >= zone.start && row.s < zone.end));
  const grades = ranges.map(rows => rows.map(row => row.tangent.y));
  assert.ok(Math.min(...grades[0]) < -0.18 && Math.min(...grades[3]) < -0.16);
  assert.ok(Math.max(...grades[2]) > 0.035 && Math.min(...grades[2]) < -0.04);
  for (const rows of ranges) {
    assert.ok(new Set(rows.map(row => row.halfWidth)).size > 10);
    assert.ok(new Set(rows.map(row => row.normal.x)).size > 10);
  }
  const bridge = course.sections.find(section => section.asset).asset;
  const road = makeAlpineRoad(course, { colorMap: null, roughnessMap: null, roadModels: new Map([[bridge.url, new Group()]]) }, false, () => 0);
  const deck = road.getObjectByName("road").children[0];
  assert.deepEqual(deck.material.map(mat => mat.name), ["alpine-asphalt", "sand", "compacted-dirt", "concrete", "gravel", "snow", "highway-asphalt"]);
  const paint = road.getObjectByName("road-markings").geometry.attributes.uv;
  const { sections } = course;
  for (let i = 0; i < paint.count; i++) {
    const s = paint.getY(i) * ALPINE_ART.road.textureMetres;
    assert.ok(sections.some(section => ["concrete", "alpine-asphalt", "highway-asphalt"].includes(section.surface)
      && s >= section.start - 0.001 && s <= section.end + 0.001));
  }
  const unchanged = start(course);
  const snow = start(new RaceCourse({ ...ZONE_DEBUG_COURSE, road: { ...ZONE_DEBUG_COURSE.road,
    sections: ZONE_DEBUG_COURSE.road.sections.map(section => ({ ...section, surface: "snow" })) } }));
  for (const sim of [snow, unchanged]) {
    placeRider(sim, 230, 0, 19);
    advance(sim, 0.5, { steer: -0.4 });
  }
  for (const key of ["s", "lat", "heading", "speed"]) assert.equal(snow.player[key], unchanged.player[key]);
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
    for (const row of course.samples) for (const side of [-1, 0, 1]) {
      const p = course.offsetPosition(row, side * row.halfWidth);
      assert.ok(terrain.height(p.x, p.z) < p.y, "terrain below deck at " + row.s);
    }
    for (let s = 0.19; s < course.length; s += 0.41) for (const side of [-1, 1]) {
      const face = course.fencePoint(s, side);
      assert.ok(terrain.height(face.x, face.z) <= face.y - ALPINE_ART.clearance.belowRoad + 0.002,
        "terrain under the shared boundary at " + s);
    }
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

test("the mountain asset clears the entire corridor, including other legs of the hairpin", async () => {
  const file = await readFile(new URL("../src/assets/alpine/mountain.glb", import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "");
  const source = new Box3().setFromObject(scene);
  const center = source.getCenter(new Vector3());
  const size = source.getSize(new Vector3());
  scene.updateMatrixWorld(true);
  let peak;
  scene.traverse(mesh => {
    if (mesh.isMesh) peak = { geometry: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
      .translate(-center.x, -source.min.y, -center.z).scale(1 / size.y, 1 / size.y, 1 / size.y), material: mesh.material };
  });
  const assets = { peak, trees: [], rocks: [], bushes: [], sign: [] };
  for (const definition of [ZONE_DEBUG_COURSE, alpine]) {
    const course = new RaceCourse(definition);
    const detail = { pineSpacing: 9, rockSpacing: 15, bushSpacing: 13 };
    const group = course.environments ? makeAlpineScenery(course, assets, detail, false, () => 0)
      : makeAlpineMountains(course, peak);
    const blocks = course.clearanceSpans(ALPINE_ART.clearance.scenerySide);
    const matrix = new Matrix4();
    const ridges = group.children.filter(child => /ridge/.test(child.name));
    assert.ok(ridges.reduce((count, mesh) => count + mesh.count, 0) >= 4);
    for (const mesh of ridges) for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const footprint = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
      footprint.min.y = -Infinity;
      footprint.max.y = Infinity;
      assert.ok(blocks.every(box => !footprint.intersectsBox(box)));
    }
  }
});

test("benchmark folds through a continuous hairpin with smooth skateboard grades", () => {
  const course = new RaceCourse(ZONE_DEBUG_COURSE);
  const hairpin = course.sections.find(section => section.id === "pass-hairpin");
  const heading = s => {
    const { tangent } = course.sample(s);
    return Math.atan2(tangent.x, tangent.z);
  };
  const turn = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  assert.ok(turn(heading(hairpin.start), heading(hairpin.end)) > 165 * Math.PI / 180);
  assert.ok(course.roadHeight(0) - course.roadHeight(hairpin.end) > 40);
  for (let i = 1; i < course.sections.length; i++) {
    const a = course.sections[i - 1], b = course.sections[i];
    const start = a.sampleAt(a.end), end = b.sampleAt(b.start);
    assert.ok(start.position.distanceTo(end.position) < 1e-8);
    assert.ok(start.tangent.distanceTo(end.tangent) < 1e-8);
    assert.equal(start.halfWidth, end.halfWidth);
    assert.ok(Math.abs(start.crossfall - end.crossfall) < 1e-9);
  }
  for (let s = 3; s < course.length - 3; s += 2) {
    for (const side of [-0.9, 0, 0.9]) {
      const lat = course.halfWidth(s) * side;
      const curvature = (course.roadHeight(s - 2, lat) - 2 * course.roadHeight(s, lat) + course.roadHeight(s + 2, lat)) / 4;
      assert.ok(-curvature * PHYSICS.speed.maximum ** 2 < PHYSICS.gravity, "crest at " + s);
    }
  }
  const sim = start(course);
  placeRider(sim, hairpin.start + 10, 0, 20);
  const initial = sim.player.heading;
  advance(sim, 0.12, neutral);
  assert.equal(sim.player.heading, initial);
  assert.ok(turn(heading(hairpin.start + 18), heading(sim.player.s)) > 0.025);
});

test("benchmark rivals finish competitively after physically contacting obstacles and the boundary", () => {
  const sim = start(new RaceCourse(ZONE_DEBUG_COURSE), false);
  const hits = { obstacle: 0, edge: 0 };
  const byRider = new Map();
  const landing = new Set();
  const steeringLoss = new Set();
  const resolve = sim.resolveContact.bind(sim);
  sim.resolveContact = (racer, obstacle, hit, ...args) => {
    const speed = racer.speed;
    const continuing = obstacle ? racer.obstacleContacts.has(obstacle) : racer.fenceContact;
    resolve(racer, obstacle, hit, ...args);
    if (racer.isPlayer) return;
    assert.equal(racer.speed, speed * (continuing ? 1 : 0.5));
    assert.ok(hit.fraction >= 0 && hit.fraction <= 1 && !racer.crashed);
    if (!continuing) {
      hits[obstacle ? "obstacle" : "edge"]++;
      byRider.set(racer.id, (byRider.get(racer.id) ?? 0) + 1);
    }
  };
  for (let i = 0; i < 90 / PHYSICS.step && !sim.racers.every(racer => racer.finished); i++) {
    const speeds = sim.racers.map(racer => racer.speed);
    sim.update(PHYSICS.step, neutral, true);
    sim.racers.forEach((racer, index) => {
      assert.equal(racer.crashed, false);
      if (racer.braking !== "none" && racer.speed < speeds[index]) steeringLoss.add(racer.id);
      if (racer.landTimer > 0) landing.add(racer.id);
      if (racer.air) assert.ok(racer.rampAir);
      const limit = sim.course.fenceLimitAt(racer.s, racer.heading, Math.sign(racer.lat));
      assert.ok(Math.abs(racer.lat) <= limit + 1e-6);
    });
  }
  const rivals = sim.racers.filter(racer => !racer.isPlayer);
  assert.ok(hits.obstacle > 0 && hits.edge > 0);
  for (const racer of rivals) {
    assert.ok(racer.finished && landing.has(racer.id),
      JSON.stringify({ id: racer.id, s: racer.s, lat: racer.lat, contacts: byRider.get(racer.id), landed: landing.has(racer.id), deflection: racer.deflection }));
  }
  assert.ok(steeringLoss.has("zip") && steeringLoss.has("girl"));
  const times = rivals.map(racer => racer.finishTime);
  assert.ok(Math.max(...times) - Math.min(...times) < 10);
  assert.ok((byRider.get("frost") ?? 0) < hits.edge + hits.obstacle);
});

for (const pads of [true, false]) test(`starter equipment wins without purchased boosters (road pads ${pads ? "on" : "off"})`, () => {
  const course = new RaceCourse(pads ? ZONE_DEBUG_COURSE : { ...ZONE_DEBUG_COURSE, boosts: [] });
  const sim = start(course, false);
  const player = sim.player;
  for (const rider of sim.racers) {
    assert.equal(rider.board, "longboard");
    assert.deepEqual(rider.performance, player.performance);
    assert.equal(rider.pushPeriod, player.pushPeriod);
    assert.equal(rider.kicks, player.kicks);
  }
  const impacts = new Map(sim.racers.map(rider => [rider.id, { obstacles: 0, boundaries: 0, rider: 0 }]));
  const resolve = sim.resolveContact.bind(sim);
  sim.resolveContact = (racer, obstacle, hit, ...args) => {
    const speed = racer.speed;
    const continuing = obstacle ? racer.obstacleContacts.has(obstacle) : racer.fenceContact;
    resolve(racer, obstacle, hit, ...args);
    assert.equal(racer.speed, speed * (continuing ? 1 : 0.5));
    if (!continuing) impacts.get(racer.id)[obstacle ? "obstacles" : "boundaries"]++;
  };
  const riderContact = sim.riderContact.bind(sim);
  sim.riderContact = (racer, side) => {
    impacts.get(racer.id).rider++;
    riderContact(racer, side);
  };
  for (let i = 0; i < 90 / PHYSICS.step && !sim.racers.every(racer => racer.finished); i++) {
    sim.update(PHYSICS.step, { steer: benchmarkSteer(sim) }, false);
    assert.equal(player.speedBooster, 0);
    if (!pads) assert.equal(player.boost, 0);
  }
  assert.ok(sim.racers.every(racer => racer.finished),
    JSON.stringify(sim.racers.map(({ id, s, lat, deflection }) => ({ id, s, lat, deflection }))));
  assert.equal(player.place, 1);
  assert.equal(impacts.get(player.id).obstacles + impacts.get(player.id).boundaries, 0);
  console.log("Benchmark replay", sim.racers.map(r => ({ id: r.id, seconds: +r.finishTime.toFixed(2), ...impacts.get(r.id) })));
});

test("equal boards and steering commands give the same drive and braking for player and rival", () => {
  const sim = start(new RaceCourse(ZONE_DEBUG_COURSE), false);
  const [player, rival] = sim.racers;
  sim.racers.splice(2);
  for (const [speed, steer, cooldown] of [[8, 0, 0], [29, 1, 0], [13, 0.2, PHYSICS.collision.cooldown]]) {
    for (const racer of [player, rival]) {
      arrangeRider(sim, racer, 196, 0, speed, 0.4);
      Object.assign(racer, { contactCooldown: cooldown, tuckAmount: 0 });
      sim.integrateSpeed(racer, PHYSICS.step, steer);
    }
    assert.equal(player.speed, rival.speed);
    assert.equal(player.heading, rival.heading);
    assert.equal(player.braking, rival.braking);
  }
});

const advancedAttributes = {
  maxNormalSpeed: 35, acceleration: 1.35, handling: 0.8, stability: 0.9, recovery: 1.24, landingControl: 1.15,
};

test("the race grid resolves character, equipment and intelligence independently", () => {
  const driving = BENCHMARK_RIVALS.aggressive;
  const run = (attributes, profile = driving) => {
    const sim = start(cleanCourse({ raceGrid: {
      seed: 2034, commonLaunch: true,
      rivals: [{ ...DEFAULT_RIVALS[0], character: "frost", board: "longboard", attributes, driving: profile }],
    } }), false);
    assert.equal(sim.racers.length, 2);
    const rival = sim.racers[1];
    sim.reset();
    assert.equal(sim.racers[1], rival);
    assert.equal(rival.character, "frost");
    assert.equal(rival.board, "longboard");
    assert.equal(rival.driving, profile);
    sim.start();
    return { sim, rival };
  };
  const starter = run();
  const tuned = run(advancedAttributes);
  const technical = run(advancedAttributes, BENCHMARK_RIVALS.technical);
  assert.deepEqual(tuned.rival.performance, advancedAttributes);
  assert.deepEqual(tuned.rival.performance, technical.rival.performance);
  assert.deepEqual(tuned.sim.player.performance, starter.sim.player.performance);
  advance(starter.sim, 1);
  advance(tuned.sim, 1);
  assert.ok(tuned.rival.speed > starter.rival.speed * 1.3);
  for (const { sim, rival } of [starter, tuned, technical]) {
    arrangeRider(sim, rival, 60, 0, 29);
    rival.nextPlan = 0;
    advance(sim, 2);
  }
  assert.ok(tuned.rival.speed > 30 && tuned.rival.speed <= 35);
  assert.notEqual(tuned.rival.speed, technical.rival.speed);
  assert.notEqual(tuned.rival.steeringCommand, technical.rival.steeringCommand);
});

test("a grid allows repeat character models and requires distinct participant IDs", () => {
  const [mia] = DEFAULT_RIVALS;
  const runnerUp = { ...mia, id: "mia-2", start: [10, 1] };
  const sim = new RaceSim(cleanCourse({ raceGrid: { rivals: [mia, runnerUp] } }));
  assert.deepEqual(sim.racers.map(racer => racer.id), ["hero", "girl", "mia-2"]);
  assert.equal(sim.racers[1].character, sim.racers[2].character);
  assert.equal(sim.placeOf("mia-2"), 1);
  for (const id of [mia.id, PLAYER_ENTRY.id, ""]) {
    const course = cleanCourse({ raceGrid: { rivals: [mia, { ...runnerUp, id }] } });
    assert.throws(() => new RaceSim(course), /Invalid or duplicate race grid ID/);
  }
});

test("six configured rivals use AI, collide with extra racers and finish after a ramp jump", () => {
  const rivals = Array.from({ length: 6 }, (_, index) => {
    const entry = DEFAULT_RIVALS[index % DEFAULT_RIVALS.length];
    return {
      ...entry,
      id: `rival-${index + 1}`,
      start: [7 + index * 3, 0],
      driving: BENCHMARK_RIVALS[entry.personality],
    };
  });
  const course = cleanCourse({ spline: { ...alpine.spline, segments: 5, stride: 26, descent: 0 }, magnets: [],
    raceGrid: { rivals, commonLaunch: true } });
  const sim = start(course, false);
  const [fifth, sixth] = sim.racers.slice(-2);
  arrangeRider(sim, fifth, 30, 0, 12);
  arrangeRider(sim, sixth, 30, 0.4, 12);
  sim.update(PHYSICS.step, neutral, false);
  for (const rider of [fifth, sixth]) {
    assert.ok(sim.events.some(event => event.id === rider.id && event.type === "bump" && event.source === "rider"));
  }
  sim.reset();
  assert.equal(sim.racers.length, 7);
  assert.equal(sim.racers[5], fifth);
  assert.equal(fifth.riderContacts.size, 0);
  sim.start();
  const phases = new Map(sim.racers.map(racer => [racer.id, new Set()]));
  for (let i = 0; i < 25 * 60 && !sim.racers.every(racer => racer.finished); i++) {
    sim.update(1 / 60, neutral, false);
    for (const racer of sim.racers) {
      if (racer.air || racer.landTimer > 0) {
        phases.get(racer.id).add(selectRiderClip(racer, sim.pushPhase(racer), null, ""));
      }
    }
  }
  for (const racer of sim.racers) {
    assert.deepEqual([...phases.get(racer.id)], ["Jump", "Air", "Land"], racer.id);
    assert.ok(racer.finished && racer.finishLocked, racer.id);
  }
  assert.ok(sim.racers.slice(1).every(racer => racer.nextPlan > 0));
  assert.deepEqual(sim.rank().map(racer => racer.place), [1, 2, 3, 4, 5, 6, 7]);
});

test("seeded rival replays log individual physical contacts, finishes and equipment", () => {
  const grid = ZONE_DEBUG_COURSE.raceGrid;
  function replay(seed, advanced = false) {
    const rivals = grid.rivals.map(rival => advanced && rival.id === "zip"
      ? { ...rival, board: "speed", attributes: advancedAttributes } : rival);
    const sim = start(new RaceCourse({ ...ZONE_DEBUG_COURSE, raceGrid: { ...grid, seed, rivals } }), false);
    const counts = new Map(rivals.map(({ id }) => [id, { obstacle: 0, boundary: 0, rider: 0 }]));
    const resolve = sim.resolveContact.bind(sim);
    sim.resolveContact = (racer, obstacle, hit, ...args) => {
      const speed = racer.speed;
      const continuing = obstacle ? racer.obstacleContacts.has(obstacle) : racer.fenceContact;
      resolve(racer, obstacle, hit, ...args);
      assert.equal(racer.speed, speed * (continuing ? 1 : 0.5));
    };
    for (let i = 0; i < 90 / PHYSICS.step && !sim.racers.every(racer => racer.finished); i++) {
      sim.update(PHYSICS.step, neutral, true);
      for (const event of sim.events) {
        if (event.type === "bump" && counts.has(event.id)) counts.get(event.id)[event.source]++;
      }
    }
    return sim.racers.slice(1).map(racer => {
      assert.ok(racer.finished && !racer.crashed, `seed ${seed}, ${racer.id} at ${racer.s}`);
      return { id: racer.id, board: racer.board, ...racer.performance, ...counts.get(racer.id), finish: +racer.finishTime.toFixed(3) };
    });
  }
  const reference = replay(811);
  assert.deepEqual(replay(811), reference);
  const alternate = replay(2034);
  const third = replay(4261);
  const advanced = replay(2034, true);
  assert.notDeepEqual(alternate, reference);
  assert.notDeepEqual(third, alternate);
  assert.notEqual(advanced[2].finish, alternate[2].finish);
  const contacts = [...reference, ...alternate, ...third, ...advanced];
  assert.ok(contacts.some(racer => racer.obstacle > 0) && contacts.some(racer => racer.boundary > 0));
  for (const [seed, variant, results] of [[811, "starter", reference], [2034, "starter", alternate],
    [4261, "starter", third], [2034, "advanced test", advanced]]) {
    console.log("Phase 4G.3 replay", JSON.stringify({ seed, variant, results }));
  }
});

test("excessive entry speed carries the aggressive rival into the outside of a banked turn", () => {
  const course = new RaceCourse({ ...ZONE_DEBUG_COURSE, obstacles: [], boosts: [] });
  const s = course.sections.find(section => section.id === "snow-shelf").start + 31;
  const { tangent } = course.sample(s);
  for (const [speed, expected] of [[19, 0], [29.8, 1]]) {
    const sim = start(course, false);
    const zip = sim.racers[3];
    sim.racers.splice(1, 2);
    Object.assign(sim.player, { s: course.finishS, finished: true, finishLocked: true });
    arrangeRider(sim, zip, s, -3, speed, Math.atan2(tangent.x, tangent.z));
    const resolve = sim.resolveContact.bind(sim);
    let contacts = 0;
    sim.resolveContact = (rider, obstacle, hit, ...args) => {
      const first = !rider.fenceContact;
      const speedBefore = rider.speed;
      resolve(rider, obstacle, hit, ...args);
      assert.equal(rider.speed, speedBefore * (first ? 0.5 : 1));
      if (first) contacts++;
    };
    advance(sim, 1.2, neutral, 120);
    assert.equal(contacts, expected);
    assert.ok(zip.s > s + 15 && !zip.crashed);
  }
});

test("rival cornering errors depend on the combination of equipment and decisions", () => {
  function boundaryHits(attributes, driving) {
    const course = new RaceCourse({
      ...ZONE_DEBUG_COURSE, obstacles: [], boosts: [],
      raceGrid: { seed: 811, rivals: [{ ...DEFAULT_RIVALS[2], attributes, driving }] },
    });
    const s = course.sections.find(section => section.id === "snow-shelf").start + 31;
    const { tangent } = course.sample(s);
    return [21, 23, 25, 27, 29].reduce((total, speed) => {
      const sim = start(course, false);
      const zip = sim.racers[1];
      sim.racers.splice(0, 1);
      arrangeRider(sim, zip, s, -2.5, speed, Math.atan2(tangent.x, tangent.z));
      return total + advance(sim, 1.2, neutral, 120)
        .filter(event => event.type === "bump" && event.source === "boundary").length;
    }, 0);
  }
  const aggressive = BENCHMARK_RIVALS.aggressive;
  const advanced = boundaryHits(advancedAttributes, aggressive);
  const betterHandling = boundaryHits({ ...advancedAttributes, handling: 1.35 }, aggressive);
  const cautious = boundaryHits(advancedAttributes, BENCHMARK_RIVALS.technical);
  assert.ok(advanced > betterHandling && advanced > cautious, JSON.stringify({ advanced, betterHandling, cautious }));
});

test("the technical rival still takes physical contact on both sides of an open wash", () => {
  const course = new RaceCourse({ ...ZONE_DEBUG_COURSE, obstacles: [], boosts: [] });
  const wash = course.sections.find(section => section.id === "dune-wash");
  const s = wash.start + 38;
  for (const side of [-1, 1]) {
    const sim = start(course, false);
    const frost = sim.racers.find(racer => racer.id === "frost");
    sim.racers.splice(0, sim.racers.length, frost);
    const { tangent } = course.sample(s);
    const heading = Math.atan2(tangent.x, tangent.z) + side * 0.9;
    arrangeRider(sim, frost, s, side * (course.fenceLimitAt(s, heading, side) - 0.02), 20, heading);
    const resolve = sim.resolveContact.bind(sim);
    let impacts = 0;
    sim.resolveContact = (racer, obstacle, hit, ...args) => {
      const first = !racer.fenceContact;
      const speed = racer.speed;
      resolve(racer, obstacle, hit, ...args);
      assert.equal(obstacle, undefined);
      assert.equal(racer.speed, speed * (first ? 0.5 : 1));
      if (first) impacts++;
    };
    for (let i = 0; i < 160 && frost.s < s + 7; i++) sim.update(PHYSICS.step, neutral, false);
    assert.equal(impacts, 1);
    assert.ok(frost.s >= s + 7 && !frost.fenceContact && !frost.crashed);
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

test("the unified debug rival query configures spaced independent riders and isolates results", t => {
  const location = { search: "" };
  const stored = '{"coins":700,"inventory":{"speedBoosters":2}}';
  const writes = [];
  for (const [key, value] of Object.entries({
    location,
    window: { setTimeout() {} },
    localStorage: { getItem: key => key === "downhill-legends-race-v1" ? stored : null, setItem: (...args) => writes.push(args) },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  for (const count of [0, 3, 5, 10]) {
    location.search = `?debug=1&course=zones&rivals=${count}&maxSpeed=40`;
    const game = new Game({});
    const { sim, course } = game;
    assert.equal(sim.racers.length, count + 1);
    assert.equal(sim.maxRaceSpeed, 40 / 3.6);
    assert.equal(new Set(sim.racers.map(racer => racer.id)).size, count + 1);
    assert.equal(new Set(sim.racers.map(racer => racer.riderContacts)).size, count + 1);
    if (count > 3) assert.ok(new Set(sim.racers.map(racer => racer.character)).size < sim.racers.length);
    for (const [index, racer] of sim.racers.entries()) {
      assert.ok(Math.abs(racer.lat) < course.fenceLimitAt(racer.s));
      for (const other of sim.racers.slice(index + 1)) {
        assert.ok(Math.hypot(racer.s - other.s, racer.lat - other.lat) > 2 * PHYSICS.collision.riderRadius);
      }
    }
    sim.start();
    assert.ok(!advance(sim, 1).some(event => event.type === "bump"));
    Object.assign(sim.player, { finished: true, place: 1, finishTime: 75, finishElapsed: PHYSICS.finish.sequenceSeconds });
    sim.coins = 2;
    game.checkEnd();
    assert.equal(game.mode, "win");
    assert.equal(game.save.coins, 0);
    assert.equal(game.save.inventory.speedBoosters, 0);
  }
  assert.deepEqual(writes, []);
  for (const suffix of ["", "&rivals=", "&rivals=-1", "&rivals=3.5", "&rivals=abc", "&rivals=999999999"]) {
    location.search = `?debug=1&course=zones${suffix}`;
    assert.equal(new Game({}).course.definition, ZONE_DEBUG_COURSE);
  }
  location.search = "?course=zones&rivals=10";
  assert.equal(new Game({}).course.definition, alpine);
  location.search = "?debug=1&course=road&rivals=10";
  assert.equal(new Game({}).course.definition, ROAD_DEBUG_COURSE);
});

test("cinematic stage definitions validate ordered joins, landing geometry and clearance", () => {
  const definition = zoneDebugCourse(0, true);
  const course = new RaceCourse(definition);
  assert.deepEqual(course.layout.spans.map(stage => stage.id), ["alpine", "snow", "desert", "countryside"]);
  assert.equal(course.gaps.length, 2);
  const [desert, farm] = course.layout.spans.slice(2);
  assert.equal(desert.end, farm.start);
  assert.ok(course.sample(farm.start - 0.01).position.distanceTo(course.sample(farm.start + 0.01).position) < 0.03);
  assert.equal(course.layout.spans.reduce((total, s) => total + s.end - s.start, 0)
    + course.gaps.reduce((total, gap) => total + gap.end - gap.start, 0), course.length);
  const terrain = makeAlpineTerrain(course, 140, false);
  const bridge = course.sections.find(section => section.asset).asset;
  const assets = { colorMap: null, roughnessMap: null, roadModels: new Map([[bridge.url, new Group()]]) };
  const deck = makeAlpineRoad(course, assets, false, terrain.height).getObjectByName("road");
  deck.updateMatrixWorld(true);
  for (const gap of course.gaps) {
    assert.equal(course.sample(gap.start).position.distanceTo(gap.takeoff.position), 0);
    assert.ok(gap.takeoff.position.y > gap.destination.position.y);
    const mid = course.worldPosition((gap.start + gap.end) / 2, 0, 12);
    assert.equal(new Raycaster(mid, new Vector3(0, -1, 0)).intersectObject(deck, true).length, 0);
    const report = inspectGap(gap);
    for (const speed of [20, 26, 35]) {
      const flight = referenceFlight(gap, speed);
      assert.ok(flight.viable && flight.clearance > 0.5);
      assert.ok(flight.duration >= 2 && flight.duration <= 3);
      for (let t = 0; t <= flight.duration; t += 0.015) {
        const p = flight.at(t);
        assert.ok(terrain.height(p.x, p.z) < p.y - 0.2);
      }
    }
    assert.ok(report.minimum > 0 && report.minimum <= 20);
    assert.equal(referenceFlight(gap, 5).viable, false);
  }
  for (const change of [{ to: "desert" }, { forward: 140 }, { landing: { length: 2.1, halfWidth: 0.7 } },
    { gravity: -1 }, { checkpoint: { back: 13, delay: 0.4 } }]) {
    const [first, ...remaining] = definition.stages.connections;
    assert.throws(() => new RaceCourse({ ...definition,
      stages: { ...definition.stages, connections: [{ ...first, ...change }, ...remaining] } }), /connection order|Invalid jump|Unsupported approach/);
  }
  const [original, ...rest] = definition.stages.connections;
  const edited = new RaceCourse({ ...definition, stages: { ...definition.stages, connections: [{
    ...original, ramp: { ...original.ramp, halfWidth: 4.8, height: 0.4, bank: 4, direction: 0.025 },
  }, ...rest] } });
  const gap = edited.gaps[0];
  assert.equal(gap.takeoff.halfWidth, 4.8);
  assert.ok(Math.abs(gap.takeoff.crossfall - Math.tan(Math.PI / 45)) < 1e-6);
  assert.ok(Math.abs(gap.takeoff.position.y - edited.sample(gap.rampStart).position.y - 0.4) < 1e-6);
  assert.ok(Math.abs(gap.forward.angleTo(course.gaps[0].forward) - 0.025) < 1e-6);
});

test("cinematic jumps integrate world momentum, air control, landing surface and checkpoint retry", () => {
  const sim = start(new RaceCourse(zoneDebugCourse(0, true)), false);
  const { player, course } = sim;
  const [gap] = course.gaps;
  for (const magnet of course.magnets) magnet.taken = true;
  const center = course.coins.filter(coin => coin.airborne && coin.lat === 0 && coin.s > gap.start && coin.s < gap.end);
  assert.equal(center.length, 8);
  placeRider(sim, gap.start - 0.02, 0, 26);
  sim.update(PHYSICS.step, neutral, false);
  assert.ok(player.gapFlight);
  assert.equal(player.nextGap, 0);
  const previous = sim.worldOf(player).position;
  const before = player.s;
  advance(sim, 0.3);
  assert.ok(player.s > before && player.s < gap.end && player.y > previous.y);
  assert.ok(sim.worldOf(player).position.distanceTo(previous) < 8);
  while (player.gapFlight) sim.update(PHYSICS.step, neutral, false);
  assert.equal(player.nextGap, 1);
  assert.ok(player.landTimer > 0 && player.landingImpact > 0);
  assert.ok(Math.abs(landingFrame(gap, sim.worldOf(player).position).height) < 1e-5);
  assert.ok(center.every(coin => coin.taken));
  const coins = sim.coins;
  const time = sim.time;
  const next = course.gaps[1];
  placeRider(sim, next.start - 0.015, 0, 5);
  sim.update(PHYSICS.step, neutral, false);
  const yaw = player.heading;
  advance(sim, 0.25, { steer: 1 });
  assert.ok(player.gapFlight && player.heading !== yaw && Math.abs(player.heading - yaw) < 0.1);
  while (player.gapFlight) sim.update(PHYSICS.step, neutral, false);
  assert.ok(player.crashed && player.s === next.checkpoint && player.nextGap === 1);
  assert.ok(sim.time > time && sim.coins >= coins && center.every(coin => coin.taken));
  for (let i = 0; i < 12 / PHYSICS.step && player.nextGap < 2; i++) sim.update(PHYSICS.step, neutral, false);
  assert.equal(player.nextGap, 2, "the checkpoint supports a fresh neutral starter-board attempt");
  assert.equal(player.finished, false);
});

test("cinematic landing accepts the configured range edges and retry cannot reclaim airborne coins", () => {
  for (const speed of [20, 35]) {
    const definition = zoneDebugCourse(0, true);
    const sim = start(new RaceCourse({ ...definition, raceGrid: {
      ...definition.raceGrid, player: { board: "longboard", attributes: { maxNormalSpeed: 35 } },
    } }), false);
    for (const [index, gap] of sim.course.gaps.entries()) {
      placeRider(sim, gap.start - 0.01, 0, speed);
      sim.update(PHYSICS.step, neutral, false);
      assert.ok(sim.player.gapFlight);
      advance(sim, 3.2);
      assert.equal(sim.player.nextGap, index + 1, `entry ${speed} m/s at ${gap.definition.from}`);
    }
  }
  const sim = start(new RaceCourse(zoneDebugCourse(0, true)), false);
  const gap = sim.course.gaps[0];
  const openingCoin = sim.course.coins.find(coin => coin.airborne && coin.lat === 0 && coin.s === gap.start + 6);
  const claims = [];
  const claim = sim.claimCoin.bind(sim);
  sim.claimCoin = (racer, coin, ...args) => {
    claims.push(coin);
    return claim(racer, coin, ...args);
  };
  for (const magnet of sim.course.magnets) magnet.taken = true;
  placeRider(sim, gap.start - 0.02, 0, 26);
  for (let i = 0; i < 4 / PHYSICS.step && !sim.player.crashed; i++) sim.update(PHYSICS.step, { steer: 1 }, false);
  assert.ok(sim.player.crashed && openingCoin.taken && sim.player.nextGap === 0);
  for (let i = 0; i < 12 / PHYSICS.step && sim.player.nextGap === 0; i++) sim.update(PHYSICS.step, neutral, false);
  assert.equal(sim.player.nextGap, 1);
  assert.equal(claims.filter(coin => coin === openingCoin).length, 1);
});

test("cinematic benchmark completes both jumps for the full seeded field", () => {
  for (const count of [3, 10]) {
    const sim = start(new RaceCourse(zoneDebugCourse(count, true)), false);
    const trials = new Map(sim.racers.map(racer => [racer.id, { starts: [], liftoff: null, flights: [], misses: 0 }]));
    for (let i = 0; i < 150 * 60 && !sim.racers.every(racer => racer.finished); i++) {
      sim.update(1 / 60, neutral, true);
      for (const event of sim.events) {
        const trial = trials.get(event.id);
        if (event.type === "gapTakeoff") {
          trial.liftoff = sim.time;
          trial.starts.push(+sim.racers.find(r => r.id === event.id).speed.toFixed(2));
        } else if (event.type === "land" && trial.liftoff !== null) {
          trial.flights.push(+(sim.time - trial.liftoff).toFixed(2));
          trial.liftoff = null;
        } else if (event.type === "gapMiss") {
          trial.misses++;
          trial.liftoff = null;
        }
      }
      if (sim.racers.some(racer => racer.gapFlight)) {
        assert.deepEqual(sim.rank().map(racer => racer.place), sim.racers.map((_, index) => index + 1));
      }
    }
    const results = sim.racers.map(racer => ({ id: racer.id, time: +racer.finishTime.toFixed(2),
      completed: racer.nextGap, s: +racer.s.toFixed(1), ...trials.get(racer.id) }));
    console.log("Cinematic benchmark", count, JSON.stringify(results));
    assert.ok(sim.racers.every(racer => racer.finished && racer.nextGap === 2), JSON.stringify(results));
  }
});

test("advanced ramp meshes and collision heights share tilt, direction and boundaries", () => {
  const definition = zoneDebugCourse(0, true);
  const course = new RaceCourse(definition);
  const mesh = RaceWorld.prototype.makeRamp.call({ course, quality: { low: true } });
  mesh.updateMatrixWorld(true);
  for (const ramp of course.ramps.filter(r => r.advanced)) {
    const { advanced } = ramp;
    const deck = mesh.getObjectByName(advanced.id);
    const s = ramp.end - 0.2;
    const center = course.rampCenter(ramp, s);
    assert.equal(Math.sign(center - advanced.lateral), Math.sign(advanced.direction));
    const sides = [-1, 1].map(offset => {
      const lat = center + offset;
      const point = course.worldPosition(s, lat, 6);
      const hit = new Raycaster(point, new Vector3(0, -1, 0)).intersectObject(deck)[0];
      assert.ok(hit);
      assert.ok(Math.abs(hit.point.y - course.groundHeight(s, lat) - (ALPINE_ART.road.height + 0.002 - 0.07)) < 0.012);
      return hit.point.y - course.roadHeight(s, lat);
    });
    assert.equal(Math.sign(sides[1] - sides[0]), Math.sign(advanced.tilt));
    assert.equal(course.rampLift(s, center + advanced.halfWidth + 0.1), 0);
  }
  assert.throws(() => new RaceCourse({ ...definition, advancedRamps: [
    { ...definition.advancedRamps[0], launchAngle: 1.2 },
  ] }), /Invalid advanced ramp/);
});

test("advanced ramps choose directional stunts for players and rivals, with an airtime fallback", () => {
  const results = [];
  for (const [index, expected] of [[0, "BodyRollLeft"], [1, "BodyRollRight"]]) {
    for (const [speed, rival] of [[25, false], [25, true], [10, false]]) {
      const course = new RaceCourse(zoneDebugCourse(rival ? 1 : 0, true));
      const sim = start(course, false);
      const racer = sim.racers[rival ? 1 : 0];
      const ramp = course.ramps.filter(r => r.advanced)[index];
      racer.nextGap = course.gaps.filter(g => g.end < ramp.start).length;
      const manualApproach = speed === 25 && !rival;
      const approach = ramp.end - (manualApproach ? 5 : 0.12);
      arrangeRider(sim, racer, approach, manualApproach ? 0 : course.rampCenter(ramp, approach), speed);
      if (rival) {
        racer.nextPlan = 0;
        racer.lineBias = 0;
      }
      sim.alignForStart(racer);
      const initialHeading = racer.heading;
      for (let i = 0; i < 60 && !racer.air; i++) sim.update(PHYSICS.step, neutral, false);
      assert.ok(racer.air && racer.connectedRamp === ramp);
      const stunt = trickPose(racer);
      if (speed > 10) {
        assert.equal(stunt.name, expected, JSON.stringify({ ramp: ramp.advanced.id, rival, speed, budget: racer.stuntBudget }));
        assert.ok(Math.abs(racer.heading - initialHeading) < 0.04);
      } else {
        assert.equal(stunt.bodyRoll, 0);
        assert.ok(racer.stuntBudget < ramp.advanced.minAirtime);
      }
      let peaked = 0;
      while (racer.air && racer.flightTime < 3) {
        const pose = trickPose(racer);
        peaked = Math.max(peaked, Math.abs(pose.bodyRoll));
        if (pose.bodyRoll && Math.abs(pose.bodyRoll) < 2 * Math.PI - 0.01) {
          assert.ok(racer.y - course.groundHeight(racer.s, racer.lat) > 0.58);
        }
        sim.update(PHYSICS.step, neutral, false);
      }
      if (speed > 10) assert.equal(peaked, 2 * Math.PI);
      assert.ok(!racer.air && racer.landTimer > 0 && racer.speed > 0 && !racer.crashed);
      assert.ok(Math.abs(racer.y - course.groundHeight(racer.s, racer.lat)) < 1e-6);
      if (!rival && speed > 10) {
        const rampCoins = course.coins.filter(coin => coin.airborne && coin.s > ramp.end && coin.s < ramp.end + ramp.advanced.landing.length);
        assert.ok(rampCoins.length >= 8 && rampCoins.some(coin => coin.taken));
        assert.ok(course.magnets.some(pickup => pickup.airborne && pickup.s > ramp.end && pickup.s < ramp.end + 20 && pickup.taken));
      }
      results.push({ ramp: ramp.advanced.id, rider: rival ? "rival" : "player", speed, trick: stunt.name,
        seconds: +racer.flightTime.toFixed(3) });
    }
  }
  console.log("Advanced ramp replay", JSON.stringify(results));
});

test("cinematic flight contacts use world separation and charge one encounter loss", () => {
  const kicks = [];
  for (const upgrade of [0, SKATEBOARDS.longboard.upgrades.stability.maxTier]) {
    const sim = start(new RaceCourse(zoneDebugCourse(1, true)), false, upgradedBoard(STARTER_BOARD, { stability: upgrade }));
    const [a, b] = sim.racers;
    const [gap] = sim.course.gaps;
    for (const [i, racer] of sim.racers.entries()) {
      arrangeRider(sim, racer, gap.start - 0.05, i === 0 ? -1 : 1, 26);
      sim.alignForStart(racer);
    }
    advance(sim, 0.15, neutral, 120);
    assert.ok(a.gapFlight && b.gapFlight);
    b.gapFlight.position.copy(a.gapFlight.position).addScaledVector(gap.takeoff.normal, 0.6);
    const retention = 1 - PHYSICS.collision.riderLoss / a.performance.stability;
    const attenuatedVelocity = a.gapFlight.velocity.clone().multiplyScalar(retention);
    sim.update(PHYSICS.step, neutral, false);
    assert.equal(sim.events.filter(event => event.type === "bump").length, 2);
    assert.ok(a.gapFlight.position.distanceTo(b.gapFlight.position) >= 2 * PHYSICS.collision.riderRadius - 1e-6);
    const kick = a.gapFlight.velocity.clone().sub(attenuatedVelocity);
    kicks.push(Math.hypot(kick.x, kick.z));
    sim.update(PHYSICS.step, neutral, false);
    assert.equal(sim.events.filter(event => event.type === "bump").length, 0);
  }
  assert.ok(kicks[1] < kicks[0] * 0.9);
});

test("cinematic trick eligibility chooses a permitted grab without changing ordinary ramp flips", () => {
  assert.equal(selectTrick(2.5, 0, ["Indy", "Melon"]), "Indy");
  assert.equal(selectTrick(2.5, -0.2, ["Indy", "Melon"]), "Melon");
  assert.equal(selectTrick(2.5, 0.2, ["Melon"]), "Melon");
  assert.equal(selectTrick(2.5, -0.2, ["Ollie"]), "Ollie");
  assert.equal(selectTrick(0.7, 0, ["Indy"]), "Ollie");
  assert.equal(selectTrick(1.14, 0.2), "Kickflip");
  assert.equal(selectTrick(1.14, -0.2), "Heelflip");
});

test("cinematic route is opt-in and guards speed caps below its approach range", t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  const location = { search: "?debug=1&course=zones&stages=1&rivals=5&maxSpeed=40" };
  Object.defineProperty(globalThis, "location", { configurable: true, value: location });
  t.after(() => previous ? Object.defineProperty(globalThis, "location", previous) : delete globalThis.location);
  const staged = new Game({});
  assert.equal(staged.sim.racers.length, 6);
  assert.equal(staged.course.gaps.length, 2);
  assert.equal(staged.sim.maxRaceSpeed, undefined);
  location.search = "?debug=1&course=zones&stages=1&maxSpeed=90";
  assert.equal(new Game({}).sim.maxRaceSpeed, 25);
  location.search = "?course=zones&stages=1";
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
  assert.equal(debugRaceSpeedLimit(new URLSearchParams("debug=1&maxSpeed=126")), PHYSICS.speed.maximumBoardSpeed);
  for (const invalid of ["", "-1", "NaN", "Infinity", "127"]) {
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

const rampCases = [
  [11, 0, "Ollie"], [21, 1.25, "Indy"], [21, -1.25, "Melon"],
  [27, 0.4, "Kickflip"], [27, -0.4, "Heelflip"],
];

test("a real ramp crossing locks a suitable trick and leaves time for touchdown", () => {
  const course = new RaceCourse(ZONE_DEBUG_COURSE);
  for (const [speed, offset, expected] of rampCases) {
    const sim = start(course);
    placeRider(sim, course.rampEnd - 6, offset, speed);
    let observed = false;
    for (let i = 0; i < 300; i++) {
      sim.update(PHYSICS.step, neutral, false);
      const pose = trickPose(sim.player);
      if (sim.player.air) {
        observed = true;
        assert.equal(pose.name, expected);
        if (sim.player.flightTime >= sim.player.flightBudget * 0.85) {
          assert.equal(pose.release + pose.grabWeight + pose.tuck, 0);
        }
      } else if (observed) {
        assert.equal(pose, undefined);
        assert.ok(sim.player.landTimer > 0 && sim.player.flightTime >= sim.player.flightBudget);
        break;
      }
    }
    assert.ok(observed && !sim.player.air);
  }
});

test("all four production rider GLBs bind, animate and maintain deck and road contact", async t => {
  const stagedCourse = new RaceCourse(zoneDebugCourse(0, true));
  const [cinematicGap] = stagedCourse.gaps;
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

  for (const { id, character } of [PLAYER_ENTRY, ...DEFAULT_RIVALS]) {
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
    if (id === PLAYER_ENTRY.id) {
      for (const level of DEVELOPMENT_CAMPAIGN.levels.slice(0, 3)) {
        const resultsCourse = new RaceCourse(level.course);
        for (const place of [1, 2, 3, 4]) {
          const reducedMotion = place === 2;
          const shot = new ResultsShot(resultsCourse, view, place, reducedMotion);
          const frame = { width: 320, height: 568, top: 86, opening: 140 };
          assert.equal(view.currentName, place < 3 ? "Celebrate" : "Idle");
          assert.equal(view.face, place < 4 ? "Excited" : "Disappointed");
          assert.ok(shot.station > resultsCourse.finishS && shot.station < resultsCourse.length);
          for (let step = 0; step <= 60; step++) {
            shot.update(1 / 30, frame);
            if (step % 8 !== 0) continue;
            shot.camera.updateMatrixWorld(true);
            view.root.updateMatrixWorld(true);
            for (const mesh of view.root.getObjectsByProperty("isSkinnedMesh", true)) mesh.skeleton.update();
            const { min, max } = new Box3().setFromObject(view.root, true);
            for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
              const point = new Vector3(x, y, z).project(shot.camera);
              const screenY = (1 - point.y) * frame.height / 2;
              assert.ok(Math.abs(point.x) < 1 && screenY >= frame.top && screenY <= frame.top + frame.opening,
                `${level.name} results place ${place}, sample ${step}, y=${screenY}`);
            }
          }
          const ground = resultsCourse.projectPosition(shot.station, shot.camera.position);
          assert.ok(shot.camera.position.y - resultsCourse.groundHeight(ground.s, ground.lat) >= 1.5);
        }
      }
      view.resetPose();
      view.root.rotation.y = 0;
      view.root.position.set(0, 0, 0);
    }
    const { player } = new RaceSim(debugRoad);
    const frame = (phase = -1, heightAt = () => 0, prepare = 0) => {
      const contact = view.driveRace(player, phase, null, 1 / 60, prepare);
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

    const hips = view.root.getObjectByName("Hips");
    const standing = hips.getWorldPosition(new Vector3()).y;
    for (let i = 0; i < 12; i++) frame(-1, undefined, (i + 1) / 12);
    assert.ok(hips.getWorldPosition(new Vector3()).y < standing - 0.03, id + " loads the approach");
    assert.ok(Math.abs(view.footGaps().leftGap) < 0.018 && Math.abs(view.footGaps().rightGap) < 0.018, id);

    for (const [clip, state, frames] of [
      ["Jump", { air: true, jumpTimer: PHYSICS.jump.animationSeconds }, 9],
      ["Air", { jumpTimer: 0 }, 24],
      ["Land", { air: false, landTimer: PHYSICS.jump.landSeconds, landingImpact: 0.9 }, 22],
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
    Object.assign(player, { landTimer: 0, steer: 0, tuck: true });
    for (let i = 0; i < 24; i++) frame();
    assert.equal(view.stance().local.clip, "Tuck", id);

    for (const [speed, offset, expected] of rampCases) {
      view.resetPose();
      const duration = speed === 11 ? 0.77 : speed === 21 ? 1.01 : 1.14;
      Object.assign(player, { speed, air: true, rampAir: true, takeoffLat: offset, flightBudget: duration });
      const board = view.root.getObjectByName("Skateboard");
      const rollSign = expected === "Kickflip" ? 1 : expected === "Heelflip" ? -1 : 0;
      for (const t of [0, 0.1, 0.2, 0.3, 0.37, 0.45, 0.49, 0.55, 0.62, 0.68, 0.75, 0.85, 0.97]) {
        player.flightTime = duration * t;
        player.jumpTimer = Math.max(0, PHYSICS.jump.animationSeconds - player.flightTime);
        frame();
        const gaps = view.footGaps();
        const label = id + " " + expected + " at " + t;
        assert.equal(view.trick.name, expected, label);
        if (rollSign && t >= 0.3 && t <= 0.68) {
          assert.ok(Math.min(gaps.leftGap, gaps.rightGap) > 0.12, label);
          assert.ok(board.position.y - gaps.deck * (1 - Math.cos(board.rotation.z)) < -0.09, label);
        } else if (!rollSign || t >= 0.85 || t < 0.14) {
          assert.ok(Math.max(Math.abs(gaps.leftGap), Math.abs(gaps.rightGap)) < 0.018, label);
        }
        if (t === 0.49 || t >= 0.85) {
          assert.ok(Math.abs(board.rotation.z - rollSign * Math.PI * (t === 0.49 ? 1 : 2)) < 1e-6, label);
          assert.equal(view.boardRoot.rotation.z, 0);
          assert.equal(view.root.getObjectByName("Deck").parent, board);
          assert.equal(view.root.getObjectByName("Wheel_FL").parent, board);
          assert.ok(hips.getWorldPosition(new Vector3()).y > 0.3, label);
        }
        if (["Indy", "Melon"].includes(expected) && t >= 0.45 && t <= 0.55) {
          const rear = expected === "Indy";
          const hand = view.root.getObjectByName(rear ? "Middle2R" : "Middle2L");
          const contact = board.worldToLocal(hand.getWorldPosition(new Vector3()));
          assert.ok(contact.distanceTo(new Vector3(rear ? -0.125 : 0.125, gaps.deck, 0)) < 0.012, label);
        }
      }
      Object.assign(player, { air: false, rampAir: false, landTimer: PHYSICS.jump.landSeconds });
      frame();
      assert.equal(board.rotation.z, 0);
      assert.equal(view.trick, undefined);
      assert.ok(Math.abs(view.footGaps().leftGap) < 0.018);
    }
    for (const [offset, expected] of [[0.4, "Indy"], [-0.4, "Melon"]]) {
      view.resetPose();
      const flight = referenceFlight(cinematicGap, 26, offset);
      const board = view.root.getObjectByName("Skateboard");
      const hand = view.root.getObjectByName(expected === "Indy" ? "Middle2R" : "Middle2L");
      const free = view.root.getObjectByName(expected === "Indy" ? "Middle2L" : "Middle2R");
      Object.assign(player, { flightBudget: flight.duration, takeoffLat: offset, air: true, rampAir: true, landTimer: 0, speed: 26 });
      for (const t of [0.1, 0.4, 0.75, 1.1, 1.5, flight.duration - 0.35, flight.duration - 0.2]) {
        const position = flight.at(t);
        const velocity = flight.at(t + 0.001).sub(position).multiplyScalar(1000);
        Object.assign(player, { flightTime: t, jumpTimer: Math.max(0, PHYSICS.jump.animationSeconds - t),
          gapFlight: { gap: cinematicGap, position, velocity } });
        frame();
        const label = `${id} cinematic ${expected} at ${t}`;
        assert.equal(view.trick.name, expected, label);
        assert.equal(board.rotation.z, 0, label);
        if (t >= 0.75 && t <= 1.5) {
          const gaps = view.footGaps();
          const contact = new Vector3(expected === "Indy" ? -0.125 : 0.125, gaps.deck, 0);
          assert.equal(view.trick.grabWeight, 1, label);
          assert.ok(board.worldToLocal(hand.getWorldPosition(new Vector3())).distanceTo(contact) < 0.012, label);
          assert.ok(board.worldToLocal(free.getWorldPosition(new Vector3())).distanceTo(contact) > 0.15, label);
          assert.ok(Math.max(Math.abs(gaps.leftGap), Math.abs(gaps.rightGap)) < 0.018, label);
        }
        if (t > flight.duration - 0.25) assert.equal(view.trick.grabWeight, 0, label);
      }
      Object.assign(player, { gapFlight: undefined, air: false, rampAir: false, landTimer: PHYSICS.jump.landSeconds, landingImpact: 0.95 });
      frame();
      assert.equal(view.stance().local.clip, "Land");
      assert.ok(Math.abs(view.footGaps().leftGap) < 0.018);
    }
    for (const ramp of stagedCourse.ramps.filter(r => r.advanced)) {
      const expected = ramp.advanced.tricks[0];
      view.resetPose();
      const assembly = view.root.getObjectByName("AerialAssembly");
      const deck = view.root.getObjectByName("Skateboard");
      assert.equal(view.boardRoot.parent, assembly);
      assert.equal(deck.parent, view.rider.parent);
      Object.assign(player, { flightBudget: 1.45, stuntBudget: 1.45, connectedRamp: ramp,
        speed: 25, air: true, rampAir: true, landTimer: 0, steer: 0 });
      const yaw = view.root.rotation.y;
      for (const progress of [0.05, 0.25, 0.43, 0.6, 0.8, 0.99]) {
        player.flightTime = progress * player.flightBudget;
        player.jumpTimer = Math.max(0, PHYSICS.jump.animationSeconds - player.flightTime);
        frame();
        assert.equal(view.trick.name, expected);
        assert.equal(view.root.rotation.y, yaw);
        assert.equal(deck.rotation.z, 0);
        assert.ok(Math.abs(view.footGaps().leftGap) < 0.018 && Math.abs(view.footGaps().rightGap) < 0.018);
        if (progress === 0.43) assert.ok(Math.abs(Math.abs(assembly.rotation.z) - Math.PI) < 1e-6);
        if (progress >= 0.8) assert.equal(assembly.rotation.z, 0);
      }
      Object.assign(player, { air: false, rampAir: false, connectedRamp: undefined, landTimer: PHYSICS.jump.landSeconds });
      frame();
      assert.equal(assembly.rotation.z, 0);
      assert.equal(view.stance().local.clip, "Land");
    }
    Object.assign(player, { landTimer: 0, speed: 20 });

    // Inspect posed skin at rail height, including the extended hands in Tuck.
    for (const side of [-1, 1]) for (const [clip, yaw] of [["Tuck", 0], ["CarveLeft", 0.55], ["CarveRight", 1.15]]) {
      view.resetPose();
      const gap = PHYSICS.collision.fenceHalfWidth * Math.cos(yaw) + PHYSICS.collision.fenceHalfLength * Math.sin(yaw)
        + PHYSICS.collision.skin;
      view.root.rotation.y = side * yaw;
      view.play(clip, 0);
      view.setSteerVisual(side, true, null, false, 0, { forward: -0.12, side: -side * 0.18 }, 25, new Vector3(side * gap, 0, 0));
      view.update(0.16, 25);
      view.root.updateMatrixWorld(true);
      const point = new Vector3();
      for (const mesh of view.root.getObjectsByProperty("isSkinnedMesh", true)) {
        mesh.skeleton.update();
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
          mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
          if (point.y < 1.14) assert.ok(point.x * side < gap, id + " " + clip + " " + mesh.name);
        }
      }
    }
    view.resetPose();
    view.root.rotation.y = 0;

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

test("the HUD shows position, participant count and positional stars in the race and results", t => {
  equipmentStorage(t);
  window.matchMedia = () => ({ matches: true });
  const controls = {
    addEventListener() {}, focus() { document.activeElement = this; }, setAttribute(name, value) { this[name] = value; },
    classList: { add() {}, remove() {}, toggle() {} },
  };
  const fields = new Map();
  const resultsFields = new Map();
  const fieldFor = (map, selector) => {
    if (!map.has(selector)) map.set(selector, { ...controls, innerHTML: "", textContent: "" });
    return map.get(selector);
  };
  const root = {
    innerHTML: "",
    querySelector(selector) {
      if (selector === ".road-readout") return null;
      const field = fieldFor(fields, selector);
      field.querySelector = child => fieldFor(resultsFields, child);
      return field;
    },
  };
  const hud = new RaceHud(root, { onPause() {}, onSpeedBooster() {}, onRetry() {}, onHome() {} }, 24);
  const racer = new RaceSim(cleanCourse()).player;
  for (const [place, suffix, stars] of [
    [1, "st", 3], [2, "nd", 2], [3, "rd", 1], [4, "th", 0], [5, "th", 0],
    [11, "th", 0], [12, "th", 0], [13, "th", 0], [21, "st", 0], [22, "nd", 0], [23, "rd", 0],
  ]) {
    hud.update(62.5, place, 7, racer);
    assert.equal(fields.get("#race-place").textContent, `${place}${suffix}/24`);
    assert.equal(fields.get("#position-rating").textContent, `${stars}★`);
  }
  assert.equal(fields.get("#race-timer").textContent, "1:02.50");
  for (const [speed, display] of [[26.9, "97"], [30, "108"], [34.15, "123"]]) {
    racer.speed = speed;
    hud.update(62.5, 1, 7, racer);
    assert.equal(fields.get("#race-speed").textContent, display);
  }
  assert.doesNotMatch(root.innerHTML, /star-pill|0:52|1:00|1:30/);
  const overlay = fields.get("#race-overlay");
  hud.showResult({ levelNumber: 9, place: 3, field: 24, seconds: 62.5, stars: 1, best: false, adCoins: 0,
    rewards: raceRewards(PLAYABLE_LEVEL.rewards, 3, 8, false, false) });
  assert.match(overlay.innerHTML, /3rd Place/);
  assert.match(overlay.innerHTML, /of 24 riders/);
  assert.match(overlay.innerHTML, /Level 9 Complete/);
  assert.match(overlay.innerHTML, /1 of 3 stars/);
  assert.equal(resultsFields.get("[data-result-ad]").hidden, false);
  assert.equal(resultsFields.get("[data-result-ad]").disabled, true);
  assert.equal(resultsFields.get("[data-result-best]").hidden, true);
  hud.hideOverlay();
  const lost = { levelNumber: 9, place: 21, field: 24, seconds: 59.5, stars: 0, best: true, adCoins: 0,
    rewards: raceRewards(PLAYABLE_LEVEL.rewards, 21, 3, false, false) };
  const onAd = () => {};
  hud.showResult({ ...lost, onAd, adOffer: 3 });
  assert.match(overlay.innerHTML, /Race Lost/);
  assert.match(overlay.innerHTML, /21st <span>of 24/);
  assert.match(overlay.innerHTML, /0 of 3 stars/);
  assert.match(overlay.innerHTML, /0:59\.50/);
  assert.equal(resultsFields.get("[data-result-best]").hidden, false);
  assert.match(resultsFields.get("[data-result-breakdown]").innerHTML, /Coins collected[\s\S]*?\+3/);
  assert.equal(resultsFields.get("[data-result-ad-title]").textContent, "2× Coins");
  assert.equal(resultsFields.get("[data-result-ad-detail]").textContent, "Optional ad · +3");
  const heading = overlay.innerHTML;
  hud.showResult({ ...lost, adOffer: 3, adPending: true });
  assert.equal(resultsFields.get("[data-result-ad]").onclick, null);
  assert.equal(resultsFields.get("[data-result-ad]")["aria-disabled"], "true");
  hud.showResult({ ...lost, adCoins: 3 });
  assert.equal(overlay.innerHTML, heading, "reward updates keep the mounted result and its animations");
  assert.equal(resultsFields.get("[data-result-ad]").hidden, false);
  assert.equal(resultsFields.get("[data-result-ad]").disabled, true);
  assert.equal(resultsFields.get("[data-result-counter]").textContent, "+6");

  hud.hideOverlay();
  window.matchMedia = () => ({ matches: false });
  const pendingFrames = new Map();
  let frameId = 0;
  for (const [name, implementation] of Object.entries({
    requestAnimationFrame(callback) { pendingFrames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame(id) { pendingFrames.delete(id); },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value: implementation });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  hud.showResult({ ...lost, onAd, adOffer: 3 });
  const counter = resultsFields.get("[data-result-counter]");
  assert.equal(counter.textContent, "+0");
  const tick = time => {
    const [id, callback] = pendingFrames.entries().next().value;
    pendingFrames.delete(id);
    callback(time);
  };
  tick(performance.now() + 200);
  assert.ok(Number(counter.textContent) > 0 && Number(counter.textContent) < 3);
  tick(performance.now() + 2000);
  assert.equal(counter.textContent, "+3");
  hud.showResult({ ...lost, adCoins: 3 });
  assert.equal(counter.textContent, "+3");
  assert.equal(resultsFields.get("[data-result-coin-total]").textContent, "6");
  hud.hideOverlay();
  assert.equal(pendingFrames.size, 0);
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
  const stations = [210, 450, 570, 825, 904, 1070, 1190];
  for (const [definition, station] of [[alpine, 48], [ROAD_DEBUG_COURSE, 195], ...stations.map(s => [ZONE_DEBUG_COURSE, s])]) {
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

test("rapidly narrowing banked bends clear both rails, including the nose before the width knot", () => {
  const definition = {
    ...ROAD_DEBUG_COURSE, obstacles: [],
    road: { origin: [0, 30, 0], initial: { halfWidth: 8, grade: -0.17, bank: 9 }, sections: [{
      id: "merge", length: 80, surface: "concrete", controls: [24, [6, 52], [17, 78]],
      profile: [
        { at: 0.375, halfWidth: 8, grade: -0.17, bank: 9 },
        { at: 0.45, halfWidth: 3, grade: -0.1, bank: -8 },
        { at: 1, halfWidth: 3, grade: -0.03, bank: 0 },
      ],
    }] },
  };
  const course = new RaceCourse(definition);
  for (const side of [-1, 1]) {
    const sim = start(course);
    const reference = start(new RaceCourse({ ...definition, fenceClearance: 10 }));
    for (const run of [sim, reference]) placeRider(run, 29, side * 7.4, 29);
    let bumps = 0;
    for (let i = 0; i < 360 && sim.player.s < 51; i++) {
      if (!bumps) reference.update(PHYSICS.step, neutral, false);
      sim.update(PHYSICS.step, neutral, false);
      const { s, heading, speed } = sim.player;
      if (sim.events.some(event => event.type === "bump")) {
        assert.equal(speed, reference.player.speed * 0.5);
        bumps++;
      }
      const { position } = sim.worldOf(sim.player);
      for (const x of [-0.28, 0.28]) for (const z of [-0.5, 0.5]) {
        const point = new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 1, 0), heading).add(position);
        const corner = course.projectPosition(s, point);
        assert.ok(Math.abs(corner.lat) < course.fenceInnerEdge(corner.s));
      }
      assert.ok(!sim.player.crashed && speed > 0);
    }
    assert.equal(bumps, 1);
    assert.ok(sim.player.s >= 51 && !sim.player.fenceContact);
  }
});

test("the imported bridge rail face shares the collider edge on both sides at every tested width", async () => {
  const file = await readFile(new URL("../src/assets/alpine/bridge-rail.glb", import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "");
  const asset = ROAD_DEBUG_COURSE.road.sections.find(section => section.id === "highway-bridge").asset;
  const assets = { colorMap: null, roughnessMap: null, roadModels: new Map([[asset.url, scene]]) };
  const demo = new RaceCourse(ZONE_DEBUG_COURSE);
  const fences = makeAlpineFences(demo, assets, false);
  fences.add(makeAlpineRoad(demo, assets, false, () => 0).getObjectByName("farm-bridge"));
  fences.updateMatrixWorld(true);
  const bridge = demo.sections.find(section => section.asset);
  for (const s of [bridge.start + 0.002, bridge.start + 20.32, bridge.start + 40.67, bridge.end - 0.002]) {
    for (const side of [-1, 1]) {
      const face = demo.fencePoint(s, side);
      const across = demo.sample(s).normal.multiplyScalar(side);
      const origin = face.clone().addScaledVector(across, -0.5);
      origin.y += 0.69;
      const hit = new Raycaster(origin, across, 0, 1).intersectObject(fences, true)[0];
      assert.ok(hit && Math.abs(hit.distance - 0.5) < 0.001, "rail face at " + s + " side " + side);
    }
  }
  const offsets = { metal: 0.68, stone: 0.34, rock: 0.35, terrain: 0.1, snowbank: 0.32, invisible: 0.12 };
  const tested = new Set();
  for (const section of demo.sections) {
    if (section.asset) continue;
    for (const t of [0.0001, 0.23, 0.7, 0.9999]) for (const side of [-1, 1]) {
      const s = section.start + (section.end - section.start) * t;
      const kind = demo.boundaryAt(s, side);
      tested.add(kind);
      const face = demo.fencePoint(s, side);
      const across = demo.sample(s).normal.multiplyScalar(side);
      const origin = face.clone().addScaledVector(across, -0.5);
      origin.y += offsets[kind];
      const hit = new Raycaster(origin, across, 0, 0.55).intersectObject(fences, true)[0];
      if (kind === "invisible") assert.equal(hit, undefined);
      else assert.ok(hit && Math.abs(hit.distance - 0.5) < 0.001, kind + " at " + s);
      assert.ok(Number.isFinite(demo.sweepFence(s, s, origin, across.x, across.z,
        Math.atan2(across.x, across.z), side)), kind + " collision at " + s);
    }
  }
  assert.deepEqual([...tested].sort(), Object.keys(offsets).sort());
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
  assert.deepEqual(reloaded.levels[9], { stars: 3, bestTime: 44, status: "completed" });
});

test("production retries keep the highest rating and the fastest finish independently across reloads", async t => {
  const key = "downhill-legends-race-v1";
  const level = String(PLAYABLE_LEVEL.id);
  const saved = new Map([[key, JSON.stringify({
    coins: 4321, levels: { [level]: { stars: 0, bestTime: null, status: "current" } },
    inventory: { speedBoosters: 2 },
  })]]);
  for (const [name, value] of Object.entries({
    location: { search: "" },
    window: { setTimeout() {} },
    document: { body: { classList: { add() {} } }, getElementById: () => null },
    localStorage: { getItem: name => saved.get(name), setItem: (name, value) => saved.set(name, value) },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  assert.equal(homeStateFromSave(loadSave()).totalStars, 0);
  const game = new Game({});
  game.resize = () => {};
  let finish;
  game.hud = {
    hideOverlay() {}, setHudVisible() {}, showCountdown() {}, updatePowerUps() {},
    showResult: view => { finish = view; },
  };
  const { finish: base, perStar, perPickup } = RACE_RULES.reward;
  let coins = 4321;
  let status = "current";
  for (const [place, time, stars, best, savedStars, savedTime] of [
    [4, 70, 0, true, 0, 70],
    [2, 79, 2, false, 2, 70],
    [1, 95, 3, false, 3, 70],
    [3, 61, 1, true, 3, 61],
    [4, 65, 0, false, 3, 61],
  ]) {
    await game.beginRace();
    assert.equal(game.sim.player.finished, false);
    Object.assign(game.sim.player, { finished: true, place, finishTime: time, finishElapsed: PHYSICS.finish.sequenceSeconds });
    game.sim.coins = 2;
    game.checkEnd();
    const gained = (stars ? base + stars * perStar : 0) + 2 * perPickup;
    assert.equal(finish.stars, stars);
    assert.equal(finish.place, place);
    assert.equal(finish.seconds, time);
    assert.equal(finish.best, best);
    assert.equal(finish.rewards.total, gained);
    assert.equal(game.mode, stars > 0 ? "win" : "lost");
    game.checkEnd();
    if (stars) status = "completed";
    coins += gained;
    const progress = loadSave();
    assert.deepEqual(progress.levels[level], { stars: savedStars, bestTime: savedTime, status });
    assert.equal(progress.coins, coins);
    assert.equal(progress.inventory.speedBoosters, 2);
  }
  assert.equal(homeStateFromSave(loadSave()).totalStars, 3);
});

test("magnet moves coins during a speed boost and stops acquiring targets on expiry", () => {
  const length = cleanCourse().length;
  const course = cleanCourse({
    magnets: [[0.05, 0]],
    groundCoinTrails: [
      { start: 0.05 + 8 / length, end: 0.05 + 9.5 / length, spacing: 1, offsets: [0.53] },
      { start: 0.05 + 20 / length, end: 0.05 + 21 / length, spacing: 6, offsets: [-0.53] },
    ],
  });
  const sim = start(course);
  const s = course.magnets[0].s;
  const [coin, secondCoin, laterCoin] = course.coins;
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
  const flight = { origin: new Vector3(), position: new Vector3(), progress: 0, initialDistance: 8, side: 1, rightX: 1, rightZ: 0 };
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
  flight.rightX = 0;
  flight.rightZ = -1;
  flight.progress = 0.5;
  flight.position.set(4, 0, 0);
  poseAttractedCoin(mesh, flight);
  assert.ok(mesh.position.z < 0 && mesh.position.y > 0, "the sweep rotates with the travel frame");
});

test("benchmark coin trails cover the course and clear terrain, rails and obstacles", () => {
  for (const definition of [alpine, ZONE_DEBUG_COURSE]) {
    const course = new RaceCourse(definition);
    const ground = course.coins.filter(coin => !coin.airborne);
    const air = course.coins.filter(coin => coin.airborne);
    assert.ok(ground.length >= 280 && ground.length <= 530, ground.length);
    assert.ok(air.length >= 24 && air.length <= 30, air.length);
    assert.ok(course.magnets.some(magnet => magnet.airborne));
    for (const coin of ground) {
      assert.ok(Math.abs(coin.position.y - course.groundHeight(coin.s, coin.lat) - COLLECTIBLES.coinHeight) < 1e-7);
    }
    for (const coin of course.coins) {
      assert.ok(Math.abs(coin.lat) + COLLECTIBLES.coinRadius < Math.min(course.halfWidth(coin.s), course.fenceInnerEdge(coin.s)));
      assert.ok(!course.obstacles.some(obstacle => withinObstacle(obstacle, coin.position, COLLECTIBLES.coinRadius)));
    }
    const rows = definition.groundCoinTrails;
    const coinsIn = index => ground.filter(coin => coin.s >= rows[index].start * course.length && coin.s < rows[index].end * course.length);
    assert.ok(coinsIn(0).every(coin => Math.abs(coin.lat) < 1e-8), "straight centre trail");
    assert.ok(coinsIn(1).some(coin => coin.lat > 1) && coinsIn(1).some(coin => coin.lat < -1), "curved trail");
    const staggered = coinsIn(3).sort((a, b) => a.s - b.s);
    assert.ok(staggered[0].lat < 0 && staggered[1].lat > 0 && staggered[1].s > staggered[0].s, "staggered rows");
    assert.ok(coinsIn(4).some(coin => coin.lat < 0 && ground.some(other => other.s === coin.s && other.lat > 0)), "parallel rows");
  }
});

test("a neutral ramp approach reaches the centre air trail at normal speed without a magnet", () => {
  for (const definition of [alpine, ZONE_DEBUG_COURSE]) {
    const course = new RaceCourse({ ...definition, magnets: [], rampCoinTrails: { ...definition.rampCoinTrails, magnet: undefined } });
    const firstAir = course.coins.find(coin => coin.airborne);
    const ground = start(course);
    placeRider(ground, firstAir.s, firstAir.lat, 0);
    advance(ground, 0.15);
    assert.equal(firstAir.taken, false, "ground passage cannot claim the elevated coin");
    const sim = start(course);
    placeRider(sim, course.rampEnd - 6, 0, 21);
    const coins = advance(sim, 2).filter(event => event.type === "coin" && event.airborne);
    assert.ok(coins.length >= 4, "coins reached on the authored approach: " + coins.length);
    assert.ok(coins.every(event => !event.attracted));
  }
});

test("the unified ramp magnet activates in flight and claims ground and air coins once", () => {
  const course = new RaceCourse(ZONE_DEBUG_COURSE);
  const sim = start(course);
  const magnet = course.magnets.find(pickup => pickup.airborne);
  placeRider(sim, course.rampStart - 6, 0, 21);
  let airActivation = false;
  const coins = [];
  for (let frame = 0; frame < 140; frame++) {
    sim.update(PHYSICS.step * 2, neutral, false);
    if (!airActivation && magnet.taken) {
      assert.ok(sim.events.some(event => event.type === "magnet"));
      assert.ok(sim.player.air);
      airActivation = true;
      assert.equal(sim.activateSpeedBooster(1, () => true), true);
    }
    coins.push(...sim.events.filter(event => event.type === "coin"));
  }
  assert.ok(airActivation && magnet.taken);
  assert.ok(sim.player.magnet > 0 && sim.player.speedBooster > 0);
  assert.ok(coins.some(event => event.airborne && event.attracted));
  assert.ok(coins.some(event => !event.airborne && event.attracted));
  assert.equal(sim.coins, coins.length);
  assert.equal(sim.coins, course.coins.filter(coin => coin.taken).length);
  sim.reset();
  assert.equal(sim.coins, 0);
  assert.ok(course.coins.every(coin => !coin.taken && !coin.attraction) && !magnet.taken);
});

test("the chase camera eases flight framing in and out without changing ground framing", () => {
  const camera = new RaceCamera();
  const pose = { position: new Vector3(), tangent: new Vector3(0, 0, 1), bank: 0 };
  const right = new Vector3(1, 0, 0);
  const player = { speed: 21, air: false, boost: 0, finished: false };
  const track = frames => {
    for (let i = 0; i < frames; i++) camera.track(pose, right, player, 1 / 60);
  };
  camera.snap(pose);
  track(150);
  const groundHeight = camera.camera.position.y;
  player.air = true;
  track(1);
  assert.ok(camera.camera.position.y > groundHeight && camera.camera.position.y - groundHeight < 0.02);
  track(90);
  const airborneHeight = camera.camera.position.y;
  assert.ok(airborneHeight > groundHeight + 0.4);
  player.air = false;
  track(1);
  assert.ok(camera.camera.position.y < airborneHeight && airborneHeight - camera.camera.position.y < 0.02);
  track(150);
  assert.ok(Math.abs(camera.camera.position.y - groundHeight) < 0.001);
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
  assert.equal(speed.player.speed, SKATEBOARDS.speed.base.maxNormalSpeed + PHYSICS.speed.minimumTrackBoostHeadroom);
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
  for (const [station, kind, speed] of [[105, "hay", 8], [210, "barrier", 14],
    [904, "barrier", 25], [1070, "log", 18]]) {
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

test("player and every AI board contact the same direct, edge and rotated tip sweeps", () => {
  const rivals = DEFAULT_RIVALS.map(entry => ({ ...entry, board: "longboard", attributes: { maxNormalSpeed: 35 } }));
  for (const entry of [PLAYER_ENTRY, ...rivals]) {
    for (const [label, s, lat, heading, speed, expected] of [
      ["direct", 108.95, 0, 0, 25, 1],
      ["edge", 109.02, 0.73, 0, 34.9, 1],
      ["rotated tip", 109.78, 1.105, -0.42, 34.9, 1],
      ["clear ground gap", 110, 1.3, -0.42, 34.9, 0],
      ["clear in flight", 108.95, 0, 0, 25, 0],
    ]) {
      const course = cleanCourse({ ramp: null, raceGrid: { rivals, player: { board: "longboard", attributes: { maxNormalSpeed: 35 } } } });
      const obstacle = addObstacle(course, "hay", 110, 0);
      const sim = start(course, false);
      const racer = sim.racers.find(rider => rider.id === entry.id);
      sim.racers.splice(0, sim.racers.length, racer);
      arrangeRider(sim, racer, s, lat, speed, heading);
      if (label === "clear in flight") Object.assign(racer, { air: true, rampAir: true, y: racer.y + 2, vy: 0 });
      const resolve = sim.resolveContact.bind(sim);
      let verified = 0;
      sim.resolveContact = (rider, solid, hit, ...args) => {
        const before = rider.speed;
        const continuing = rider.obstacleContacts.has(solid);
        assert.equal(solid, obstacle);
        if (label === "rotated tip" && !continuing) {
          assert.equal(sweepObstacle(solid, args[2], args[3]), null, "the old aligned hull misses the tip");
        }
        resolve(rider, solid, hit, ...args);
        assert.equal(rider.speed, before * (continuing ? 1 : 0.5));
        if (!continuing) verified++;
      };
      let bumps = 0;
      for (let i = 0; i < (expected ? 240 : 1); i++) {
        const previous = racer.lat;
        sim.update(PHYSICS.step, neutral, false);
        bumps += sim.events.filter(event => event.type === "bump" && event.source === "obstacle").length;
        assert.ok(!withinObstacle(obstacle, sim.worldOf(racer).position, 0, racer.heading), `${entry.id} ${label}`);
        assert.ok(!racer.crashed && !racer.remounting);
        assert.ok(Math.abs(racer.lat - previous) < 0.31);
        if (racer.s > obstacle.s + 3) break;
      }
      assert.equal(verified, expected, `${entry.id} ${label}`);
      assert.equal(bumps, expected, `${entry.id} ${label}`);
      if (expected) assert.ok(racer.s > obstacle.s + 3, `${entry.id} ${label} should clear`);
    }
  }
});

test("finished riders still sweep for physical obstacle contact while coasting", () => {
  const course = cleanCourse({ ramp: null });
  const obstacle = addObstacle(course, "hay", course.finishS + 2, 0);
  const sim = start(course, false);
  const rival = sim.racers[1];
  sim.racers.splice(0, sim.racers.length, rival);
  arrangeRider(sim, rival, course.finishS - 0.1, 0, 22);
  const events = advance(sim, 1, neutral, 120);
  assert.ok(rival.finished);
  assert.equal(events.filter(event => event.type === "bump" && event.source === "obstacle").length, 1);
  assert.ok(!withinObstacle(obstacle, sim.worldOf(rival).position, 0, rival.heading));
});

test("deflection chooses the open side between a roadside obstacle and a fence", () => {
  const course = cleanCourse();
  const obstacle = addObstacle(course, "hay", 110, course.fenceLimit - 0.45);
  const sim = start(course);
  placeRider(sim, 108.8, course.fenceLimit - 0.25, 15);
  const events = advance(sim, 3);
  assert.equal(events.filter((event) => event.type === "bump").length, 1);
  assert.equal(events.some((event) => event.type === "crash"), false);
  assert.ok(sim.player.s > obstacle.s + 2 && sim.player.lat < obstacle.lat,
    JSON.stringify({ s: sim.player.s, lat: sim.player.lat, deflection: sim.player.deflection }));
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

test("equipment speed gains survive road pads while a purchased booster respects the normal cap", () => {
  const board = STARTER_BOARD;
  const maxSpeed = SKATEBOARDS[board].upgrades.maxNormalSpeed.maxTier;
  const results = [upgradedBoard(board), upgradedBoard(board, { maxNormalSpeed: maxSpeed })].map(setup => {
    const course = cleanCourse({ ramp: null });
    course.boosts.push({ s: 110, lat: 0, halfWidth: 1.5, halfLength: 2.5 });
    const sim = start(course, true, setup);
    placeRider(sim, 100, 0, 22);
    const events = advance(sim, 3.5, neutral, 120);
    assert.ok(events.some(event => event.type === "boost"));
    const padPeak = sim.player.speed;
    const { maxNormalSpeed } = sim.player.performance;
    sim.player.boost = PHYSICS.step;
    sim.update(PHYSICS.step, neutral, false);
    assert.ok(sim.player.speed < padPeak && sim.player.speed > maxNormalSpeed);
    sim.reset();
    sim.start();
    placeRider(sim, 165, 0, 18);
    assert.equal(sim.activateSpeedBooster(1, () => true), true);
    advance(sim, 1);
    assert.equal(sim.player.speed, maxNormalSpeed);
    return { padPeak, normalCap: maxNormalSpeed };
  });
  const [stock, maxed] = results;
  assert.equal(stock.padPeak, PHYSICS.speed.maximum);
  assert.ok(maxed.padPeak - stock.padPeak >= 4 && maxed.padPeak <= PHYSICS.speed.maximumBoardSpeed);
  assert.ok(maxed.normalCap - stock.normalCap >= 4 && maxed.normalCap < maxed.padPeak);
  assert.equal(speedCueRatio(stock.padPeak), 1);
  assert.ok(speedCueRatio(maxed.padPeak) > 1);
  assert.equal(speedCueRatio(99), speedCueRatio(PHYSICS.speed.maximumBoardSpeed));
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

test("substep finish position gives the same rating across different field sizes", () => {
  for (const [count, playerPlace, expectedStars] of [
    [1, 1, 3], [2, 2, 2], [3, 3, 1], [4, 4, 0],
    [7, 1, 3], [7, 2, 2], [7, 3, 1], [7, 5, 0], [7, 7, 0],
  ]) {
    const rivals = Array.from({ length: count - 1 }, (_, index) => ({
      ...DEFAULT_RIVALS[0], id: `rival-${index + 1}`, start: [6 + index * 2, 0],
    }));
    const course = cleanCourse({ roadHalf: 8, fenceOffset: 8.4, raceGrid: { rivals } });
    const sim = start(course, false);
    const expected = sim.racers.slice(1).reverse();
    expected.splice(playerPlace - 1, 0, sim.player);
    const initialOrder = sim.rank();
    expected.forEach((racer, index) => {
      arrangeRider(sim, racer, course.finishS - (index + 1) * 0.02, (racer.grid - count / 2) * 1.6, 24);
    });
    sim.update(PHYSICS.step, neutral, false);
    const field = `place ${playerPlace} of ${count}`;
    assert.deepEqual(sim.rank(), expected, field);
    assert.equal(sim.player.place, playerPlace, field);
    assert.equal(starsForPlace(sim.player.place), expectedStars, field);
    assert.ok(sim.racers.every(racer => racer.finishLocked), field);
    advance(sim, 0.2);
    assert.deepEqual(sim.rank(), expected, field);
    sim.reset();
    assert.deepEqual(sim.rank(), initialOrder, field);
    assert.ok(sim.racers.every(racer => !racer.finished && !racer.finishLocked), field);
  }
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
  // Keep the clean replay's timing benchmark independent of the race rating.
  assert.ok(sim.player.finished && sim.player.finishTime <= 52,
    "finish time: " + sim.player.finishTime.toFixed(3));
});

const productionSaveKey = "downhill-legends-race-v1";

function equipmentStorage(t, seed = {}) {
  const stored = new Map(Object.entries(seed));
  const writes = [];
  const location = { search: "" };
  let queue = Promise.resolve();
  const storage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => { stored.set(key, value); writes.push(key); },
  };
  for (const [key, value] of Object.entries({
    location,
    window: {
      setTimeout() {},
      navigator: { locks: { request: (_slot, action) => {
        const result = queue.then(action);
        queue = result.catch(() => {});
        return result;
      } } },
    },
    document: { body: { classList: { add() {}, remove() {} } }, getElementById: () => null },
    localStorage: storage,
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  return { stored, writes, storage, location };
}

const upgrade = (attribute, expectedTier, board = STARTER_BOARD, slot = "production") =>
  transactEquipment(slot, { kind: "upgrade", board, attribute, expectedTier });

test("garage distinguishes a quick horizontal swipe from rotation and vertical drags", () => {
  assert.equal(swipeBoardDirection(-66, 8, 180, 375), 1);
  assert.equal(swipeBoardDirection(66, -8, 180, 375), -1);
  assert.equal(swipeBoardDirection(66, 54, 180, 375), 0);
  assert.equal(swipeBoardDirection(66, 8, 470, 375), 0);
  assert.equal(swipeBoardDirection(18, 5, 75, 375), 0);
});

test("garage readiness displays an actionable progress meter for the same soft and hard rules", t => {
  const fakeElement = () => ({
    children: [], classList: { toggle() {} }, setAttribute() {},
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: fakeElement } });
  t.after(() => previous ? Object.defineProperty(globalThis, "document", previous) : delete globalThis.document);
  const host = fakeElement();
  renderRaceReadiness(host, qualifyEquipment(400, { mode: "hard", minimumPR: 460, recommendedPR: 500 }));
  assert.equal(host.hidden, false);
  assert.equal(host.children[0].textContent, "Upgrade your skateboard");
  assert.equal(host.children[1].value, 400 / 460);
  renderRaceReadiness(host, qualifyEquipment(400, { mode: "soft", recommendedPR: 500 }));
  assert.equal(host.children[0].textContent, "Upgrades recommended");
  assert.equal(host.children[1].value, 400 / 500);
  renderRaceReadiness(host, qualifyEquipment(500));
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
});

test("equipment migration grants the starter, retains legacy progress and sanitizes corrupt owned tiers", t => {
  const progress = { stars: 2, bestTime: 44, status: "completed" };
  const legacy = { coins: 2345, bonusStars: 12, inventory: { speedBoosters: 3 }, muted: true, levels: { 9: progress } };
  const { stored, writes } = equipmentStorage(t, { [productionSaveKey]: JSON.stringify(legacy) });
  assert.deepEqual(loadSave().equipment, { equipped: STARTER_BOARD, owned: { [STARTER_BOARD]: {} } });
  assert.equal(writes.length, 0);
  stored.set(productionSaveKey, JSON.stringify({ ...legacy, equipment: {
    equipped: "constructor",
    owned: {
      longboard: { handling: 2, stability: 51, acceleration: -1, recovery: 1.5, landingControl: "1", fake: 5 },
      speed: [], unknown: {},
    },
  } }));
  const repaired = loadSave();
  assert.deepEqual(repaired.equipment, {
    equipped: STARTER_BOARD,
    owned: { longboard: { maxNormalSpeed: 0, acceleration: 0, handling: 2, stability: 0, recovery: 0, landingControl: 0 } },
  });
  assert.deepEqual(repaired.levels[9], progress);
  assert.deepEqual(repaired.inventory, legacy.inventory);
  assert.equal(repaired.coins, legacy.coins);
  assert.equal(repaired.bonusStars, legacy.bonusStars);
  assert.equal(repaired.muted, true);
});

test("equipment purchase validates milestones and uses an atomic coin and ownership update", async t => {
  const { writes } = equipmentStorage(t);
  const purchase = board => transactEquipment("production", { kind: "buy", board });
  const equip = board => transactEquipment("production", { kind: "equip", board });
  assert.equal((await purchase("speed")).ok, false);
  assert.equal((await equip("speed")).ok, false);
  assert.equal((await purchase("constructor")).ok, false);
  assert.equal(writes.length, 0);
  const requirements = purchaseRequirements(loadSave(), "speed");
  assert.ok(requirements.some(check => check.label === "Buy 2 speed upgrades for Alpine Longboard"));
  assert.ok(requirements.some(check => check.performance?.target === 455 && !check.met));
  assert.ok(requirements.every(check => !/\b(PR|tier)\b/i.test(check.label)));

  const save = defaultSave();
  const required = { maxNormalSpeed: 2, handling: 2, acceleration: 2 };
  save.coins = SKATEBOARDS.speed.price - 1;
  save.bonusStars = 8;
  save.equipment = { ...save.equipment, owned: { longboard: required } };
  writeSave(save);
  assert.ok(purchaseRequirements(loadSave(), "speed").every(check => check.met));
  assert.ok(purchaseRequirements(loadSave(), "handling").some(check => !check.met));
  assert.equal((await purchase("speed")).ok, false);
  assert.equal(loadSave().coins, save.coins);
  assert.equal(loadSave().equipment.owned.speed, undefined);

  save.coins++;
  writeSave(save);
  const both = await Promise.all([purchase("speed"), purchase("speed")]);
  assert.deepEqual(both.map(result => result.ok), [true, false]);
  assert.equal(loadSave().coins, 0);
  assert.ok(loadSave().equipment.owned.speed);
  assert.equal(loadSave().equipment.equipped, "speed");
  assert.equal((await equip(STARTER_BOARD)).ok, true);
  assert.equal(loadSave().equipment.equipped, STARTER_BOARD);
  assert.equal((await equip("speed")).ok, true);
  assert.equal(loadSave().equipment.equipped, "speed");
  assert.equal((await upgrade("handling", 0, "speed")).ok, false);
  assert.equal(loadSave().coins, 0);
});

test("equipment upgrades commit each attribute independently with stale-click, write-failure and cap protection", async t => {
  const { storage, writes } = equipmentStorage(t);
  const save = defaultSave();
  save.coins = 10000;
  save.inventory.speedBoosters = 4;
  writeSave(save);
  const before = resolveBoardPerformance(equippedBoard(loadSave()));
  const duplicate = await Promise.all([upgrade("maxNormalSpeed", 0), upgrade("maxNormalSpeed", 0)]);
  assert.deepEqual(duplicate.map(result => result.ok), [true, false]);
  const after = resolveBoardPerformance(equippedBoard(loadSave()));
  assert.equal(after.maxNormalSpeed, resolveBoardPerformance(upgradedBoard(STARTER_BOARD, { maxNormalSpeed: 1 })).maxNormalSpeed);
  for (const attribute of BOARD_ATTRIBUTE_KEYS.slice(1)) assert.equal(after[attribute], before[attribute]);
  assert.equal(loadSave().coins, save.coins - upgradePrice(STARTER_BOARD, "maxNormalSpeed", 1));

  const originalWrite = storage.setItem;
  storage.setItem = () => { throw new Error("quota"); };
  assert.equal((await upgrade("handling", 0)).ok, false);
  assert.equal(loadSave().equipment.owned.longboard.handling, 0);
  storage.setItem = originalWrite;
  assert.equal((await upgrade("no-attribute", 0)).ok, false);
  assert.equal((await upgrade("handling", 1.25)).ok, false);
  let spent = upgradePrice(STARTER_BOARD, "maxNormalSpeed", 1);
  for (const attribute of BOARD_ATTRIBUTE_KEYS) {
    const firstTier = loadSave().equipment.owned.longboard[attribute];
    const { maxTier } = SKATEBOARDS.longboard.upgrades[attribute];
    for (let tier = firstTier; tier < maxTier; tier++) {
      const result = await upgrade(attribute, tier);
      assert.equal(result.ok, true);
      spent += upgradePrice(STARTER_BOARD, attribute, tier + 1);
    }
    const previousWrites = writes.length;
    assert.equal((await upgrade(attribute, maxTier)).ok, false);
    assert.equal(writes.length, previousWrites);
    assert.equal(loadSave().equipment.owned.longboard[attribute], maxTier);
  }
  assert.equal(loadSave().coins, save.coins - spent);
  assert.equal(loadSave().inventory.speedBoosters, 4);
});

test("equipment PR reflects bounded simulation values and each configured upgrade increases the rating", () => {
  for (const board of SKATEBOARD_IDS) {
    const stock = boardRating(upgradedBoard(board));
    assert.ok(stock > 0 && stock < PERFORMANCE_RATING.maximum);
    for (const attribute of BOARD_ATTRIBUTE_KEYS) {
      let previous = stock;
      for (let tier = 1; tier <= SKATEBOARDS[board].upgrades[attribute].maxTier; tier++) {
        const rating = boardRating(upgradedBoard(board, { [attribute]: tier }));
        assert.ok(rating > previous && rating <= PERFORMANCE_RATING.maximum, `${board} ${attribute} ${tier}`);
        previous = rating;
      }
    }
  }
  assert.equal(boardRating({ board: STARTER_BOARD, attributes: { maxNormalSpeed: NaN } }), boardRating(upgradedBoard(STARTER_BOARD)));
  const maximums = Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(attribute => [attribute, 999]));
  assert.equal(boardRating({ board: STARTER_BOARD, attributes: maximums }), PERFORMANCE_RATING.maximum);
  assert.equal(qualifyEquipment(400, { mode: "soft", minimumPR: 500, recommendedPR: 520 }).allowed, true);
  assert.equal(qualifyEquipment(400, { mode: "hard", minimumPR: 500, recommendedPR: 520 }).allowed, false);
  assert.equal(qualifyEquipment(500, { mode: "hard", minimumPR: 500, recommendedPR: 520 }).allowed, true);
  assert.equal(qualifyEquipment(500, { mode: "hard", minimumPR: 500, recommendedPR: 520 }).belowRecommended, true);
});

test("equipment race entry uses saved upgrades, tests soft and hard PR and keeps debug wallets isolated", async t => {
  const production = JSON.stringify({ coins: 500, levels: { 9: { stars: 1, bestTime: 57, status: "completed" } } });
  const { stored, writes, location } = equipmentStorage(t, { [productionSaveKey]: production });
  const home = { setState(state) { this.state = state; } };

  location.search = "?debug=1&course=zones&equipment=hard";
  const hard = new Game(home);
  hard.resize = () => {};
  hard.bindHome();
  assert.equal(home.state.raceEquipment.allowed, false);
  assert.equal(home.state.raceEquipment.rating, boardRating(upgradedBoard(STARTER_BOARD)));
  await hard.beginRace();
  assert.equal(hard.mode, "boot");

  location.search = "?debug=1&course=zones&equipment=soft";
  const soft = new Game(home);
  soft.resize = () => {};
  soft.bindHome();
  assert.equal(home.state.raceEquipment.belowRecommended, true);
  assert.equal(home.state.raceEquipment.allowed, true);
  await soft.beginRace();
  assert.equal(soft.mode, "countdown");
  const rivals = soft.sim.racers.slice(1).map(racer => racer.performance);
  for (const attribute of BOARD_ATTRIBUTE_KEYS) {
    for (let tier = 0; tier < 2; tier++) await home.onEquipment({ kind: "upgrade", board: STARTER_BOARD, attribute, expectedTier: tier });
  }
  await home.onEquipment({ kind: "buy", board: "speed" });
  await home.onEquipment({ kind: "equip", board: "speed" });
  const save = loadSave("equipment");
  const rating = boardRating(equippedBoard(save));
  assert.equal(save.equipment.equipped, "speed");
  assert.equal(rating, home.state.raceEquipment.rating);
  await hard.beginRace();
  assert.equal(hard.mode, "countdown");
  assert.equal(hard.sim.player.board, "speed");
  assert.deepEqual(hard.sim.player.performance, resolveBoardPerformance(equippedBoard(save)));
  assert.deepEqual(hard.sim.racers.slice(1).map(racer => racer.performance), rivals);
  Object.assign(hard.sim.player, { finished: true, place: 1, finishTime: 52, finishElapsed: PHYSICS.finish.sequenceSeconds });
  const beforeResult = writes.length;
  hard.checkEnd();
  assert.equal(writes.length, beforeResult);

  location.search = "?debug=1&course=zones&equipment=hard&wallet=low";
  const low = new Game(home);
  low.bindHome();
  assert.equal(home.state.coins, 0);
  const lowBalance = await home.onEquipment({ kind: "upgrade", board: STARTER_BOARD, attribute: "handling", expectedTier: 0 });
  assert.equal(lowBalance.ok, false);
  assert.match(lowBalance.message, /more coins/i);
  assert.equal(stored.get(productionSaveKey), production);
  assert.equal(writes.includes(productionSaveKey), false);

  location.search = "?equipment=hard";
  const productionGame = new Game(home);
  productionGame.resize = () => {};
  productionGame.bindHome();
  assert.equal(home.state.raceEquipment.minimumPR, undefined);
  assert.equal(home.state.coins, 500);
  const productionUpgrade = await upgrade("acceleration", 0);
  assert.equal(productionUpgrade.ok, true);
  await productionGame.beginRace();
  assert.equal(productionGame.sim.player.performance.acceleration, resolveBoardPerformance(equippedBoard(loadSave())).acceleration);
  assert.equal(home.state.garage.isFixture, false);
});

test("equipment spending and concurrent race rewards update the same production save", async t => {
  equipmentStorage(t);
  const game = new Game({});
  game.resize = () => {};
  await game.beginRace();
  Object.assign(game.sim.player, { finished: true, place: 2, finishTime: 51, finishElapsed: PHYSICS.finish.sequenceSeconds });
  game.sim.coins = 30;
  const spending = upgrade("handling", 0);
  game.checkEnd();
  const next = await upgrade("landingControl", 0);
  assert.equal((await spending).ok, true);
  assert.equal(next.ok, true);
  const { finish, perStar, perPickup } = RACE_RULES.reward;
  assert.equal(loadSave().coins, defaultSave().coins + finish + 2 * perStar + 30 * perPickup
    - upgradePrice(STARTER_BOARD, "handling", 1) - upgradePrice(STARTER_BOARD, "landingControl", 1));
  assert.equal(loadSave().levels[9].stars, 2);
  assert.equal(loadSave().equipment.owned.longboard.handling, 1);
  assert.equal(loadSave().equipment.owned.longboard.landingControl, 1);
});

test("equipment performance debug comparison changes one attribute and never writes to saves", async t => {
  const production = JSON.stringify({ coins: 72 });
  const { stored, writes, location } = equipmentStorage(t, { [productionSaveKey]: production });
  const base = "?debug=1&course=zones&board=speed&rivals=1";
  location.search = base;
  const stock = new Game({});
  for (const attribute of BOARD_ATTRIBUTE_KEYS) {
    location.search = `${base}&maxAttribute=${attribute}`;
    const game = new Game({});
    const expected = upgradedBoard("speed", { [attribute]: SKATEBOARDS.speed.upgrades[attribute].maxTier });
    assert.equal(game.sim.player.board, "speed");
    assert.deepEqual(game.sim.player.performance, resolveBoardPerformance(expected));
    assert.deepEqual(game.sim.racers[1].performance, stock.sim.racers[1].performance);
  }
  const comparison = new Game({});
  comparison.resize = () => {};
  await comparison.beginRace();
  assert.equal(comparison.sim.player.performance.landingControl,
    resolveBoardPerformance(upgradedBoard("speed", { landingControl: SKATEBOARDS.speed.upgrades.landingControl.maxTier })).landingControl);
  Object.assign(comparison.sim.player, { finished: true, place: 1, finishTime: 41, finishElapsed: PHYSICS.finish.sequenceSeconds });
  comparison.checkEnd();
  assert.equal(writes.length, 0);
  assert.equal(stored.get(productionSaveKey), production);

  location.search = `${base}&maxAttribute=constructor`;
  assert.deepEqual(new Game({}).sim.player.performance, stock.sim.player.performance);
  location.search = "?course=zones&board=speed&maxAttribute=handling";
  assert.deepEqual(new Game({}).sim.player.performance, SKATEBOARDS.longboard.base);
  location.search = `${base}&equipment=soft&maxAttribute=handling`;
  assert.deepEqual(new Game({}).sim.player.performance, SKATEBOARDS.longboard.base);
});

test("equipment stock and max presets use the same seeded grid and ignore saved tiers while production uses them", async t => {
  const save = defaultSave();
  save.equipment = { equipped: "handling", owned: { longboard: { recovery: 4 }, handling: { handling: 3, acceleration: 2 } } };
  const garageSave = defaultSave("equipment");
  garageSave.equipment = { equipped: "speed", owned: { longboard: { handling: 4 }, speed: { maxNormalSpeed: 4, acceleration: 2 } } };
  const fixtureKey = "downhill-legends-equipment-test-v1";
  const { stored, writes, location } = equipmentStorage(t, {
    [productionSaveKey]: JSON.stringify(save),
    [fixtureKey]: JSON.stringify(garageSave),
  });
  const presets = [];
  for (const preset of ["stock", "max"]) {
    location.search = `?debug=1&course=zones&equipment=${preset}&board=handling&maxAttribute=recovery`;
    const game = new Game({});
    game.resize = () => {};
    await game.beginRace();
    const first = { ...game.sim.player.performance };
    game.sim.player.speed = 18;
    await game.beginRace();
    assert.equal(game.sim.player.board, STARTER_BOARD);
    assert.equal(game.sim.player.speed, 0);
    assert.deepEqual(game.sim.player.performance, first);
    assert.equal(game.sim.maxRaceSpeed, undefined);
    presets.push(game);
    Object.assign(game.sim.player, { finished: true, place: 1, finishTime: 45, finishElapsed: PHYSICS.finish.sequenceSeconds });
    game.checkEnd();
  }
  const [stock, maxed] = presets.map(game => game.sim);
  const fullTiers = Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(attribute => [attribute, SKATEBOARDS[STARTER_BOARD].upgrades[attribute].maxTier]));
  assert.deepEqual(stock.player.performance, SKATEBOARDS[STARTER_BOARD].base);
  assert.deepEqual(maxed.player.performance, resolveBoardPerformance(upgradedBoard(STARTER_BOARD, fullTiers)));
  assert.equal(stock.course.definition, maxed.course.definition);
  const grid = sim => sim.racers.slice(1).map(racer => [racer.id, racer.s, racer.lat, racer.board, racer.performance, racer.random()]);
  assert.deepEqual(grid(stock), grid(maxed));
  assert.equal(writes.length, 0);
  assert.equal(stored.get(productionSaveKey), JSON.stringify(save));
  assert.equal(stored.get(fixtureKey), JSON.stringify(garageSave));

  for (const [search, expectedSave] of [["?equipment=max", save], ["?debug=1&course=zones&equipment=soft", garageSave]]) {
    location.search = search;
    const game = new Game({});
    game.resize = () => {};
    await game.beginRace();
    assert.equal(game.sim.player.board, expectedSave.equipment.equipped);
    assert.deepEqual(game.sim.player.performance, resolveBoardPerformance(equippedBoard(expectedSave)));
  }
});

for (const board of SKATEBOARD_IDS) test(`equipment performance isolates each upgrade on ${board}`, () => {
  const stock = upgradedBoard(board);
  const pair = (attribute, measure, benefit) => {
    const base = resolveBoardPerformance(stock);
    const before = measure(stock);
    let last = before;
    for (let tier = 1; tier <= SKATEBOARDS[board].upgrades[attribute].maxTier; tier++) {
      const setup = upgradedBoard(board, { [attribute]: tier });
      const upgraded = resolveBoardPerformance(setup);
      for (const other of BOARD_ATTRIBUTE_KEYS) {
        if (other !== attribute) assert.equal(upgraded[other], base[other]);
      }
      const current = measure(setup);
      assert.ok(benefit(current) > benefit(last), `${board} ${attribute} upgrade ${tier} must improve physical performance`);
      last = current;
    }
    return [before, last];
  };
  const { step } = PHYSICS;
  const straight = cleanCourse({ ramp: null, spline: { ...alpine.spline, descent: alpine.spline.segments * alpine.spline.stride * 0.3 } });
  const wide = cleanCourse({ ramp: null, fenceOffset: 120 });
  const staged = new RaceCourse(zoneDebugCourse(0, true));
  const downhill = setup => {
    const sim = start(straight, true, setup);
    const cap = sim.player.performance.maxNormalSpeed;
    let secondsTo95 = 0;
    while (sim.time < 15 && sim.player.speed < cap) {
      sim.update(step, neutral, false);
      if (!secondsTo95 && sim.player.speed >= 0.95 * cap) secondsTo95 = sim.time;
    }
    return { cap, speed: sim.player.speed, secondsTo95, secondsToCap: sim.time };
  };
  const speed = pair("maxNormalSpeed", downhill, result => result.speed);
  const acceleration = pair("acceleration", downhill, result => -result.secondsToCap);
  const handling = pair("handling", setup => {
    const turn = (entrySpeed, seconds) => {
      const sim = start(wide, true, setup);
      placeRider(sim, 90, 0, entrySpeed);
      sim.player.tuckAmount = 1;
      advance(sim, seconds, { steer: 1 }, 120);
      return { speed: sim.player.speed, heading: Math.abs(sim.player.heading) };
    };
    return { cruise: turn(26, 1.2), hard: turn(30, 0.65) };
  }, result => result.hard.speed);
  const stability = pair("stability", setup => {
    const sim = start(wide, false, setup);
    sim.racers.splice(2);
    sim.aiSteer = () => 0;
    arrangeRider(sim, sim.player, 100, -0.43, 22);
    arrangeRider(sim, sim.racers[1], 100, 0.43, 22);
    sim.update(step, neutral, false);
    assert.equal(sim.events.filter(event => event.type === "bump" && event.id === "hero" && event.source === "rider").length, 1);
    assert.ok(Math.hypot(sim.player.s - sim.racers[1].s, sim.player.lat - sim.racers[1].lat) >= PHYSICS.collision.riderRadius * 2 - 1e-4);
    return { speed: sim.player.speed, drift: sim.player.drift.length() };
  }, result => -result.drift);
  const recovery = pair("recovery", setup => {
    const course = cleanCourse({ ramp: null });
    const sim = start(course, true, setup);
    placeRider(sim, 100, 0, 22);
    addObstacle(course, "barrier", 106, 0);
    const original = sim.resolveContact.bind(sim);
    let hit = 0, incoming = 0, outgoing = 0, secondsToRegain = 0, speedAtOneSecond = 0, clearanceTime = 0, impacts = 0;
    sim.resolveContact = (racer, obstacle, contact, ...args) => {
      const first = obstacle && !racer.obstacleContacts.has(obstacle);
      if (first) incoming = racer.speed;
      original(racer, obstacle, contact, ...args);
      if (first) {
        outgoing = racer.speed;
        assert.equal(outgoing, incoming * 0.5);
        hit = sim.time;
        impacts++;
      }
    };
    for (let i = 0; i < 4 / step; i++) {
      sim.update(step, neutral, false);
      assert.equal(sim.player.crashed || sim.player.remounting, false);
      if (!hit) continue;
      const elapsed = sim.time - hit;
      if (!clearanceTime && !sim.player.deflection) clearanceTime = elapsed;
      if (!speedAtOneSecond && elapsed >= 1 - step / 2) speedAtOneSecond = sim.player.speed;
      if (!secondsToRegain && sim.player.speed >= outgoing + 0.8 * (incoming - outgoing)) secondsToRegain = elapsed;
    }
    assert.equal(impacts, 1);
    assert.equal(sim.player.contactCooldown, 0);
    assert.equal(sim.player.obstacleDriveTime, 0);
    assert.ok(secondsToRegain > 0 && clearanceTime > 0 && clearanceTime < 1);
    return { incoming, outgoing, clearanceTime, speedAtOneSecond, secondsToRegain };
  }, result => result.speedAtOneSecond);
  const [left, right] = staged.ramps.filter(ramp => ramp.advanced);
  const [snow, desert] = staged.gaps;
  const landing = pair("landingControl", setup => Object.fromEntries([
    ["straight", staged.rampEnd - 6, 27, 0.4],
    ["leftRoll", left.end - 5, 25, 0],
    ["rightRoll", right.end - 5, 25, 0],
    ["snowGap", snow.start - 6, 26, 0],
    ["desertGap", desert.start - 6, 26, -0.65],
  ].map(([name, s, entrySpeed, lat]) => {
    const sim = start(staged, true, setup);
    sim.player.nextGap = staged.gaps.filter(gap => gap.end <= s).length;
    placeRider(sim, s, lat, entrySpeed);
    let landing;
    const original = sim.land.bind(sim);
    sim.land = (racer, impact) => {
      const incoming = racer.speed;
      original(racer, impact);
      landing = { incoming, outgoing: racer.speed, flightTime: racer.flightTime };
    };
    for (let i = 0; i < 4 / step && !landing; i++) sim.update(step, neutral, false);
    assert.ok(landing && !sim.player.crashed && landing.flightTime > 0.5, name);
    return [name, landing];
  })), result => Math.min(...Object.values(result).map(touchdown => touchdown.outgoing)));
  console.log("Phase 6A.3 independent equipment", JSON.stringify({ board, speed, acceleration, handling, stability, recovery, landing },
    (_key, value) => typeof value === "number" ? +value.toFixed(3) : value));

  for (const entry of [...speed, ...acceleration]) assert.equal(entry.speed, entry.cap);
  assert.ok(speed[1].speed >= speed[0].speed + 2);
  assert.equal(acceleration[1].cap, acceleration[0].cap);
  assert.ok(acceleration[1].secondsTo95 < acceleration[0].secondsTo95 - 0.18);
  assert.ok(acceleration[1].secondsToCap < acceleration[0].secondsToCap - 0.2);
  assert.ok(handling[1].cruise.heading > handling[0].cruise.heading + 0.10);
  assert.ok(handling[1].hard.speed > handling[0].hard.speed + 0.4);
  assert.ok(stability[1].speed > stability[0].speed + 0.3 && stability[1].drift < stability[0].drift * 0.9);
  assert.equal(recovery[1].incoming, recovery[0].incoming);
  assert.equal(recovery[1].outgoing, recovery[0].outgoing);
  assert.ok(recovery[1].speedAtOneSecond > recovery[0].speedAtOneSecond + 2.5);
  assert.ok(recovery[1].secondsToRegain < recovery[0].secondsToRegain - 0.4);
  for (const [name, base] of Object.entries(landing[0])) {
    assert.equal(landing[1][name].incoming, base.incoming, name);
    assert.equal(landing[1][name].flightTime, base.flightTime, name);
    assert.ok(landing[1][name].outgoing > base.outgoing + 0.4, name);
  }
});

test("equipment performance preserves the exact obstacle penalty with every track maxed", () => {
  const fullyUpgraded = Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(attribute => [attribute, SKATEBOARDS.speed.upgrades[attribute].maxTier]));
  const obstacleSim = start(cleanCourse({ ramp: null }), true, upgradedBoard("speed", fullyUpgraded));
  placeRider(obstacleSim, 40, 0, 29);
  addObstacle(obstacleSim.course, "barrier", 46, 0);
  const resolve = obstacleSim.resolveContact.bind(obstacleSim);
  let impacts = 0;
  obstacleSim.resolveContact = (racer, obstacle, hit, ...args) => {
    const first = obstacle && !racer.obstacleContacts.has(obstacle);
    const preImpact = racer.speed;
    resolve(racer, obstacle, hit, ...args);
    if (first) {
      assert.equal(racer.speed, preImpact * 0.5);
      assert.equal(racer.crashed, false);
      impacts++;
    }
  };
  advance(obstacleSim, 1.2);
  assert.equal(impacts, 1);
});

test("equipment benchmark separates starter presets and preserves Tier 2 specialties on existing courses", () => {
  function replay(definition, setup) {
    const sim = start(new RaceCourse(definition), false, setup);
    const hits = { obstacle: 0, boundary: 0, rider: 0 };
    let peak = 0;
    for (let i = 0; i < 100 / PHYSICS.step && !sim.player.finished; i++) {
      sim.update(PHYSICS.step, { steer: benchmarkSteer(sim) }, false);
      for (const event of sim.events) if (event.id === "hero" && event.type === "bump") hits[event.source]++;
      peak = Math.max(peak, sim.player.speed);
    }
    assert.ok(sim.player.finished);
    return {
      s: +sim.player.finishTime.toFixed(2), peak: +peak.toFixed(2), place: sim.player.place,
      pickups: sim.coins, coins: raceRewards(PLAYABLE_LEVEL.rewards, sim.player.place, sim.coins, false, false).total, hits,
    };
  }
  const results = {};
  for (const board of SKATEBOARD_IDS) {
    results[board] = [];
    for (const targetTier of [0, 2, Infinity]) {
      const tiers = Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(attribute => [attribute, Math.min(SKATEBOARDS[board].upgrades[attribute].maxTier, targetTier)]));
      const setup = upgradedBoard(board, tiers);
      const sim = start(cleanCourse({ ramp: null, fenceOffset: 120 }), true, setup);
      advance(sim, 3);
      const launchSpeed = +sim.player.speed.toFixed(2);
      placeRider(sim, 70, 0, 26);
      sim.player.tuckAmount = 1;
      advance(sim, 1.2, { steer: 1 });
      const cornerSpeed = +sim.player.speed.toFixed(2);
      let cost = 0;
      for (const attribute of BOARD_ATTRIBUTE_KEYS) {
        for (let tier = 1; tier <= tiers[attribute]; tier++) cost += upgradePrice(board, attribute, tier);
      }
      const result = {
        board, tier: Number.isFinite(targetTier) ? targetTier : "max", pr: boardRating(setup), cost,
        maxSpeed: sim.player.performance.maxNormalSpeed, launchSpeed, cornerSpeed,
        alpine: replay(alpine, setup), zones: replay(ZONE_DEBUG_COURSE, setup),
      };
      results[board].push(result);
      console.log("Phase 6A.3 equipment benchmark", JSON.stringify(result));
    }
  }
  const [stock, , maxed] = results.longboard;
  const [summit, summitPartial, summitMax] = results.speed;
  const [carver, , carverMax] = results.handling;
  assert.ok(stock.zones.s - maxed.zones.s >= 6);
  assert.ok(stock.alpine.s - maxed.alpine.s >= 6);
  assert.ok(maxed.zones.peak - stock.zones.peak >= 4);
  assert.ok(summit.maxSpeed > maxed.maxSpeed && summit.launchSpeed > maxed.launchSpeed);
  assert.ok(summitPartial.zones.s < maxed.zones.s && summitMax.zones.s < summitPartial.zones.s);
  assert.ok(carver.cornerSpeed > maxed.cornerSpeed && carverMax.cornerSpeed > carver.cornerSpeed + 2);
  assert.ok(carverMax.zones.s < maxed.zones.s);
});

function fixtureFinish(levelId, place, pickups = 0, seconds = 60) {
  const level = DEVELOPMENT_CAMPAIGN.levels.find(level => level.id === levelId);
  return { attemptId: newAttemptId(), levelId, place, pickups, seconds,
    field: (level.course.raceGrid?.rivals ?? DEFAULT_RIVALS).length + 1 };
}

test("campaign starts with one available race and progresses from best levels to chapter stars", async t => {
  equipmentStorage(t);
  const inspect = () => campaignProgress(DEVELOPMENT_CAMPAIGN, loadSave("campaign"));
  const unlocked = () => [...inspect().access].filter(([, value]) => value.unlocked).map(([id]) => id);
  assert.deepEqual(unlocked(), [1]);
  assert.deepEqual(inspect().chapterTotals.get("summit"), { stars: 0, maximum: 9 });
  assert.deepEqual(inspect().chapters.get("frontier"), {
    unlocked: false, messages: ["Earn 7 stars on Levels 1–3 (0/7)."], adEligible: true,
  });
  await settleRace("campaign", fixtureFinish(1, 3));
  assert.deepEqual(unlocked(), [1]);
  await settleRace("campaign", fixtureFinish(1, 2, 0, 63));
  assert.deepEqual(unlocked(), [1, 2]);
  await settleRace("campaign", fixtureFinish(2, 2));
  assert.deepEqual(unlocked(), [1, 2, 3]);
  await settleRace("campaign", fixtureFinish(3, 2));
  assert.equal(inspect().chapterTotals.get("summit").stars, 6);
  assert.deepEqual(unlocked(), [1, 2, 3]);
  await settleRace("campaign", fixtureFinish(1, 1, 0, 62));
  await settleRace("campaign", fixtureFinish(1, 4, 0, 55));
  const save = loadSave("campaign");
  assert.deepEqual(save.levels[1], { stars: 3, bestTime: 55, status: "completed" });
  assert.equal(inspect().total, 7);
  assert.deepEqual(unlocked(), [1, 2, 3, 4]);
  assert.equal(save.campaign.unlockedChapters.frontier, true);
  assert.equal(save.campaign.unlockedLevels[4], true);
  assert.deepEqual(save.campaign.rewardedChapters, {});
});

test("the original home path binds markers to saved stars and configured race IDs", async t => {
  equipmentStorage(t);
  const first = homeStateFromSave(loadSave());
  assert.equal(first.totalStars, 0);
  assert.equal(first.coins, loadSave().coins);
  assert.equal(first.selectedLevel, 9);
  assert.deepEqual(first.levels.filter(level => level.unlocked).map(level => level.order), [9]);
  assert.ok(first.levels.every(level => level.stars === 0));
  assert.equal(first.levels[0].id, undefined);
  assert.equal(first.levels[9].id, undefined);
  assert.deepEqual([first.levels[8].x, first.levels[8].y], [51.2, 33.4]);
  assert.equal(purchaseRequirements(loadSave(), "speed").find(check => check.label.includes("total stars")).met, false);
  await settleRace("production", { attemptId: newAttemptId(), levelId: 9, place: 3, field: 4, pickups: 1, seconds: 65 });
  assert.equal(purchaseRequirements(loadSave(), "speed").find(check => check.label.includes("total stars")).met, true);

  const state = options => homeStateFromSave(loadSave("campaign"), { campaign: DEVELOPMENT_CAMPAIGN, ...options });
  assert.equal(state().selectedLevel, 1);
  assert.equal(state().levels[1].requirement, "Earn 2 stars on Level 1.");
  assert.equal(state({ canWatchChapter: () => true }).gate.watchChapter, "frontier");
  await settleRace("campaign", fixtureFinish(1, 2, 2));
  assert.equal(state().selectedLevel, 2);
  assert.equal(state({ selectedLevel: 1 }).levels[0].stars, 2);
  assert.equal(state({ selectedLevel: 1 }).selectedLevel, 1);
  assert.equal(state().coins, defaultSave("campaign").coins + 152);
});

test("explicit tester mode doubles an Alpine defeat once without ads or production writes", async t => {
  const tester = await createServer({
    mode: "tester", server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
  });
  t.after(() => tester.close());
  const { Game: TesterGame } = await tester.ssrLoadModule("/src/app/game.ts");
  const { writes } = equipmentStorage(t);
  const game = new TesterGame({});
  assert.equal(game.saveSlot, "tester");
  game.resize = () => {};
  let view;
  game.hud = {
    showResult(v) { view = v; }, hideOverlay() {}, setHudVisible() {}, showCountdown() {}, updatePowerUps() {},
  };
  await game.beginRace();
  game.sim.coins = 7;
  Object.assign(game.sim.player, { finished: true, place: 4, finishTime: 57, finishElapsed: PHYSICS.finish.sequenceSeconds });
  game.checkEnd();
  await withSaveLock("tester", () => {});
  assert.equal(view.testReward, true);
  assert.ok(view.onAd);
  assert.equal(game.ads.available({ kind: "race-coins" }), false);
  await Promise.all([game.watchRaceAd(), game.watchRaceAd()]);
  assert.equal(view.adCoins, 7);
  assert.equal(view.onAd, undefined);
  assert.equal(loadSave("tester").coins, defaultSave("tester").coins + 14);
  assert.ok(writes.every(key => key === "downhill-legends-ad-free-tester-v1"));
});

test("production home and results ignore campaign fixture and ad options without debug mode", async t => {
  const { location, writes } = equipmentStorage(t);
  const production = defaultSave();
  production.coins = 415;
  writeSave(production);
  writeSave(defaultSave("campaignGarage"), "campaignGarage");
  writes.length = 0;
  location.search = "?campaign=1&progress=garage&ad=completed&course=zones&equipment=hard&result=1";
  const home = { setState(state) { this.state = state; } };
  const game = new Game(home);
  game.resize = () => {};
  game.bindHome();
  assert.equal(home.state.coins, 415);
  assert.equal(home.state.totalStars, 0);
  assert.equal(home.state.garage.isFixture, false);
  assert.equal(home.state.gate, undefined);
  assert.deepEqual(home.state.levels.filter(level => level.id !== undefined).map(level => level.id), [9]);
  assert.equal(game.course.definition, PLAYABLE_LEVEL.course);
  assert.equal(game.ads.available({ kind: "chapter", chapterId: "frontier" }), false);
  await home.onChapterAd("frontier");
  assert.deepEqual(writes, []);

  let result;
  game.hud = {
    showResult(view) { result = view; }, hideOverlay() {}, setHudVisible() {}, showCountdown() {}, updatePowerUps() {},
  };
  await game.beginRace();
  Object.assign(game.sim.player, { finished: true, place: 2, finishTime: 56, finishElapsed: PHYSICS.finish.sequenceSeconds });
  game.checkEnd();
  await withSaveLock("production", () => {});
  assert.equal(result.onAd, undefined);
  assert.equal(loadSave().coins, 515);
  assert.deepEqual(writes, [productionSaveKey]);
});

test("serialized campaign definitions use authored order and variable chapter sizes", () => {
  const sample = DEVELOPMENT_CAMPAIGN.levels[0];
  const count = 320;
  const levels = Array.from({ length: count }, (_, index) => ({
    ...sample, id: 1000 + 3 * index, order: index + 1, chapterId: index < 31 ? "start" : "next",
    unlock: index === 0 ? undefined : { levelStars: [{ levelId: 1000 + 3 * (index - 1), stars: 2 }] },
  })).reverse();
  const campaign = JSON.parse(JSON.stringify({
    levels, chapters: [{ id: "start", name: "Start" },
      { id: "next", name: "Next", requiresChapter: "start", unlock: { chapterStars: { chapterId: "start", stars: 60 } } }],
  }));
  const save = defaultSave("campaign");
  save.levels[1000] = { stars: 2, bestTime: 60, status: "completed" };
  const progress = campaignProgress(campaign, save);
  assert.equal(progress.levels.length, count);
  assert.equal(progress.chapterTotals.get("start").maximum, 93);
  assert.equal(progress.chapterTotals.get("next").maximum, (count - 31) * 3);
  assert.equal(progress.current.id, 1003);
  assert.equal(progress.access.get(1006).unlocked, false);
  assert.equal(nextCampaignLevel(campaign, progress.levels[0]).id, 1003);
});

test("the starter board can progress through both chapters without videos or purchased boosters", () => {
  const tiers = Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(attribute => [attribute, 2]));
  const ratings = DEVELOPMENT_CAMPAIGN.levels.map(level => {
    const setup = upgradedBoard(STARTER_BOARD, level.chapterId === "summit" ? undefined : tiers);
    const sim = start(new RaceCourse(level.course), false, setup);
    for (let step = 0; step < 120 / PHYSICS.step && !sim.player.finished; step++) {
      sim.update(PHYSICS.step, { steer: benchmarkSteer(sim) }, false);
    }
    assert.ok(sim.player.finished, level.name);
    assert.equal(sim.player.nextGap, sim.course.gaps.length, level.name);
    return starsForPlace(sim.player.place);
  });
  assert.ok(ratings.slice(0, 3).reduce((sum, stars) => sum + stars, 0) >= 7, JSON.stringify(ratings));
  assert.ok(ratings.slice(0, -1).every(stars => stars >= 2) && ratings.at(-1) > 0, JSON.stringify(ratings));
});

test("one wallet coin per pickup even on legacy levels, with bonuses priced separately", async t => {
  equipmentStorage(t);
  const rules = { ...PLAYABLE_LEVEL.rewards, perPickup: 5 };
  assert.equal(raceRewards(rules, 1, 100, true, false).collected, 100);
  const before = loadSave().coins;
  const receipt = await settleRace("production", { ...fixtureFinish(1, 4, 100), levelId: 9 });
  assert.equal(receipt.rewards.collected, 100);
  assert.equal(loadSave().coins, before + 100);
});

test("campaign payout awards defeat pickups, one first completion and repeat rewards atomically", async t => {
  const { writes, storage } = equipmentStorage(t);
  const start = loadSave("campaign").coins;
  const firstLoss = fixtureFinish(1, 4, 2, 55);
  const [paid, duplicate] = await Promise.all([settleRace("campaign", firstLoss), settleRace("campaign", firstLoss)]);
  assert.equal(duplicate, null);
  assert.deepEqual(paid, { rewards: { collected: 2, podium: 0, firstCompletion: 0, repeat: 0, total: 2, adBonus: 2 }, best: true });
  assert.equal(writes.length, 1);
  const replayLoss = await settleRace("campaign", fixtureFinish(1, 4, 2, 65));
  assert.equal(replayLoss.rewards.total, 22);
  assert.equal(loadSave("campaign").campaign.firstCompletions[1], undefined);
  const first = await settleRace("campaign", fixtureFinish(1, 2, 2, 68));
  assert.deepEqual(first.rewards, { collected: 2, podium: 100, firstCompletion: 50, repeat: 0, total: 152, adBonus: 152 });
  assert.equal(first.best, false);
  const replay = fixtureFinish(1, 3, 2, 51);
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("quota"); };
  await assert.rejects(settleRace("campaign", replay), /quota/);
  assert.equal(loadSave("campaign").coins, start + 176);
  storage.setItem = write;
  const receipt = await settleRace("campaign", replay);
  assert.equal(receipt.rewards.firstCompletion, 0);
  assert.equal(receipt.rewards.repeat, 20);
  assert.equal(await settleRace("campaign", replay), null);
  assert.equal(loadSave("campaign").coins, start + 268);
  assert.deepEqual(loadSave("campaign").levels[1], { stars: 2, bestTime: 51, status: "completed" });
  assert.equal(loadSave("campaign").campaign.firstCompletions[1], true);
  await assert.rejects(settleRace("campaign", { ...fixtureFinish(1, 1), field: 1 }), /Invalid race finish/);
  await assert.rejects(settleRace("campaign", { ...fixtureFinish(1, 1), pickups: -2 }), /Invalid race finish/);
  await assert.rejects(settleRace("campaign", fixtureFinish(6, 1)), /Invalid race finish/);

  const custom = { ...PLAYABLE_LEVEL.rewards, rewardedAd: { components: ["collected", "collected"], multiplier: 3, maximumPlace: 3 } };
  assert.equal(raceRewards(custom, 4, 2, false, true).adBonus, 2);
  assert.equal(raceRewards(custom, 3, 2, false, true).adBonus, 72);
});

test("campaign milestones and board requirements are shared by the garage and purchase transactions", async t => {
  equipmentStorage(t);
  const slot = "campaignGarage";
  const fresh = purchaseRequirements(loadSave("campaign"), "speed", DEVELOPMENT_CAMPAIGN);
  assert.deepEqual(fresh.slice(0, 2).map(check => check.met), [false, false]);
  const seeded = purchaseRequirements(loadSave(slot), "speed", DEVELOPMENT_CAMPAIGN);
  assert.deepEqual(seeded.slice(0, 2).map(check => check.met), [true, true]);
  const purchase = () => transactEquipment(slot, { kind: "buy", board: "speed" });
  assert.equal((await purchase()).ok, false);
  for (const attribute of ["maxNormalSpeed", "handling", "acceleration"]) {
    for (let tier = 0; tier < 2; tier++) assert.equal((await upgrade(attribute, tier, STARTER_BOARD, slot)).ok, true);
  }
  assert.equal((await purchase()).ok, true);
  assert.equal(loadSave(slot).equipment.equipped, "speed");
  const custom = { ...DEVELOPMENT_CAMPAIGN, boardRequirements: {
    handling: { previousBoards: [{ board: "speed", fullyUpgraded: true }] },
  } };
  const save = loadSave(slot);
  assert.deepEqual(purchaseRequirements(save, "handling", custom).map(check => check.met), [true, false]);
  save.equipment.owned.speed = Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(key => [key, SKATEBOARDS.speed.upgrades[key].maxTier]));
  assert.deepEqual(purchaseRequirements(save, "handling", custom).map(check => check.met), [true, true]);
});

test("rewarded race coins require completion and survive cancellation, concurrent claims and reload", async t => {
  equipmentStorage(t);
  const slot = "campaign";
  const finish = fixtureFinish(1, 4, 3);
  await settleRace(slot, finish);
  const request = { kind: "race-coins", attemptId: finish.attemptId };
  const balance = loadSave(slot).coins;
  for (const result of ["failed", "cancelled", "unavailable"]) {
    assert.deepEqual(await claimRewardedAd(slot, debugRewardedAds(result), request), { outcome: result, coins: 0 });
    assert.equal(loadSave(slot).coins, balance);
    assert.equal(loadSave(slot).campaign.raceClaims[finish.attemptId].adClaimed, false);
  }
  const provider = debugRewardedAds("completed");
  const duplicate = await Promise.all([claimRewardedAd(slot, provider, request), claimRewardedAd(slot, provider, request)]);
  assert.deepEqual(duplicate.map(result => result.coins), [3, 0]);
  assert.equal(loadSave(slot).coins, balance + 3);
  assert.equal(loadSave(slot).campaign.raceClaims[finish.attemptId].adClaimed, true);
  assert.equal((await claimRewardedAd(slot, provider, request)).outcome, "already-claimed");
  assert.equal((await claimRewardedAd(slot, provider, { ...request, attemptId: newAttemptId() })).coins, 0);
  assert.equal(unavailableRewardedAds.available(request), false);
});

test("rewarded chapter unlock preserves stars, equipment ownership, level gates and hard qualification", async t => {
  const { location } = equipmentStorage(t);
  const slot = "campaignChapter";
  const request = { kind: "chapter", chapterId: "frontier" };
  const start = loadSave(slot);
  assert.equal((await claimRewardedAd(slot, debugRewardedAds("cancelled"), request)).outcome, "cancelled");
  assert.equal(loadSave(slot).campaign.unlockedChapters.frontier, undefined);
  const provider = debugRewardedAds("completed");
  assert.equal((await claimRewardedAd(slot, provider, { kind: "chapter", chapterId: "other" })).outcome, "already-claimed");
  assert.equal((await claimRewardedAd(slot, provider, request)).outcome, "completed");
  assert.equal((await claimRewardedAd(slot, provider, request)).outcome, "already-claimed");
  const save = loadSave(slot);
  assert.deepEqual(save.campaign.rewardedChapters, { frontier: true });
  assert.equal(save.campaign.unlockedLevels[4], true);
  assert.equal(save.campaign.unlockedLevels[5], undefined);
  assert.equal(campaignProgress(DEVELOPMENT_CAMPAIGN, save).total, 6);
  assert.deepEqual(Object.keys(save.equipment.owned), Object.keys(start.equipment.owned));
  assert.deepEqual(equippedBoard(save), equippedBoard(start));
  assert.equal(save.coins, start.coins);
  location.search = "?debug=1&campaign=1&progress=chapter&ad=completed";
  const home = { setState(state) { this.state = state; } };
  const game = new Game(home);
  game.resize = () => {};
  game.bindHome();
  home.onSelectLevel(2);
  assert.equal(home.state.raceEquipment.belowRecommended, true);
  assert.equal(home.state.raceEquipment.allowed, true);
  home.onSelectLevel(4);
  assert.equal(home.state.raceEquipment.allowed, false);
  await game.beginRace(4);
  assert.equal(game.mode, "boot");
  for (const attribute of ["maxNormalSpeed", "handling", "acceleration"]) {
    for (let tier = 0; tier < 2; tier++) await upgrade(attribute, tier, STARTER_BOARD, slot);
  }
  await game.beginRace(4);
  assert.equal(game.mode, "countdown");
  assert.equal(game.activeLevel.id, 4);
});

test("campaign saves migrate legacy data and filter malformed records and claims", t => {
  const validClaimId = newAttemptId();
  const badClaimId = newAttemptId();
  equipmentStorage(t, { [productionSaveKey]: JSON.stringify({
    coins: 3456, bonusStars: 8, muted: true, inventory: { speedBoosters: 7 },
    levels: { 9: { stars: 2, bestTime: 51, status: "completed" },
      10: { stars: 1, bestTime: 53, status: "completed" }, 11: { stars: "3", bestTime: -6, status: "bad" } },
    equipment: { equipped: "speed", owned: { speed: { handling: 2 }, longboard: { recovery: 3 } } },
    campaign: { unlockedLevels: { 9: true, 11: true }, unlockedChapters: { fake: true },
      rewardedChapters: { alpine: true }, raceClaims: {
        [validClaimId]: { levelId: 9, adBonus: 0, adClaimed: true },
        [badClaimId]: { levelId: 9, adBonus: -10, adClaimed: false },
        bogus: { levelId: 200, adBonus: 200, adClaimed: true },
      } },
  }) });
  const save = loadSave();
  assert.equal(save.coins, 3456);
  assert.equal(save.muted, true);
  assert.equal(save.bonusStars, 8);
  assert.equal(save.inventory.speedBoosters, 7);
  assert.equal(save.equipment.equipped, "speed");
  assert.equal(save.equipment.owned.speed.handling, 2);
  assert.equal(save.equipment.owned.longboard.recovery, 3);
  assert.equal(save.levels[9].bestTime, 51);
  assert.equal(save.levels[10].stars, 1);
  assert.deepEqual(save.levels[11], { stars: 0, bestTime: null, status: "locked" });
  assert.equal(save.campaign.firstCompletions[9], true);
  assert.equal(save.campaign.unlockedLevels[11], undefined);
  assert.deepEqual(save.campaign.unlockedChapters, { alpine: true });
  assert.deepEqual(save.campaign.rewardedChapters, {});
  assert.deepEqual(Object.keys(save.campaign.raceClaims), [validClaimId]);
});

test("campaign Play, Retry and Next route the selected course and save by level at the finish line", async t => {
  const production = JSON.stringify({ coins: 750, inventory: { speedBoosters: 2 } });
  const { location, stored, writes } = equipmentStorage(t, { [productionSaveKey]: production });
  location.search = "?debug=1&campaign=1&ad=completed";
  const home = { setState(state) { this.state = state; } };
  const game = new Game(home);
  game.resize = () => {};
  game.audio.unlock = () => {};
  game.bindHome();
  let view;
  game.hud = {
    showResult(next) { view = next; }, hideOverlay() {}, setHudVisible() {}, showCountdown() {},
    updatePowerUps() {}, setRacerCount() {},
  };
  home.onSelectLevel(2);
  assert.equal(home.state.selectedLevel, 2);
  await home.onPlay(2);
  assert.equal(game.mode, "boot");
  home.onSelectLevel(1);
  await home.onPlay(1);
  assert.equal(game.course.definition, DEVELOPMENT_CAMPAIGN.levels[0].course);
  assert.equal(game.mode, "countdown");
  assert.equal(game.speedBoosterQuantity, 5);
  Object.assign(game.sim.player, { finished: true, place: 2, finishTime: 55, finishElapsed: 0 });
  game.sim.coins = 2;
  game.mode = "race";
  game.checkEnd();
  await withSaveLock("campaign", () => {});
  assert.equal(game.mode, "race");
  assert.equal(loadSave("campaign").levels[1].stars, 2);
  assert.equal(loadSave("campaign").coins, defaultSave("campaign").coins + 152);
  game.sim.player.finishElapsed = PHYSICS.finish.sequenceSeconds;
  game.checkEnd();
  assert.equal(view.stars, 2);
  assert.ok(view.onNext && view.onAd);
  view.onNext();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(game.course.definition, DEVELOPMENT_CAMPAIGN.levels[1].course);
  assert.equal(game.mode, "countdown");
  await game.beginRace(game.activeLevel.id);
  assert.equal(game.activeLevel.id, 2);
  assert.equal(game.sim.player.finished, false);
  Object.assign(game.sim.player, { finished: true, place: 2, finishTime: 58, finishElapsed: PHYSICS.finish.sequenceSeconds });
  game.checkEnd();
  await withSaveLock("campaign", () => {});
  assert.equal(loadSave("campaign").levels[2].stars, 2);
  assert.equal(loadSave("campaign").levels[1].bestTime, 55);
  assert.equal(loadSave("campaign").levels[3].status, "current");
  game.showHome();
  assert.equal(home.state.selectedLevel, 3);
  home.onSelectLevel(1);
  await home.onPlay(1);
  assert.equal(game.activeLevel.id, 1);
  assert.equal(game.course.definition, DEVELOPMENT_CAMPAIGN.levels[0].course);
  assert.equal(new RaceCourse(DEVELOPMENT_CAMPAIGN.levels[2].course).gaps.length, 2);
  assert.equal(stored.get(productionSaveKey), production);
  assert.ok(writes.every(key => key === "downhill-legends-campaign-test-v1"));
  location.search = "?campaign=1&progress=garage&ad=completed";
  const ordinary = new Game({});
  assert.equal(ordinary.activeLevel.id, PLAYABLE_LEVEL.id);
  assert.equal(ordinary.ads.available({ kind: "chapter", chapterId: "frontier" }), false);
});

test("results preview URLs stage all four places and exercise ads inside the campaign debug save", async t => {
  const production = JSON.stringify({ coins: 750, inventory: { speedBoosters: 2 } });
  const { location, stored, writes } = equipmentStorage(t, { [productionSaveKey]: production });
  window.addEventListener = () => {};
  const raf = Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame");
  Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, value: () => 1 });
  t.after(() => raf ? Object.defineProperty(globalThis, "requestAnimationFrame", raf) : delete globalThis.requestAnimationFrame);

  for (const query of ["result=1", "debug=1&result=1", "campaign=1&result=2", "debug=1&campaign=1&result=5"]) {
    assert.equal(debugResultsPlace(new URLSearchParams(query)), undefined, query);
  }
  for (const [place, ad, additional] of [[1, "completed", 182], [2, "cancelled", 0],
    [3, "unavailable", 0], [4, "completed", 22], [4, "failed", 0]]) {
    location.search = `?debug=1&campaign=1&result=${place}&ad=${ad}`;
    const before = loadSave("campaign").coins;
    const game = new Game({});
    game.buildRaceView = () => {};
    game.resize = () => {};
    let view;
    game.hud = {
      showResult(result) { view = result; }, hideOverlay() {}, setHudVisible() {}, showCountdown() {}, updatePowerUps() {},
      setRacerCount() {},
    };
    await game.start();
    await withSaveLock("campaign", () => {});
    assert.equal(game.mode, place < 4 ? "win" : "lost");
    assert.equal(game.sim.player.crashed, false);
    assert.equal(view.place, place);
    assert.equal(view.levelNumber, 1);
    assert.equal(view.stars, 4 - place);
    assert.equal(view.rewards.collected, 2);
    assert.equal(Boolean(view.onAd), ad !== "unavailable");
    assert.equal(view.testReward, ad === "completed");
    assert.equal(Boolean(view.onNext), place < 4);
    assert.equal(Boolean(view.onUpgrade), place === 4);
    const earned = view.rewards.total;
    assert.equal(loadSave("campaign").coins, before + earned);
    if (view.onAd) await Promise.all([game.watchRaceAd(), game.watchRaceAd()]);
    assert.equal(view.adCoins, additional);
    assert.equal(loadSave("campaign").coins, before + earned + additional);
    if (additional) assert.equal(view.onAd, undefined);
    if (ad === "cancelled") assert.equal(view.notice, "Video cancelled.");
    if (ad === "failed") assert.match(view.notice, /could not finish/);
  }
  assert.equal(loadSave("campaign").levels[1].stars, 3);
  assert.equal(stored.get(productionSaveKey), production);
  assert.ok(writes.every(key => key === "downhill-legends-campaign-test-v1"));
});

test("Studio snapshot starts the actual debug countdown with equipped upgrades and never settles production claims", async t => {
  const { location, stored, writes } = equipmentStorage(t);
  const save = defaultSave();
  save.equipment.owned.speed = { handling: 2 };
  save.equipment.equipped = "speed";
  writeSave(save);
  const before = stored.get(productionSaveKey);
  writes.length = 0;
  const { newLevel } = await vite.ssrLoadModule("/tools/level-studio/generate.ts");
  const { playCampaign } = await vite.ssrLoadModule("/tools/level-studio/play.ts");
  const d = newLevel(12);
  const campaign = playCampaign(JSON.stringify(d), []);
  await assert.rejects(new Game({}).start(campaign), /isolated/);
  location.search = "?debug=1&studio=test";
  const raf = Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame");
  Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, value: () => 1 });
  t.after(() => raf ? Object.defineProperty(globalThis, "requestAnimationFrame", raf) : delete globalThis.requestAnimationFrame);
  const game = new Game({});
  game.buildRaceView = () => {};
  game.resize = () => {};
  await game.start(campaign);
  assert.equal(game.mode, "countdown");
  assert.equal(game.activeLevel.id, 12);
  assert.equal(game.sim.player.board, "speed");
  assert.deepEqual(game.sim.player.performance, resolveBoardPerformance(equippedBoard(save)));
  assert.equal(game.sim.racers.length, d.level.course.raceGrid.rivals.length + 1);
  game.sim.coins = 100;
  Object.assign(game.sim.player, { finished: true, place: 1, finishTime: 55, finishElapsed: PHYSICS.finish.sequenceSeconds });
  game.checkEnd();
  assert.equal(game.result.receipt.rewards.collected, 100);
  let view;
  game.hud = { showResult: result => view = result };
  game.renderResult();
  assert.equal(view.testReward, true);
  assert.ok(view.onAd);
  await Promise.all([game.watchRaceAd(), game.watchRaceAd()]);
  assert.equal(view.adCoins, view.rewards.total);
  assert.equal(view.onAd, undefined);
  game.hud = undefined;
  await game.beginRace(12);
  assert.equal(game.mode, "countdown");
  assert.equal(stored.get(productionSaveKey), before);
  assert.deepEqual(writes, []);
});

test("results route a hard-blocked next race to the existing Upgrade action", async t => {
  const { location } = equipmentStorage(t);
  location.search = "?debug=1&campaign=1&progress=garage&ad=unavailable";
  const home = { openGarage() { this.garageOpened = true; } };
  const game = new Game(home);
  game.resize = () => {};
  let view;
  game.hud = {
    showResult(result) { view = result; }, hideOverlay() {}, setHudVisible() {}, showCountdown() {}, updatePowerUps() {},
    setRacerCount() {},
  };
  await game.beginRace(3);
  Object.assign(game.sim.player, { finished: true, place: 1, finishTime: 58, finishElapsed: PHYSICS.finish.sequenceSeconds });
  game.checkEnd();
  await withSaveLock("campaignGarage", () => {});
  assert.equal(typeof view.onUpgrade, "function");
  assert.equal(view.onNext, undefined);
  assert.match(view.nextHint, /Upgrade your skateboard/);
  view.onUpgrade();
  assert.equal(game.mode, "home");
  assert.equal(game.selectedLevel, 4);
  assert.equal(home.garageOpened, true);
});

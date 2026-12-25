import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
import { Object3D, Vector3 } from "three";

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { PHYSICS, POWER_UPS, RACE_RULES } = await vite.ssrLoadModule("/src/config/gameplay.ts");
const { PLAYABLE_LEVEL } = await vite.ssrLoadModule("/src/content/levels.ts");
const { RaceCourse } = await vite.ssrLoadModule("/src/race/course.ts");
const { RaceSim } = await vite.ssrLoadModule("/src/race/race.ts");
const { makeObstacle, sweepObstacle, withinObstacle } = await vite.ssrLoadModule("/src/race/obstacles.ts");
const { debugPlayerBoard } = await vite.ssrLoadModule("/src/app/debug.ts");
const { changeSpeedBoosterQuantity, loadSave } = await vite.ssrLoadModule("/src/persistence/save.ts");
const { poseAttractedCoin } = await vite.ssrLoadModule("/src/rendering/effects.ts");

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

test("stability moderates scrapes, direct fence hits cost more, and recovery restores momentum", () => {
  const scrape = (board, speed, latVel) => {
    const sim = start(cleanCourse(), true, board);
    placeRider(sim, 60, sim.course.fenceLimit - 0.01, speed);
    sim.player.drift.x = latVel;
    sim.update(PHYSICS.step, { steer: -1 }, false);
    return sim;
  };
  const starter = scrape("longboard", 25, 6);
  const handling = scrape("handling", 25, 6);
  const direct = scrape("handling", 3, 6);
  assert.equal(starter.events[0]?.impact, "scrape");
  assert.equal(direct.events[0]?.impact, "direct");
  assert.ok(starter.player.speed < handling.player.speed && handling.player.speed < 22);
  assert.ok(direct.player.speed / 3 < handling.player.speed / 25);
  for (const sim of [starter, handling]) sim.recover(sim.player);
  assert.ok(handling.player.recovery < starter.player.recovery);
  advance(starter, PHYSICS.collision.recoverySeconds, neutral, 120);
  advance(handling, PHYSICS.collision.recoverySeconds, neutral, 120);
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

test("solid obstacle contact separates riders and penalizes sustained contact once", () => {
  const course = cleanCourse();
  const barrier = addObstacle(course, "barrier", 110, 0);
  const sim = start(course);
  placeRider(sim, 109.22, 0, 17);
  const events = advance(sim, 0.2);
  assert.equal(events.filter((e) => e.impact === "direct").length, 1);
  assert.ok(sim.player.speed < 13);
  assert.ok(sim.player.s < barrier.s - barrier.halfLength);
  assert.equal(withinObstacle(barrier, sim.worldOf(sim.player).position, 0), false);
  assert.equal(advance(sim, 0.5).filter((e) => e.type === "bump").length, 0);

  let passed = false;
  for (let i = 0; i < 840; i++) {
    const steer = i < 225 ? -1 : steerToward(sim, 2.8, 4);
    sim.update(PHYSICS.step, { steer }, false);
    assert.equal(withinObstacle(barrier, sim.worldOf(sim.player).position, 0), false);
    passed ||= sim.player.s > barrier.s + barrier.halfLength;
  }
  assert.ok(passed);
});

test("solid obstacle contact penalizes low-speed cone impacts and fast barrier grazes", () => {
  const course = cleanCourse();
  const cone = addObstacle(course, "cone", 100, 0);
  const barrier = addObstacle(course, "barrier", 110, 0);
  const sim = start(course);
  placeRider(sim, 99.2, 0, 9);
  assert.equal(advance(sim, 0.1).filter((e) => e.impact === "light").length, 1);
  assert.equal(withinObstacle(cone, sim.worldOf(sim.player).position, 0), false);
  assert.ok(sim.player.speed < 9);

  placeRider(sim, 109.2, 1.25, 28);
  sim.player.drift.set(0, 0, 0);
  const events = advance(sim, 0.1);
  assert.equal(events.filter((e) => e.impact === "scrape").length, 1);
  assert.equal(sim.player.crashed, false);
  assert.ok(sim.player.speed < 28 && sim.player.drift.x > 0);
  assert.equal(withinObstacle(barrier, sim.worldOf(sim.player).position, 0), false);
});

test("solid obstacle crashes and safe remounts follow the same rules for player and rivals", () => {
  const course = cleanCourse();
  const barrier = addObstacle(course, "barrier", 110, 0);
  const sim = start(course, false);
  placeRider(sim, 109.2, 0, 25);
  const rival = sim.racers[1];
  Object.assign(rival, { s: 109.2, lat: 0, speed: 25, push: 0, y: course.groundHeight(109.2, 0) });
  sim.coins = 3;
  const events = advance(sim, 0.1);
  assert.deepEqual(events.filter((e) => e.type === "crash").map((e) => e.id), [sim.player.id, rival.id]);
  const progress = sim.player.s;
  const crashTime = sim.time;
  advance(sim, 1.3);
  assert.ok([sim.player, rival].every((rider) => rider.remounting));
  assert.equal(sim.player.s, progress);
  assert.ok(Math.abs(sim.player.lat - rival.lat) >= PHYSICS.collision.riderRadius * 2);
  assert.ok([sim.player, rival].every((rider) => !withinObstacle(barrier, sim.worldOf(rider).position, 0)));
  advance(sim, 0.5);
  assert.ok([sim.player, rival].every((rider) => !rider.crashed && sim.pushPhase(rider) >= 0));
  assert.equal(sim.coins, 3);
  assert.ok(sim.time > crashTime && sim.player.s > progress && sim.running);
});

test("continuous fence contact restricts speed until the rider steers away", () => {
  const sim = start();
  placeRider(sim, 280, sim.course.fenceLimit - 0.01, 28);
  sim.player.heading = 0.16;
  const first = advance(sim, 1 / 120, neutral, 120);
  assert.equal(first.filter((e) => e.impact === "scrape").length, 1);
  assert.ok(sim.player.drift.x < 0 && sim.player.speed < 28);
  const held = advance(sim, 4);
  assert.equal(held.filter((e) => e.type === "bump" || e.type === "crash").length, 0);
  assert.equal(sim.player.lat, sim.course.fenceLimit);
  const scrapeSpeed = sim.player.speed;
  assert.ok(scrapeSpeed < sim.player.performance.maxNormalSpeed * PHYSICS.collision.barrierSpeedFraction);
  advance(sim, 0.27, { steer: 1 });
  advance(sim, 1.5);
  assert.ok(!sim.player.scraping && sim.player.speed > scrapeSpeed + 3);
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

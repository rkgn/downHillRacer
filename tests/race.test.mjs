import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { PHYSICS, RACE_RULES } = await vite.ssrLoadModule("/src/config/gameplay.ts");
const { PLAYABLE_LEVEL } = await vite.ssrLoadModule("/src/content/levels.ts");
const { RaceCourse } = await vite.ssrLoadModule("/src/race/course.ts");
const { RaceSim } = await vite.ssrLoadModule("/src/race/race.ts");

const neutral = { steer: 0, jump: false, tuck: false, brake: false };
const alpine = PLAYABLE_LEVEL.course;

function cleanCourse(options = {}) {
  return new RaceCourse({
    ...alpine, spline: { ...alpine.spline, descent: 0 }, bends: [[0, 0], [0, 0]],
    obstacles: [], boosts: [], coins: { ...alpine.coins, count: 0 }, ...options,
  });
}

function start(course = cleanCourse(), singleRider = true) {
  const sim = new RaceSim(course);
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

function placeRider(sim, s, lat, speed) {
  Object.assign(sim.player, { s, lat, speed, y: sim.course.groundHeight(s, lat), push: 0 });
}

test("all riders receive two or three timed push strokes and the launch accelerates progressively", () => {
  const sim = start(cleanCourse(), false);
  const strokes = sim.racers.map(() => 0);
  const contact = sim.racers.map(() => false);
  const { contactStart, contactEnd } = PHYSICS.launch;
  let lastSpeed = 0;
  for (let i = 0; i < 180; i++) {
    sim.update(PHYSICS.step, neutral, false);
    for (const [index, racer] of sim.racers.entries()) {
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

test("fixed steps give the same state at 30 and 120 fps", () => {
  const low = start(new RaceCourse(alpine), false);
  const high = start(new RaceCourse(alpine), false);
  advance(low, 28, neutral, 30, true);
  advance(high, 28, neutral, 120, true);
  const snapshot = (sim) => sim.racers.map(({ s, lat, speed, place }) => [s, lat, speed, place]);
  assert.deepEqual(snapshot(low), snapshot(high));
});

test("grade and tuck affect speed, braking overrides tuck and can powerslide", () => {
  const flat = start();
  const hill = start(cleanCourse({ spline: { ...alpine.spline, descent: 80 } }));
  const tucked = start();
  advance(flat, 8);
  advance(hill, 8);
  advance(tucked, 8, { ...neutral, tuck: true });
  assert.ok(hill.player.speed > flat.player.speed);
  assert.ok(tucked.player.speed > flat.player.speed + 6);
  const speed = tucked.player.speed;
  advance(tucked, 0.3, { ...neutral, tuck: true, brake: true, steer: 0.9 });
  assert.equal(tucked.player.braking, "slide");
  assert.equal(tucked.player.tuck, false);
  assert.ok(tucked.player.speed < speed - 2);
  advance(tucked, 0.3, { ...neutral, brake: true });
  assert.equal(tucked.player.braking, "foot");
});

test("ollies clear low obstacles, ramp launches preserve height and both land", () => {
  const course = cleanCourse();
  course.obstacles.push({ kind: "log", s: 114, lat: 0, radius: 0.6, height: 0.55 });
  const sim = start(course);
  placeRider(sim, 108, 0, 17);
  sim.update(PHYSICS.step, { ...neutral, jump: true }, false);
  assert.equal(sim.player.air, true);
  const events = advance(sim, 1);
  assert.ok(events.some((event) => event.type === "land"));
  assert.ok(!events.some((event) => event.type === "bump" || event.type === "crash"));
  placeRider(sim, course.rampEnd - 0.15, 0, 20);
  sim.update(1 / 60, neutral, false);
  assert.equal(sim.player.rampAir, true);
  assert.ok(sim.player.y > course.groundHeight(sim.player.s, sim.player.lat) + 1);
  assert.ok(advance(sim, 2).some((event) => event.type === "land"));
});

test("glancing, direct, severe and off-road impacts have distinct outcomes", () => {
  const course = cleanCourse();
  const obstacle = { kind: "barrier", s: 110, lat: 0, radius: 0.8, height: 0.8 };
  course.obstacles.push(obstacle);
  const sim = start(course);
  placeRider(sim, 108.7, 0.94, 17);
  const light = advance(sim, 0.3);
  assert.equal(light.filter((e) => e.impact === "light").length, 1);
  assert.ok(sim.player.speed > 12);
  sim.reset();
  sim.start();
  placeRider(sim, 108.7, 0, 17);
  assert.equal(advance(sim, 0.15).filter((e) => e.impact === "direct").length, 1);
  assert.ok(sim.player.speed < 13);
  sim.reset();
  sim.start();
  placeRider(sim, 108.7, 0, 25);
  assert.ok(advance(sim, 0.12).some((event) => event.type === "crash"));
  assert.ok(sim.player.crashed && !sim.player.finished);
  advance(sim, 2);
  assert.equal(sim.player.crashed, false);
  assert.ok(sim.player.speed > 0);
  placeRider(sim, 210, course.definition.roadHalf + 1, 16);
  sim.update(PHYSICS.step, neutral, false);
  assert.equal(sim.player.recovery, PHYSICS.collision.offRoadSeconds);
  assert.equal(sim.running, true);
  advance(sim, 2.5);
  assert.ok(!sim.player.crashed && Math.abs(sim.player.lat) < course.definition.roadHalf);
  sim.reset();
  sim.start();
  placeRider(sim, 280, course.definition.roadHalf - 0.03, 7);
  const scrape = advance(sim, 2, { ...neutral, steer: -1 });
  assert.equal(scrape.filter((event) => event.impact === "scrape").length, 1);
  assert.equal(sim.player.crashed, false);
});

test("pad, near miss, and slipstream benefits use the same physical speed cap", () => {
  const course = cleanCourse();
  course.obstacles.push({ kind: "cone", s: 110, lat: 0, radius: 0.4, height: 0.7 });
  course.boosts.push({ s: 125, lat: 1, halfWidth: 0.6, halfLength: 2.5 });
  const sim = start(course, false);
  placeRider(sim, 108, 1, 22);
  const leader = sim.racers[1];
  Object.assign(leader, { s: 114, lat: 1, speed: 22, push: 0, y: course.groundHeight(114, 1) });
  sim.update(PHYSICS.step, { ...neutral, tuck: true }, false);
  assert.equal(sim.player.drafting, true);
  const events = advance(sim, 2, { ...neutral, tuck: true });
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
  let rivalContact = false;
  for (let i = 0; i < 90 * 60 && !sim.racers.every((racer) => racer.finished); i++) {
    sim.update(1 / 60, neutral, true);
    places.add(sim.rank().map((racer) => racer.id).join());
    rivalMistake ||= sim.racers.some((racer) => !racer.isPlayer && racer.mistakeUntil > sim.time);
    rivalContact ||= sim.events.some((event) => event.id !== "hero" && event.type === "bump");
  }
  assert.ok(places.size > 4);
  assert.ok(rivalMistake && rivalContact);
  assert.ok(sim.racers.every((racer) => racer.finished));
});

test("a clean tucked run through all six Alpine pads can still earn three stars", () => {
  const sim = start(new RaceCourse(alpine));
  let pads = 0;
  for (let i = 0; i < 60 * 60 && !sim.player.finished; i++) {
    const p = sim.player;
    const course = sim.course;
    const pad = course.boosts.find((b) => b.s + p.speed * 0.1 > p.s && b.s - p.s < 24);
    const obstacle = course.obstacles.find((o) => o.s + o.radius + 1 > p.s && o.s - p.s < 17 && Math.abs(o.lat) < 1.4);
    const ramp = p.s > course.rampStart - 20 && p.s < course.rampEnd + 2;
    const target = pad?.lat ?? (ramp ? 3.1 : obstacle ? (obstacle.lat < 0 ? 2 : -2) : 0);
    const steer = Math.max(-1, Math.min(1, (p.lat - target) * 0.9 + p.latVel * 0.15));
    sim.update(1 / 60, { ...neutral, steer, tuck: true }, false);
    pads += sim.events.filter((e) => e.type === "boost").length;
  }
  assert.equal(pads, 6);
  assert.ok(sim.player.finished && sim.player.finishTime <= RACE_RULES.stars.threeSeconds,
    "finish time: " + sim.player.finishTime.toFixed(3));
});

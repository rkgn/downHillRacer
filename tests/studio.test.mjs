import assert from "node:assert/strict";
import { test, after } from "node:test";
import { createServer } from "vite";
const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
after(() => vite.close());
const load = name => vite.ssrLoadModule("/tools/level-studio/" + name + ".ts");
const { fresh, wrap, originals, copy, duplicate, saveDraft, saved, readDraft, fit, nextNumber } = await load("draft");
const { validate, totals } = await load("validate");
const { playCampaign } = await load("play");
const { RaceCourse } = await vite.ssrLoadModule("/src/race/course.ts");
const { difficulties, styles, obstacles, characters, boards, presets } = await load("options");
const { spans, moveRoad, addRoad, resize, shape, connection, jumps, setLock } = await load("roads");
const { items, writeItems, place, request, airborne, makeRamp, rampTypes } = await load("objects");
const { setRivals, setRivalDifficulty } = await load("rivals");
const { generate, batch, preset, newLevel, applyDifficulty } = await load("generate");
const { analyze } = await load("analysis");
const { probeJumps } = await load("simulate");
const { magnetRange } = await load("distribution");

test("7C deterministic equipment comparison with no storage access or draft changes", t => {
  const d = generate({ ...preset("Easy"), seed: 811 }).draft;
  d.level.rewards.rewardedAd = { components: ["collected"], multiplier: 2 };
  const before = JSON.stringify(d), messages = [];
  for (const key of ["localStorage", "sessionStorage"]) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, get() { throw Error("Unexpected " + key); } });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  const report = analyze(d, m => messages.push(m));
  assert.deepEqual(report, analyze(d));
  assert.equal(JSON.stringify(d), before);
  assert.deepEqual(report.errors, []);
  const { economy, runs, rivals } = report.data;
  assert.equal(rivals, 2);
  assert.equal(messages.filter(m => m.startsWith("Race ")).length, runs.length);
  assert.equal(runs.length, 8);
  assert.ok(runs.every(r => r.seconds > 0 && r.place > 0));
  assert.ok(runs[1].seconds > runs[3].seconds + 2 && runs[1].seconds > runs[7].seconds + 1);
  assert.ok(runs[0].hits.obstacle > runs[1].hits.obstacle);
  assert.equal(economy.doubled, economy.base + economy.pickups);
  assert.ok(economy.prices.some(p => p.price === 3200 && p.races === Math.ceil(p.price / economy.base)));
  d.target++;
  assert.equal(analyze(d).data, null);
});

test("7C spaced magnet opportunities, protected starts and varied obstacle spacing", () => {
  const recipe = { ...preset("Expert"), seed: 811, jumps: 2 };
  const { draft } = generate(recipe), track = new RaceCourse(draft.level.course);
  const magnets = track.magnets.map(m => m.s).sort((a, b) => a - b);
  assert.equal(magnets.length, 4);
  assert.ok(magnets.every((s, i) => (!i || s - magnets[i - 1] >= magnetRange - 0.001)
    && track.coins.some(p => p.s > s && p.s - s < magnetRange)));
  assert.ok(magnets.some(s => track.definition.groundCoinTrails.some(t =>
    t.offsets.length > 1 && t.start * track.length > s && t.start * track.length - s <= 16)));
  const positions = track.obstacles.map(o => o.s).sort((a, b) => a - b);
  assert.ok(positions.every((s, i) => s >= 42 && (!positions[i + 2] || positions[i + 2] - s >= 54.99)));
  assert.ok(new Set(positions.slice(1).map((s, i) => Math.round(s - positions[i]))).size > 2);
  const empty = generate({ ...recipe, coins: 0 });
  assert.equal(empty.counts.magnets, 0);
  assert.ok(empty.warnings.some(w => w.includes("Magnets 0/4")));
});

test("7C full grid, landing margins, out-of-zone tilted landings and defeat earnings", () => {
  const d = generate({ ...preset("Expert"), seed: 811, jumps: 2 }).draft;
  const report = analyze(d);
  assert.deepEqual(report.errors, []);
  const { runs, jumps, economy } = report.data;
  assert.equal(report.data.rivals, 7);
  assert.deepEqual(jumps.map(j => j.kind), ["Standard", "Cinematic", "Cinematic", "Tilted"]);
  assert.ok(jumps.every(j => j.trials.length === 12 && j.trials.some(t => t.safe)));
  assert.ok(report.warnings.some(w => w.includes("landing margin")));
  const defeats = runs.filter(r => r.place > 3);
  assert.ok(defeats.length && economy.victory > economy.defeat);
  assert.equal(economy.defeat, defeats.reduce((sum, r) => sum + r.coins, 0) / defeats.length + d.level.rewards.repeat);
  assert.equal(report.data.podium, runs.filter(r => r.place && r.place <= 3).length / runs.length);
  d.level.course.advancedRamps[0].landing.length = 10;
  const tilted = probeJumps(new RaceCourse(d.level.course)).find(j => j.kind === "Tilted");
  assert.ok(tilted.trials.every(t => !t.safe));
});

test("7C local hazards, repeated roads, recovery and inaccessible ground coins", () => {
  const d = fresh(811, "warnings", 93), c = d.level.course;
  c.obstacles = [["cone", 0.08, 0], ["cone", 0.094, 1], ["log", 0.11, -1]];
  c.groundCoinTrails = [{ start: 0.001, end: 0.002, spacing: 4, offsets: [0] }];
  c.magnets = [[0.25, 0], [0.28, 0]];
  const report = analyze(d);
  assert.deepEqual(report.errors, []);
  assert.ok(report.data.sections.some(s => s.includes("Recovery")));
  for (const message of ["Similar riding", "behind the start", "Three obstacles", "Magnet windows"])
    assert.ok(report.warnings.some(w => w.includes(message)), message);
});

test("7C worker processes independent drafts and reports progress and validation failures", async t => {
  const messages = [], old = Object.getOwnPropertyDescriptor(globalThis, "self");
  Object.defineProperty(globalThis, "self", { configurable: true, value: { postMessage: m => messages.push(m) } });
  t.after(() => old ? Object.defineProperty(globalThis, "self", old) : delete globalThis.self);
  await load("analysis.worker");
  const draft = fresh(811, "solo", 91), ramp = makeRamp("opening", 160, rampTypes[0]);
  airborne(ramp, 3, 6, true);
  writeItems(draft, [ramp]);
  self.onmessage({ data: { draft, peers: [] } });
  const first = messages.at(-1).report;
  assert.deepEqual(first.errors, []);
  assert.equal(first.data.rivals, 0);
  assert.ok(first.data.access[1].seen > 0);
  assert.ok(messages.some(m => m.progress));
  draft.target++;
  self.onmessage({ data: { draft, peers: [] } });
  assert.ok(messages.at(-1).report.errors.length);
  assert.ok(first.data.runs.length);
});
for (const [i, tier] of difficulties.entries()) {
  test(tier + " reproducible race and environment budgets", () => {
    const recipe = { ...preset(tier), seed: 811, jumps: Math.min(2, i) }, sample = generate(recipe);
    assert.deepEqual(sample, generate(recipe));
    assert.deepEqual(sample.errors, []);
    assert.equal(sample.counts.jumps, recipe.jumps);
    assert.equal(sample.counts.rivals, recipe.rivals);
    const roads = spans(sample.draft);
    assert.ok(Math.abs(roads.reduce((a, r) => a + r.length, 0) - recipe.target) < 0.001);
    for (const [k, weight] of Object.entries(recipe.weights))
      assert.ok(Math.abs(roads.filter(r => r.environment === k).reduce((a, r) => a + r.length, 0) - recipe.target * weight / 100) < 0.001);
    const track = new RaceCourse(sample.draft.level.course);
    for (const p of [...track.coins, ...track.magnets]) {
      assert.ok(p.s < track.finishS && Math.abs(p.lat) < track.halfWidth(p.s));
      assert.ok(p.airborne || !track.gapAt(p.s));
    }
    assert.equal(track.coins.length, recipe.coins, sample.warnings.join(","));
    assert.equal(track.magnets.length, recipe.magnets);
  });
}
test("independent batch and reported capacity limits", async () => {
  const rows = [];
  for await (const row of batch({ ...preset("Easy"), coins: 5000, seed: 811 }, 3, true)) rows.push(row);
  assert.deepEqual(rows.map(r => r.draft.level.course.stages.seed), [811, 812, 813]);
  assert.ok(rows.every(r => r.warnings.some(w => w.includes("/5000"))));
  assert.notEqual(rows[0].draft.level.course, rows[1].draft.level.course);
});
const { RaceSim } = await vite.ssrLoadModule("/src/race/race.ts");
test("edited draft builds isolated real race without campaign prerequisites", () => {
  const d = fresh(), c = d.level.course;
  d.level.unlock = { totalStars: 100 };
  c.raceGrid.rivals = [copy(originals[0].course.raceGrid.rivals[0])];
  c.groundCoinTrails = [{ start: 0.1, end: 0.12, spacing: 5, offsets: [0] }];
  c.obstacles = [["cone", 0.3, 1]];
  c.stages.stages[0].sections[1].length = 500;
  d.target = 900;
  const campaign = playCampaign(JSON.stringify(d), []);
  assert.equal(campaign.levels[0].unlock, undefined);
  assert.equal(d.level.unlock.totalStars, 100);
  const track = new RaceCourse(campaign.levels[0].course);
  const sim = new RaceSim(track);
  assert.equal(track.length, 900);
  assert.equal(sim.racers.length, 2);
  assert.equal(track.obstacles.length, 1);
  assert.equal(totals(track).ground, 4);
  c.raceGrid.rivals[0].board = "bad";
  assert.throws(() => playCampaign(JSON.stringify(d), []));
});
test("built-in courses retain gameplay definitions", () => {
  const problems = [];
  for (const level of originals) {
    const draft = wrap(level);
    assert.deepEqual(draft.level, copy(level));
    const result = validate(draft);
    if (result.errors.length) problems.push([level.id, ...result.errors]);
  }
  assert.deepEqual(problems, []);
});
test("stage references, roster IDs, prerequisites and unsupported airborne pickups block launch", () => {
  const d = generate({ ...preset("Medium"), jumps: 1 }).draft;
  airborne(d.level.course.stages.connections[0], 1, 6, false);
  for (const mutate of [
    p => p.level.course.stages.connections[0].to = "no-stage",
    p => p.level.course.raceGrid.rivals[0].character = "unknown",
    p => p.level.course.raceGrid.rivals[1].id = p.level.course.raceGrid.rivals[0].id,
    p => p.level.unlock = { levelStars: [{ levelId: 999999, stars: 1 }] },
    p => p.level.course.stages.connections[0].pickups.first = 500,
    p => p.level.course.stages.stages[1].sections[0].length = 1,
    p => p.level.course.stages.stages[0].sections[0].surface = "unsupported",
    p => p.level.course.groundCoinTrails[0].offsets = [1.5]
  ]) {
    const next = copy(d); mutate(next);
    assert.throws(() => playCampaign(JSON.stringify(next), []), String(mutate));
  }
  const peer = duplicate(d); peer.level.id = d.level.id;
  assert.ok(validate(d, [peer]).errors.some(message => message.includes("Duplicate")));
});
test("single biome, solo, no optional objects and explicit infeasible recipes", () => {
  const config = { ...preset("Easy"), roads: 1, weights: { snow: 100, alpine: 0, desert: 0, countryside: 0 }, rivals: 0, coins: 0, magnets: 0, pads: 0, obstacles: 0 };
  const sample = generate(config);
  assert.deepEqual(sample.errors, []);
  assert.deepEqual(spans(sample.draft).map(r => r.environment), ["snow"]);
  assert.equal(sample.counts.rivals, 0);
  assert.equal(sample.counts.ground, 0);
  assert.throws(() => generate({ ...config, target: 10 }));
});
test("Vite transforms the separate dev entry and game bridge", async () => {
  for (const path of ["/tools/level-studio/main.ts", "/tools/level-studio/preview.ts", "/tools/level-studio/inspector.ts",
    "/tools/level-studio/analysisView.ts", "/tools/level-studio/analysis.worker.ts?worker_file&type=module", "/src/main.ts"]) {
    const result = await vite.transformRequest(path);
    assert.ok(result.code.length);
  }
});
test("versioned draft, storage isolation and future fields", () => {
  const draft = fresh();
  draft.level.course.future = { enabled: true };
  const store = { setItem(k, v) { this[k] = v }, getItem(k) { return this[k] } };
  saveDraft(store, draft);
  const next = duplicate(draft);
  next.level.course.future.enabled = false;
  assert.notEqual(next.key, draft.key);
  assert.deepEqual(saved(store), [draft]);
  assert.throws(() => readDraft('{"version":2}'));
});
test("locked section fit and unsafe edits", () => {
  const d = fresh();
  d.target = 900;
  d.locked = ["start"];
  fit(d);
  assert.equal(d.level.course.stages.stages[0].sections[0].length, 400);
  assert.equal(validate(d).course.length, 900);
  for (const edit of [
    c => c.obstacles.push(["cone", 0.5, 100]), c => c.boosts.push([2, 0]), c => c.magnets.push([1, 0]),
    c => c.stages.stages[0].sections[1].id = "start", c => c.stages.connections.push({ from: "opening", to: "absent", kind: "continuous" }),
    c => c.sampleStep = NaN, c => c.raceGrid.rivals.push({}), c => c.finishInset = 1000
  ]) {
    const bad = copy(d); edit(bad.level.course); assert.ok(validate(bad).errors.length, String(edit));
  }
});

test("one-click defaults, automatic identities and populated catalogues", () => {
  const a = newLevel(10), b = newLevel(11);
  assert.equal(a.target, 1000);
  assert.equal(a.difficulty, "Easy");
  assert.equal(a.level.order, 10);
  assert.notEqual(a.key, b.key);
  assert.equal(nextNumber([a, b]), 12);
  assert.equal(nextNumber([b]), 10);
  assert.ok(validate(newLevel(9)).errors.some(s => s.includes("production")));
  assert.deepEqual(validate(a).errors, []);
  assert.equal(spans(a)[0].environment, "alpine");
  assert.equal(Object.keys(styles).length, 4);
  assert.equal(characters.length, 4);
  assert.ok(boards.length >= 3 && obstacles.includes("rock"));
  const layout = a.level.course.stages;
  const old = copy(layout.stages[0].sections);
  applyDifficulty(a, "Expert");
  assert.notDeepEqual(old, layout.stages[0].sections);
  assert.equal(a.level.course.raceGrid.rivals.length, presets.Expert.rivals);
  assert.equal(a.level.course.obstacles.length, presets.Expert.obstacles);
  assert.equal(validate(a).course.coins.length, presets.Expert.coins);
});
function fourRoads() {
  const d = newLevel(12);
  writeItems(d, []); d.starterObjects = false;
  resize(d, 0, 200);
  addRoad(d, 200, "desert");
  addRoad(d, 300, "snow");
  addRoad(d, 300, "countryside");
  return d;
}
test("road-local placement, reorder, shortened roads and round trip through actual game", () => {
  const d = fourRoads(), road = spans(d)[1], track = new RaceCourse(d.level.course), list = [];
  const p = { ...request(road, "Obstacle"), type: "rock", bySpacing: true, spacing: 40, start: 10, end: 90 };
  place(track, road, list, p);
  assert.deepEqual(list.map(o => o.distance), [10, 50, 90]);
  place(track, road, list, { ...request(road, "Coins"), start: 105, end: 125, quantity: 12, lines: 3, before: true });
  place(track, road, list, { ...request(road, "Ramp"), start: 135, end: 190 });
  writeItems(d, list);
  assert.deepEqual(validate(d).errors, []);
  moveRoad(d, 1, 2); writeItems(d, list);
  const reopened = readDraft(JSON.stringify(d));
  assert.deepEqual(reopened, copy(d));
  const c = new RaceCourse(playCampaign(JSON.stringify(reopened), []).levels[0].course);
  assert.equal(c.length, 1000);
  assert.equal(c.coins.length, 12);
  assert.equal(c.magnets.length, 1);
  assert.equal(c.ramps.length, 1);
  assert.ok(c.magnets[0].s < c.coins[0].s);
  assert.ok(items(reopened).every(o => o.road === road.id));
  assert.deepEqual(c.obstacles.map(o => Math.round(o.s)), [510, 550, 590]);
  resize(d, 2, 70); writeItems(d, list);
  assert.ok(validate(d).errors.some(m => m.includes("Road 3")));
  assert.deepEqual(items(d).map(o => o.distance), items(reopened).map(o => o.distance));
  assert.throws(() => playCampaign(JSON.stringify(d), []));
});
test("fit preserves locked roads and jumps, custom bends compile, both benchmark jumps work", () => {
  for (const jump of jumps) {
    const d = fourRoads(), layout = d.level.course.stages;
    shape(d, 0, "Mixed Curves"); connection(d, 1, jump);
    assert.deepEqual(validate(d).errors, []);
    const road = layout.stages[0]; setLock(d, road, true); d.target = 1200;
    fit(d);
    assert.equal(spans(d)[0].length, 200);
    assert.deepEqual(validate(d).errors, []);
    d.target = 100; assert.throws(() => fit(d));
  }
});
test("rival counts and customization go through RaceSim and leave the player's board automatic", () => {
  const d = newLevel(10);
  for (const n of [0, 3, 10, 64]) {
    setRivals(d, n);
    const sim = new RaceSim(new RaceCourse(d.level.course));
    assert.equal(sim.racers.length, n + 1);
    assert.equal(new Set(sim.racers.map(r => r.id)).size, n + 1);
  }
  setRivals(d, 3); d.manualBoards = true;
  const grid = d.level.course.raceGrid;
  grid.rivals[1].character = "hero"; grid.rivals[1].board = "speed";
  setRivalDifficulty(d, "Hard");
  assert.equal(grid.rivals[1].board, "speed");
  assert.equal(grid.rivals[1].driving.preferredSpeed, presets.Hard.pace);
  assert.equal(grid.player, undefined);
  assert.throws(() => setRivals(d, 65));
});
test("airborne presets, actual pickups, unsupported flight and malicious placement", () => {
  const d = fourRoads(), layout = d.level.course.stages;
  connection(d, 1, jumps[0]); airborne(layout.connections[1], 3, 8, true);
  const ramp = makeRamp(spans(d)[0].id, 55, rampTypes[0]);
  airborne(ramp, 3, 6, true); writeItems(d, [ramp]);
  const result = validate(d);
  assert.deepEqual(result.errors, []);
  assert.ok(totals(result.course).air >= 24);
  assert.equal(result.course.magnets.length, 2);
  layout.connections[1].pickups.count = 200;
  assert.throws(() => playCampaign(JSON.stringify(d), []));
});
test("generator rejects bad shares, reports overcrowding and validates independent layouts", () => {
  assert.throws(() => generate({ ...preset("Medium"), roads: 2 }));
  const short = generate({ ...preset("Easy"), jumps: 5 });
  assert.ok(short.warnings.some(w => w.includes("2/5")));
  assert.equal(short.counts.jumps, 2);
  for (const tier of difficulties) for (const seed of [0, 17, 28]) {
    const r = { ...preset(tier), seed, jumps: 1 }, sample = generate(r);
    assert.deepEqual(sample.errors, [], tier + " " + seed);
    const track = new RaceCourse(sample.draft.level.course);
    for (const o of track.obstacles) {
      assert.ok(o.s > 35 && o.s < track.finishS - 20);
      assert.ok(Math.abs(o.lat) + o.halfWidth < track.halfWidth(o.s));
      assert.ok(track.gaps.every(g => o.s < g.checkpoint || o.s > g.end + g.definition.landing.length));
    }
  }
});

test("starter objects leave room for a different final road after reorder", () => {
  for (const seed of [2, 3, 5, 7]) {
    const { draft } = generate({ ...preset("Easy"), seed, roads: 4, weights: { alpine: 20, desert: 20, snow: 30, countryside: 30 } });
    const list = items(draft);
    moveRoad(draft, 0, 3); writeItems(draft, list);
    assert.deepEqual(validate(draft).errors, []);
    assert.equal(new RaceCourse(draft.level.course).coins.length, 60);
  }
});

test("form handlers create a four-road saved draft without manual identifiers", async t => {
  // Minimal Node element doubles only. No browser, rendering or game server.
  class Element {
    constructor(tag) { this.tag = tag; }
    children = []; style = {}; dataset = {}; classList = { toggle() { } };
    append(...nodes) {
      for (const child of nodes) if (typeof child === "object") {
        this.children.push(child); child.parentElement = this;
      }
    }
    add(option) { this.append(option); }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    querySelectorAll(tag) { return this.children.flatMap(child => [...(child.tag === tag ? [child] : []), ...child.querySelectorAll(tag)]); }
    reportValidity() { return true; }
    setAttribute() { }
    get valueAsNumber() { return Number(this.value); }
  }
  const ids = {}, get = id => ids[id] ??= new Element("div");
  get("section").append(get("panel"));
  const storage = { getItem(k) { return this[k] }, setItem(k, v) { this[k] = v } };
  for (const [key, value] of Object.entries({
    document: { createElement: tag => new Element(tag), getElementById: get }, Option: class extends Element {
      constructor(label, value) { super("option"); this.textContent = label; this.value = value; }
    }, window: {}, localStorage: storage, confirm: () => true
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  await load("main");
  const click = (label, host = "panel") => {
    const control = get(host).querySelectorAll("button").find(b => b.textContent === label);
    assert.ok(control && !control.disabled, label); control.onclick();
  };
  const change = (name, value, i = 0) => {
    const label = get("panel").querySelectorAll("label").filter(l => l.textContent === name)[i];
    assert.ok(label, name);
    const input = label.children[0]; input.value = String(value); input.onchange();
  };
  get("new").onclick();
  assert.equal(get("play").disabled, false);
  assert.equal(get("panel").querySelectorAll("select").length, 2);
  click("Roads", "tabs");
  change("Length (m)", 200);
  for (const [i, environment, length] of [[1, "desert", 200], [2, "snow", 300], [3, "countryside", 300]]) {
    click("Add Road"); change("Environment", environment, i); change("Length (m)", length, i);
  }
  click("Move Down");
  click("Obstacles & Collectibles", "tabs");
  click("Rivals", "tabs"); change("Number of Rivals", 0); change("Number of Rivals", 10);
  change("Character", "zip"); change("Skateboard", "handling");
  click("Unlock & Rewards", "tabs"); change("Replay Bonus (coins)", 25);
  assert.equal(get("play").disabled, false, get("validation").textContent);
  get("save").onclick();
  const [d] = saved(storage);
  assert.deepEqual(spans(d).map(r => [r.environment, r.length]), [["desert", 200], ["alpine", 200], ["snow", 300], ["countryside", 300]]);
  assert.equal(d.level.rewards.repeat, 25);
  assert.equal(d.level.course.raceGrid.rivals.length, 10);
  assert.equal(d.level.course.raceGrid.rivals[0].board, "handling");
  assert.equal(d.level.course.raceGrid.rivals[0].character, "zip");
  click("Generate & Playtest", "tabs");
  for (const control of get("panel").querySelectorAll("select")) assert.ok(control.children.length);
  click("Generate");
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(get("play").disabled, false, get("validation").textContent);
  get("save").onclick();
  assert.equal(saved(storage).length, 2);
});

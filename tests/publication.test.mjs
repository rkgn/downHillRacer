import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtemp, readFile, writeFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createServer } from "vite";
import { publish } from "../tools/publish.mjs";

const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
after(() => vite.close());
const { plan, review, editPublished } = await vite.ssrLoadModule("/tools/level-studio/publication.ts");
const { loadCampaign, PRODUCTION_CAMPAIGN, PLAYABLE_LEVEL } = await vite.ssrLoadModule("/src/content/levels.ts");
const { newLevel, generate, preset, batch } = await vite.ssrLoadModule("/tools/level-studio/generate.ts");
const { duplicate, originals, wrap, saveDraft, saved } = await vite.ssrLoadModule("/tools/level-studio/draft.ts");
const { homeStateFromSave } = await vite.ssrLoadModule("/src/home/home.ts");
const { loadSave, defaultSave } = await vite.ssrLoadModule("/src/persistence/save.ts");

const empty = { version: 1, chapters: [], entries: [] };
const pack = (...drafts) => JSON.parse(JSON.stringify({ version: 1, drafts, playtestApproved: true }));
const needs = id => ({ levelStars: [{ levelId: id, stars: 1 }] });
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "downhill-"));
  const file = join(dir, "published.json");
  await writeFile(file, JSON.stringify(empty));
  t.after(async () => { await unlink(file); await rmdir(dir); });
  const messages = [];
  return {
    run: (pkg, flags = { apply: true }) => publish(plan, file, pkg, flags, line => messages.push(line)),
    messages, read: () => readFile(file, "utf8")
  };
}

test("one reviewed generated batch fills the path around Alpine and progresses on a fresh save", async t => {
  const { run, read } = await fixture(t);
  const { settleRace, claimTesterCoins, claimRewardedAd } = await vite.ssrLoadModule("/src/persistence/campaign.ts");
  const { newAttemptId } = await vite.ssrLoadModule("/src/persistence/save.ts");
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const originalLevels = PRODUCTION_CAMPAIGN.levels;
  const storage = { getItem: k => storage[k], setItem: (k,v) => { storage[k] = v; } };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  t.after(() => {
    PRODUCTION_CAMPAIGN.levels = originalLevels;
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  const recipe = { ...preset("Easy", 1), seed: 811, rivals: 3 };
  for await (const row of batch(recipe, 9, false, new Set([9]))) {
    assert.deepEqual(row.errors, []);
    saveDraft(storage, row.draft);
  }
  const drafts = saved(storage).sort((a,b) => a.level.id - b.level.id);
  assert.deepEqual(drafts.map(d => d.level.id), [1,2,3,4,5,6,7,8,10]);
  drafts[0].level.rewards.rewardedAd = { components: ["repeat"], multiplier: 2, maximumPlace: 1 };
  const pkg = pack(...drafts.reverse());
  await run(pkg, {});
  assert.equal(await read(), JSON.stringify(empty));
  await run(pkg);
  const registry = JSON.parse(await read());
  assert.equal(registry.entries.length, 9);
  assert.ok(registry.entries.every(e => !e.level.rewards.rewardedAd));
  assert.ok(!registry.entries.some(e => e.level.id === 9));
  PRODUCTION_CAMPAIGN.levels = loadCampaign(registry).levels;
  assert.equal(PRODUCTION_CAMPAIGN.levels.find(l => l.id === 9).course, PLAYABLE_LEVEL.course);
  const home = () => homeStateFromSave(loadSave());
  assert.deepEqual(home().levels.map(l => l.id), [1,2,3,4,5,6,7,8,9,10]);
  const finish = (levelId, place) => ({ levelId, place, field: 4, attemptId: newAttemptId(), pickups: 4, seconds: 60 });
  const loss = finish(1, 4);
  const base = loadSave().coins;
  await settleRace("tester", loss);
  await assert.rejects(claimTesterCoins("production", loss.attemptId), /isolated/);
  const claims = await Promise.all([1,2].map(() => claimTesterCoins("tester", loss.attemptId)));
  assert.equal(claims.reduce((sum,c) => sum + c, 0), 4);
  assert.equal(loadSave("tester").coins, base + 8);
  assert.equal(loadSave().coins, base);
  for (let id = 1; id <= 10; id++) {
    assert.equal(home().selectedLevel, id);
    assert.deepEqual(home().levels.map(l => l.unlocked), home().levels.map(l => l.id <= id));
    await settleRace("production", finish(id, 3));
    assert.equal(home().selectedLevel, id);
    const win = finish(id, 2);
    const receipt = await settleRace("production", win);
    assert.equal(receipt.rewards.adBonus, receipt.rewards.total);
    const request = { kind: "race-coins", attemptId: win.attemptId };
    const provider = { available: () => true, show: async () => "completed" };
    assert.equal((await claimRewardedAd("production", provider, request)).coins, receipt.rewards.total);
    assert.equal((await claimRewardedAd("production", provider, request)).coins, 0);
  }
  await settleRace("production", finish(1, 4));
  assert.ok(home().levels.every(l => l.stars === 2 && l.unlocked));
  assert.equal(home().selectedLevel, 10);
});

test("preview and single publication isolate drafts and preserve built-in Alpine", async t => {
  const { run, read, messages } = await fixture(t);
  const pkg = pack(newLevel(10)), snapshot = structuredClone(pkg);
  await run(pkg, {});
  assert.equal(await read(), JSON.stringify(empty));
  assert.match(messages.join(" "), /Add Level 10.*Preview only/s);
  await run(pkg);
  assert.deepEqual(pkg, snapshot);
  const data = JSON.parse(await read());
  assert.equal(data.entries[0].revision, 1);
  assert.equal(data.entries[0].key, undefined);
  const campaign = loadCampaign(data);
  assert.equal(campaign.levels[0], PLAYABLE_LEVEL);
  assert.deepEqual(campaign.levels[1].course, pkg.drafts[0].level.course);
  assert.equal(PRODUCTION_CAMPAIGN.levels.length, 1);
});

test("command defaults to a read-only preview and warnings allow publication", async t => {
  const d = newLevel(27);
  d.level.course.raceGrid.seed = 1;
  d.level.course.stages.seed = 2;
  const dir = await mkdtemp(join(tmpdir(), "preview-"));
  const path = join(dir, "review package.json");
  await writeFile(path, JSON.stringify(pack(d)));
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const preview = execFileSync(process.execPath, ["tools/publish.mjs", path], { encoding: "utf8" });
  assert.match(preview, /Add Level 27.*Warning.*Preview only/s);
  const { run, read } = await fixture(t);
  await run(pack(d));
  assert.equal(JSON.parse(await read()).entries.length, 1);
});

test("batch publication resolves prerequisites regardless of selection order and pages the path", async t => {
  const { run, read } = await fixture(t);
  const a = newLevel(10), b = newLevel(11), c = newLevel(101);
  b.level.unlock = needs(10);
  await run(pack(c, b, a));
  const campaign = loadCampaign(JSON.parse(await read()));
  const save = defaultSave();
  save.levels[9].stars = 2;
  assert.equal(homeStateFromSave(save, { campaign }).currentLevel, 10);
  const page = homeStateFromSave(save, { campaign, selectedLevel: 11 });
  assert.equal(page.levels[0].unlocked, false);
  assert.equal(page.previousPage, 10);
  assert.equal(page.nextPage, 101);
  save.levels[10] = { stars: 1, bestTime: 72, status: "completed" };
  const next = homeStateFromSave(save, { campaign });
  assert.equal(next.currentLevel, 11);
  assert.equal(next.levels[0].unlocked, true);
  assert.equal(next.levels[1].id, undefined);
});

test("updates require explicit intent, current revision and separate replacement confirmation", async t => {
  const { run, read } = await fixture(t);
  const b = newLevel(11);
  b.level.unlock = needs(10);
  await run(pack(newLevel(10), b));
  const before = await read();
  await assert.rejects(run(pack(newLevel(10)), { apply: true, replace: true }), /Already published/);
  const edit = editPublished(10, JSON.parse(before));
  edit.level.name = "Revised race";
  assert.equal(duplicate(edit, 12).update, undefined);
  await assert.rejects(run(pack(edit)), /--replace/);
  assert.equal(await read(), before);
  const flags = { apply: true, replace: true };
  await run(pack(edit), flags);
  const data = JSON.parse(await read());
  assert.equal(data.entries[0].revision, 2);
  assert.equal(data.entries[0].level.id, 10);
  assert.equal(data.entries[0].level.name, "Revised race");
  assert.deepEqual(data.entries[1].level.unlock, needs(10));
  await assert.rejects(run(pack(edit), flags), /out of date/);
  assert.equal(review([editPublished(9, empty)], empty).next.entries[0].revision, 2);
});

test("bad input leaves the complete original file untouched even with valid siblings", async t => {
  const { run, read } = await fixture(t);
  await run(pack(newLevel(10)));
  const before = await read(), pkg = pack(newLevel(11), newLevel(12));
  for (const change of [
    (d, p) => p.version++, (d, p) => p.playtestApproved = false, d => d.version++,
    d => d.level.id = 11, d => d.level.order = 11, d => delete d.level.name,
    d => d.level.course.stages.stages[0].environment = "missing",
    d => d.level.course.stages.stages[0].sections[0].length = -1,
    d => d.level.course.obstacles = [["unknown", 0.5, 0]],
    d => d.level.course.groundCoinTrails[0].spacing = 0,
    d => d.level.course.raceGrid.rivals[0].board = "unknown",
    d => d.level.course.raceGrid.rivals[0].character = "unknown",
    d => d.level.equipment = { mode: "hard", minimumPR: 9999 },
    d => d.level.rewards.podium[1] = -1, d => d.level.rewards.perPickup = 5,
    d => d.level.rewards.rewardedAd = { components: ["repeat"], multiplier: 3 },
    d => d.level.unlock = needs(1), d => d.level.unlock = { totalStars: 10 },
    d => d.chapter.unlock = { totalStars: 3 }
  ]) {
    const bad = structuredClone(pkg);
    change(bad.drafts[1], bad);
    await assert.rejects(run(bad), String(change));
    assert.equal(await read(), before);
  }
  assert.throws(() => loadCampaign({ ...empty, version: 2 }));
});

test("real staged layouts retain bridge assets, and missing jump destinations block publication", () => {
  const zones = duplicate(wrap(originals.find(l => l.course.road)), 10);
  delete zones.level.unlock;
  const result = review([zones], empty);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(loadCampaign(result.next).levels[1].course, zones.level.course);
  const jump = generate({ ...preset("Medium", 11), jumps: 1, seed: 811 }).draft;
  jump.level.course.stages.connections.find(c => c.kind === "airborne").to = "absent";
  assert.ok(review([jump], empty).errors.length);
});

test("course parsing is deferred until race access", () => {
  const data = review([newLevel(10)], empty).next;
  data.entries[0].course = "invalid";
  const campaign = loadCampaign(data);
  assert.equal(homeStateFromSave(defaultSave(), { campaign }).levels[9].id, 10);
  assert.throws(() => campaign.levels[1].course);
});

test("existing production save survives additions and replacement without writes", t => {
  const saved = defaultSave();
  saved.coins = 572;
  saved.equipment = { equipped: "speed", owned: { longboard: {}, speed: { handling: 1 } } };
  saved.levels[9] = { stars: 3, bestTime: 50, status: "completed" };
  saved.campaign.firstCompletions[9] = true;
  saved.campaign.raceClaims["a".repeat(32)] = { levelId: 9, adBonus: 50, adClaimed: true };
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const levels = PRODUCTION_CAMPAIGN.levels;
  t.after(() => {
    PRODUCTION_CAMPAIGN.levels = levels;
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => JSON.stringify(saved) } });
  const edit = editPublished(9, empty), second = newLevel(10);
  edit.level.unlock = needs(8);
  const result = review([newLevel(8), edit, second], empty);
  assert.deepEqual(result.errors, []);
  PRODUCTION_CAMPAIGN.levels = loadCampaign(result.next).levels;
  const actual = loadSave();
  assert.deepEqual(actual.levels[9], saved.levels[9]);
  assert.equal(actual.campaign.unlockedLevels[9], true);
  assert.deepEqual(actual.campaign.firstCompletions, saved.campaign.firstCompletions);
  assert.deepEqual(actual.campaign.raceClaims, saved.campaign.raceClaims);
  assert.equal(actual.coins, 572);
  assert.equal(actual.equipment.equipped, "speed");
  assert.equal(actual.equipment.owned.speed.handling, 1);
  assert.deepEqual(actual.levels[10], { stars: 0, bestTime: null, status: "current" });
});

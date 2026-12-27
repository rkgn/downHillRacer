import { mulberry32 } from "../../src/shared/math";
import { RaceCourse } from "../../src/race/course";
import { magnetRange } from "./distribution";
import { copy, fresh, numberLevel, type Draft } from "./draft";
import { clear, makeRamp, rampTypes, trail, writeItems, type Item } from "./objects";
import { difficulties, difficulty, environments, limits, obstacles, presets, randomSeed, styles, type Difficulty, type Environment } from "./options";
import { addRoad, configure, connection, jumps, shape, spans } from "./roads";
import { setRivals, setRivalDifficulty } from "./rivals";
import { validate, totals } from "./validate";

export interface Recipe {
  seed: number; number: number; target: number; difficulty: Difficulty;
  weights: Record<Environment, number>; roads: number; jumps: number; ramps: number;
  obstacles: number; coins: number; magnets: number; pads: number; rivals: number; magnetBeforeLines: boolean;
}
export function preset(tier: Difficulty, number = 10, target = 1000): Recipe {
  const p = presets[tier], scale = (n: number) => Math.round(n * target / 1000);
  return {
    seed: randomSeed(), number, target, difficulty: tier, weights: { alpine: 40, desert: 30, snow: 30, countryside: 0 },
    roads: 3, jumps: 0, ramps: scale(p.ramps), obstacles: scale(p.obstacles), coins: scale(p.coins),
    magnets: scale(p.magnets), pads: scale(2), rivals: p.rivals, magnetBeforeLines: true
  };
}
function plan(r: Recipe) {
  const valid = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;
  if (!valid(r.roads, 1, limits.roads) || r.target < limits.minRoad * r.roads || r.target > limits.length)
    throw Error("Allow at least 20 m per road and up to 30,000 m in total.");
  if (!valid(r.jumps, 0, limits.roads - 1)) throw Error("Choose up to 63 jumps.");
  if (!valid(r.coins, 0, limits.coins) || !valid(r.ramps, 0, limits.ramps) || ![r.magnets, r.pads, r.obstacles].every(n => valid(n, 0, limits.objects)))
    throw Error("Choose up to 5,000 coins, 60 ramps and 500 of each other object.");
  const active = environments.filter(k => r.weights[k] > 0);
  const total = active.reduce((n, k) => n + r.weights[k], 0);
  if (Math.abs(total - 100) > 0.001) throw Error("Environment percentages must add up to 100%.");
  if (active.length > r.roads) throw Error("Add a road for each environment or set unused percentages to zero.");
  const rows = active.map(environment => ({ environment, length: r.target * r.weights[environment] / 100 }));
  while (rows.length < r.roads) {
    const i = rows.findIndex(s => s.length === Math.max(...rows.map(x => x.length)));
    rows[i].length /= 2; rows.splice(i + 1, 0, { ...rows[i] });
  }
  if (rows.some(s => s.length < limits.minRoad)) throw Error("Increase the smallest environment share to give each road 20 m.");
  return rows;
}
export function populate(d: Draft, r: Recipe) {
  d.generationRequest = { coins: r.coins, magnets: r.magnets, obstacles: r.obstacles, ramps: r.ramps, jumps: r.jumps, pads: r.pads };
  writeItems(d, []);
  const track = new RaceCourse(d.level.course), roads = spans(d), list: Item[] = [], notes: string[] = [];
  const random = mulberry32(r.seed), tier = presets[r.difficulty];
  // Reserve a clear launch and finish. Use the compiler's actual gap windows
  // and road widths, then pack trails only in the remaining open runs.
  // Each road may be moved to the start or finish later.
  const startBuffer = Math.max(24, 16 + Math.ceil(r.rivals / 2) * 3);
  const endBuffer = d.level.course.finishInset + 6;
  const slots = roads.flatMap(road => Array.from({ length: Math.floor(road.length / 4) }, (_, i) => ({ road, s: 4 * i + 2 })))
    .filter(({ road, s }) => s >= startBuffer && s < road.length - endBuffer && road.start + s >= 42 && road.start + s < track.finishS - 25);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));[slots[i], slots[j]] = [slots[j], slots[i]];
  }
  function report(name: string, n: number, goal: number) {
    if (n !== goal) notes.push(name + " " + n + "/" + goal + " · leave more clear road or reduce the quantity.");
  }
  let ramps = 0, hazards = 0, pads = 0, coins = 0, magnets = 0;
  for (const { road, s } of slots) {
    if (ramps >= r.ramps) break;
    const item = makeRamp(road.id, s, rampTypes[ramps === 0 ? 0 : 1 + (ramps % 2)], "ramp-" + ramps);
    if (s + 70 < road.length - endBuffer && road.start + s + 75 < track.finishS - 10 && clear(track, road, list, item)) { list.push(item); ramps++; }
  }
  for (const { road, s } of slots) {
    if (hazards >= r.obstacles && pads >= r.pads) break;
    const point = { road: road.id, distance: s, x: (hazards % 2 ? 1 : -1) * 1.45 };
    const item: Item = hazards < r.obstacles ? { ...point, kind: "Obstacle", type: obstacles[hazards % obstacles.length] } :
      { ...point, kind: "Speed Pad", x: 0 };
    if (!clear(track, road, list, item) || list.some(o => o.road === road.id && Math.abs(o.distance - s) < 16)) continue;
    if (item.kind === "Obstacle") {
      // Keep the centre escape route open and limit bursts without a regular spacing grid.
      const nearby = list.filter(o => o.kind === "Obstacle" && o.road === road.id && Math.abs(o.distance - s) < 55);
      if (nearby.some(a => nearby.some(b => a !== b && Math.abs(a.distance - b.distance) < 55))) continue;
    }
    list.push(item); if (item.kind === "Obstacle") hazards++; else pads++;
  }
  let runs = 0;
  for (const { road, s } of slots) {
    if (coins >= r.coins || runs >= limits.objects) break;
    const lines = Math.min(tier.lines, r.coins - coins);
    const pattern = lines === 1 ? "Straight" : runs % 2 ? "Staggered" : "Curved";
    for (let n = Math.min(8, Math.floor((r.coins - coins) / lines)); n >= 1; n--) {
      const end = s + (n - 1) * 4 + (pattern === "Staggered" ? 3 : 0) + 0.1;
      if (end >= road.length - endBuffer || road.start + end >= track.finishS - 12) continue;
      const item = trail(road.id, s, end, 4, lines, pattern);
      if (!clear(track, road, list, item)) continue;
      list.push(item); coins += n * lines; runs++;
      break;
    }
  }
  const trails = list.flatMap(o => o.kind === "Coins" ? [{
    s: roads.find(a => a.id === o.road)!.start + o.distance, rows: o.trail.offsets.length,
    size: Math.ceil((o.end - o.distance) / o.trail.spacing) * o.trail.offsets.length
  }] : []);
  const candidates = slots.flatMap(({ road, s }) => {
    const at = road.start + s;
    const ahead = trails.filter(t => t.s > at && t.s - at < magnetRange);
    if (!ahead.length) return [];
    const x = (r.difficulty === "Expert" ? 1.6 : r.difficulty === "Hard" ? 1 : 0.5) * (random() < 0.5 ? -1 : 1);
    const item: Item = { kind: "Magnet", road: road.id, distance: s, x };
    if (!clear(track, road, list, item)) return [];
    const score = ahead.reduce((sum, t) => sum + t.size * (1 - (t.s - at) / magnetRange)
      + (r.magnetBeforeLines && t.rows > 1 && t.s - at <= 16 ? 100 : 0), 0);
    return [{ at, score, item }];
  });
  // Best-scoring non-overlapping intervals. Prefer meeting the request when space permits.
  candidates.sort((a, b) => a.at - b.at);
  const previous = candidates.map(({ at }, i) => {
    while (i && at - candidates[i - 1].at < magnetRange) i--;
    return i;
  });
  const scores = new Float64Array(candidates.length + 1), choices: Uint8Array[] = [];
  for (let k = 0; k < r.magnets; k++) {
    const last = scores.slice(), take = new Uint8Array(scores.length);
    candidates.forEach(({ score }, i) => {
      const value = last[previous[i]] + 1e6 + score;
      take[i + 1] = Number(value > scores[i]);
      scores[i + 1] = Math.max(value, scores[i]);
    });
    if (scores.at(-1) === last.at(-1)) break;
    choices.push(take);
  }
  for (let i = candidates.length, k = choices.length; i && k;) {
    if (!choices[k - 1][i]) { i--; continue; }
    list.push(candidates[i - 1].item); magnets++; k--; i = previous[i - 1];
  }
  writeItems(d, list);
  report("Coins", coins, r.coins); report("Magnets", magnets, r.magnets); report("Obstacles", hazards, r.obstacles);
  report("Speed pads", pads, r.pads); report("Ramps", ramps, r.ramps);
  return notes;
}
export function starterObjects(d: Draft) {
  const r = preset(difficulty(d.difficulty), d.level.id, spans(d).reduce((a, s) => a + s.length, 0));
  r.seed = d.level.course.stages!.seed;
  r.rivals = d.level.course.raceGrid?.rivals.length ?? r.rivals;
  r.jumps = d.level.course.stages!.connections.filter(link => link.kind === "airborne").length;
  d.starterObjects = true;
  return populate(d, r);
}
export function applyDifficulty(d: Draft, tier: Difficulty) {
  const layout = d.level.course.stages!;
  d.difficulty = tier; d.manualBoards = false;
  layout.stages.forEach((r, i) => {
    if (r.sections.some(s => d.locked.includes(s.id))) return;
    for (const s of r.sections) for (const p of s.profile) p.grade = -presets[tier].slope / 100;
    shape(d, i, presets[tier].curve);
  });
  setRivalDifficulty(d, tier); setRivals(d, presets[tier].rivals);
  return starterObjects(d);
}
export function generate(r: Recipe) {
  const rows = plan(r), random = mulberry32(r.seed);
  const d = fresh(r.seed, "generated-" + r.number + "-" + r.seed, r.number);
  numberLevel(d, r.number); d.difficulty = r.difficulty; d.target = r.target; d.defaultEnvironment = rows[0].environment;
  const layout = d.level.course.stages!;
  layout.stages = [];
  let heading = 0;
  for (const [i, row] of rows.entries()) {
    const road = addRoad(d, row.length, row.environment, "road-" + i);
    configure(d, road).direction = Math.abs(heading) > 5 ? -Math.sign(heading) : random() < 0.5 ? -1 : 1;
    shape(d, i, presets[r.difficulty].curve);
    heading += road.sections.reduce((sum, s) => sum + (s.turn?.degrees ?? 0), 0);
  }
  let placed = 0;
  for (let i = 0; i < rows.length - 1 && placed < r.jumps; i++) {
    if (rows[i].length < (layout.connections[i - 1]?.kind === "airborne" ? 158 : 110) || rows[i + 1].length < 90) continue;
    connection(d, i, jumps[placed % jumps.length]); placed++;
  }
  d.level.setting = rows.map(s => styles[s.environment].name).join(" / ");
  setRivals(d, r.rivals);
  const notes = populate(d, r);
  if (placed < r.jumps) notes.push("Jumps " + placed + "/" + r.jumps + " · add a landing road per jump or lengthen the approach and landing roads.");
  const { course, errors, warnings } = validate(d);
  return { draft: d, counts: course && totals(course), errors, warnings: [...warnings, ...notes] };
}
export function newLevel(number: number) {
  const r = preset("Easy", number);
  const d = generate({ ...r, roads: 1, weights: { alpine: 100, desert: 0, snow: 0, countryside: 0 } }).draft;
  d.key = crypto.randomUUID(); d.level.course.stages!.id = d.key; d.starterObjects = true;
  return d;
}
export function batchNumbers(start: number, size: number, published: ReadonlySet<number>) {
  if (!Number.isInteger(size) || size < 1 || size > limits.batch) throw Error("Choose 1–100 levels.");
  const numbers: number[] = [];
  for (let n = start; numbers.length < size; n++) {
    if (!Number.isSafeInteger(n) || n < 1) throw Error("Choose a valid starting level number.");
    if (!published.has(n)) numbers.push(n);
  }
  return numbers;
}
export async function* batch(recipe: Recipe, size: number, progressive: boolean, published = new Set<number>()) {
  const numbers = batchNumbers(recipe.number, size, published);
  for (let i = 0; i < size; i++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    const tier = difficulties[Math.min(3, difficulties.indexOf(recipe.difficulty) + (progressive ? i : 0))];
    const r = copy(recipe);
    if (tier !== recipe.difficulty) {
      const a = presets[recipe.difficulty], b = presets[tier];
      for (const key of ["rivals", "obstacles", "coins", "magnets", "ramps"] as const)
        r[key] = Math.min(key === "rivals" ? limits.rivals : key === "ramps" ? limits.ramps : key === "coins" ? limits.coins : limits.objects,
          r[key] + Math.round((b[key] - a[key]) * (key === "rivals" ? 1 : r.target / 1000)));
    }
    yield generate({ ...r, difficulty: tier, number: numbers[i], seed: (recipe.seed + i) >>> 0 });
  }
}

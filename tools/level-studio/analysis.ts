import { PHYSICS, POWER_UPS } from "../../src/config/gameplay";
import { BOARD_ATTRIBUTES, BOARD_ATTRIBUTE_KEYS, SKATEBOARDS, SKATEBOARD_IDS, upgradePrice } from "../../src/content/equipment";
import type { RaceCourse } from "../../src/race/course";
import { raceRewards } from "../../src/race/rewards";
import { starsForPlace } from "../../src/race/scoring";
import { copy, type Draft } from "./draft";
import { DEFAULT_RIVALS, PLAYER_ENTRY } from "../../src/content/roster";
import { coinCount, items } from "./objects";
import { spans } from "./roads";
import { totals, validate } from "./validate";
import { magnetRange } from "./distribution";
import { probeJumps, setups, simulate } from "./simulate";

const metres = (s: number) => Math.round(s) + " m";
const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

function inspectRoads(d: Draft, c: RaceCourse, warnings: string[]) {
  const obstacles = [...c.obstacles].sort((a, b) => a.s - b.s);
  const grid = Math.max(PLAYER_ENTRY.start[0], ...(c.definition.raceGrid?.rivals ?? DEFAULT_RIVALS).map(r => r.start[0]));
  for (const [i, o] of obstacles.entries()) {
    const at = metres(o.s);
    if (o.s < grid + 12 || c.ramps.some(r => o.s > r.start - 8 && o.s < r.end + (r.advanced?.landing.length ?? 45))
      || c.gaps.some(g => o.s > g.checkpoint - 5 && o.s < g.end + g.definition.landing.length + 5))
      warnings.push(at + " · Move the obstacle clear of launch and landing areas.");
    if (obstacles[i + 2]?.s - o.s < 55) warnings.push(at + " · Three obstacles in 55 m. Leave more reaction time.");
    const half = PHYSICS.collision.riderHalfWidth, edge = c.fenceInnerEdge(o.s) - PHYSICS.collision.fenceHalfWidth;
    const blocks = obstacles.filter(b => Math.abs(o.s - b.s) <= b.halfLength + PHYSICS.collision.riderHalfLength)
      .sort((a, b) => a.lat - a.halfWidth - (b.lat - b.halfWidth));
    let free = -edge;
    for (const b of blocks) {
      if (b.lat - b.halfWidth - half > free) break;
      free = Math.max(free, b.lat + b.halfWidth + half);
    }
    if (free >= edge) warnings.push(at + " · No clear ground route across this obstacle row. Open a rider-width path.");
  }
  const sections: string[] = [];
  let previous = "", repeat = 0;
  for (const [i, road] of spans(d).entries()) {
    const end = Math.min(road.start + road.length, c.finishS);
    for (let start = road.start; start < end - 0.01; start += 80) {
      const to = Math.min(start + 80, end), label = "Road " + (i + 1) + " · " + metres(start) + "–" + metres(to);
      let width = Infinity, turn = 0, grade = 0;
      const boundaries = new Set<string>();
      for (let s = start; s < to; s += 4) {
        const a = c.sample(s), b = c.sample(Math.min(to, s + 4));
        const ds = b.s - a.s;
        if (ds < 0.001) continue;
        width = Math.min(width, a.halfWidth * 2, b.halfWidth * 2);
        const angle = Math.atan2(a.tangent.x * b.tangent.z - a.tangent.z * b.tangent.x,
          a.tangent.x * b.tangent.x + a.tangent.z * b.tangent.z);
        turn = Math.max(turn, Math.abs(angle) / ds);
        grade = Math.max(grade, Math.abs(b.position.y - a.position.y) * 100 / ds);
        boundaries.add(c.boundaryAt(s, -1)); boundaries.add(c.boundaryAt(s, 1));
      }
      const count = obstacles.filter(o => o.s >= start && o.s < to).length;
      const hard = turn > 0.035 || width < 5 || grade > 16 || (turn > 0.018 && (width < 8 || grade > 9 || count >= 2));
      const calm = !count && turn < 0.007 && grade < 8 && width >= 7 && to - start >= 40
        && !c.ramps.some(r => r.start < to && r.end + (r.advanced?.landing.length ?? 45) > start)
        && !c.gaps.some(g => g.checkpoint < to && g.end + g.definition.landing.length > start);
      if (hard) warnings.push(label + " · Demanding section. Widen tight turns or ease the grade and leave a clear exit.");
      if (boundaries.has("invisible") && turn > 0.01) warnings.push(label + " · Consider visible edges on the bend.");
      const pattern = [Math.round(width), Math.round(grade / 2), Math.round(turn * 100), count].join("/");
      repeat = pattern === previous ? repeat + to - start : to - start;
      if (repeat >= 300 && repeat - (to - start) < 300) warnings.push(label + " · Similar riding for 300 m. Vary bends or trail placement.");
      previous = pattern;
      sections.push(label + (hard ? " · Difficult" : calm ? " · Recovery" : "") + " · " + width.toFixed(1)
        + " m minimum width · " + (turn * 180 / Math.PI).toFixed(2) + "°/m peak turn · " + grade.toFixed(1)
        + "% peak slope · " + [...boundaries].join("/") + " · " + count + " obstacles");
    }
  }
  return sections;
}

function quantities(d: Draft, c: RaceCourse, warnings: string[]) {
  const def = c.definition, actual = totals(c), trail = def.magnetCoinTrail;
  const requested = {
    ground: items(d).reduce((n, x) => n + coinCount(x), def.coins?.count ?? 0)
      + (trail ? (def.magnets?.length ?? 0) * Math.max(0, Math.ceil((trail.lengthMetres - trail.firstMetres) / trail.spacingMetres)) : 0),
    air: [...c.ramps.map(r => r.advanced ? r.advanced.trails : def.rampCoinTrails), ...c.gaps.map(g => g.definition.pickups)]
      .reduce((n, t) => n + (t ? t.count * t.offsets.length : 0), 0),
    magnets: (def.magnets?.length ?? 0) + c.ramps.filter(r => (r.advanced ? r.advanced.trails : def.rampCoinTrails)?.magnet).length
      + c.gaps.filter(g => g.definition.pickups?.airMagnet !== undefined).length
      + c.gaps.filter(g => g.definition.pickups?.approachMagnet !== undefined).length,
    obstacles: def.obstacles.length, pads: def.boosts.length, ramps: c.ramps.length, jumps: c.gaps.length
  };
  const magnets = [...c.magnets].sort((a, b) => a.s - b.s);
  const behind = c.coins.filter(p => !p.airborne && p.s + PHYSICS.pickups.coinRadius < PLAYER_ENTRY.start[0]);
  if (behind.length) warnings.push(behind.length + " ground coins behind the start are out of direct reach. Move them beyond the grid.");
  const obstructed = c.coins.filter(p => !p.airborne && c.obstacles.some(o =>
    p.s >= o.s && p.s - o.s < o.halfLength + 4 && Math.abs(p.lat - o.lat) < o.halfWidth + PHYSICS.collision.riderHalfWidth));
  if (obstructed.length) warnings.push(obstructed.length + " coins directly behind obstacles, starting at " + metres(obstructed[0].s)
    + ". Shift the trail sideways for a clear approach.");
  const multi = def.groundCoinTrails?.filter(t => t.offsets.length > 1) ?? [];
  magnets.forEach((m, i) => {
    if (i && m.s - magnets[i - 1].s < magnetRange - 0.01)
      warnings.push(metres(m.s) + " · Magnet windows may overlap. Move one before a later trail.");
    if (!c.coins.some(p => p.s >= m.s && p.s <= m.s + magnetRange))
      warnings.push(metres(m.s) + " · No coins ahead within the estimated magnet window. Move it before a trail.");
    else if (!m.airborne && multi.length && !multi.some(t => t.start * c.length > m.s && t.start * c.length <= m.s + magnetRange))
      warnings.push(metres(m.s) + " · Consider moving the magnet just before a multi-row trail.");
  });
  const original = d.generationRequest;
  return (Object.keys(requested) as (keyof typeof requested)[]).map(key => {
    const goal = key === "air" ? undefined : original?.[key === "ground" ? "coins" : key];
    if (actual[key] < requested[key]) warnings.push(key + " · Some placements were filtered. Check finish, obstacles and flight clearance.");
    if (typeof goal === "number" && actual[key] < goal) warnings.push(key + " · Below original generation request. Check available space or later edits.");
    return key + " " + actual[key] + "/" + requested[key] + (typeof goal === "number" && goal !== requested[key] ? " (generator requested " + goal + ")" : "");
  });
}

type Run = ReturnType<typeof simulate>;
function economy(d: Draft, runs: Run[]) {
  const finished = runs.filter(r => r.place !== null);
  const rewards = finished.map(r => raceRewards(d.level.rewards, r.place!, r.coins, false, true));
  const base = mean(rewards.map(r => r.total)), doubled = mean(rewards.map(r => r.total + r.adBonus));
  const races = (price: number, rate: number | null) => rate ? Math.ceil(price / rate) : null;
  function cost(name: string, price: number) {
    return { name, price, races: races(price, base), withAds: races(price, doubled) };
  }
  const prices = SKATEBOARD_IDS.flatMap(id => {
    const board = SKATEBOARDS[id];
    return [...(board.price ? [cost(board.name, board.price)] : []),
      ...BOARD_ATTRIBUTE_KEYS.map(key => cost(board.name + " · " + BOARD_ATTRIBUTES[key] + " 1", upgradePrice(id, key, 1)!))];
  });
  return { base, doubled, prices, ads: !!d.level.rewards.rewardedAd, pickups: mean(rewards.map(r => r.collected)),
    victory: mean(rewards.filter((_, i) => starsForPlace(finished[i].place!)).map(r => r.total)),
    defeat: mean(rewards.filter((_, i) => !starsForPlace(finished[i].place!)).map(r => r.total)) };
}

export function analyze(input: Draft, progress = (_message: string) => {}, peers: Draft[] = []) {
  const d = copy(input), { course: c, warnings, errors } = validate(d, peers);
  const report = { errors, warnings, level: d.level.id };
  if (!c) return { ...report, data: null };
  const counts = quantities(d, c, warnings);
  if (errors.length) return { ...report, counts, data: null };
  const sections = inspectRoads(d, c, warnings);
  progress("Checking takeoffs and landings");
  const reachable = new Set<number>();
  const jumps = probeJumps(c, reachable);
  for (const j of jumps) {
    const failed = j.trials.filter(t => !t.safe).length;
    if (j.trials.some(t => t.narrow)) warnings.push(j.kind + " at " + metres(j.lip) + " · Less than 3 m landing margin. Test slower approaches and adjust the landing.");
    if (failed) warnings.push(j.kind + " at " + metres(j.lip) + " · " + failed + "/" + j.trials.length
      + " unsafe trials. Check approach speed, alignment and landing space.");
  }
  const runs: Run[] = [], observed = new Set<number>(), trouble = new Map<number, number>();
  for (const setup of setups) for (const novice of [true, false]) {
    progress("Race " + (runs.length + 1) + " of " + setups.length * 2);
    const run = simulate(c, setup, novice);
    for (const i of run.taken) observed.add(i);
    for (const s of run.trouble) {
      const zone = Math.floor(s / 50) * 50;
      trouble.set(zone, (trouble.get(zone) ?? 0) + 1);
    }
    runs.push(run);
  }
  for (const [s, n] of trouble) if (n >= 3) warnings.push(metres(s) + "–" + metres(s + 50) + " · " + n + " impacts or misses. Review the riding line.");
  const finished = runs.filter(r => r.place !== null);
  if (finished.length !== runs.length) warnings.push((runs.length - finished.length) + " runs reached the time budget. Check for repeated misses or long courses.");
  const access = [false, true].map(air => {
    const coins = c.coins.filter(p => p.airborne === air);
    const missed = c.coins.filter((p, i) => p.airborne === air && !observed.has(i) && !reachable.has(i));
    if (missed.length) warnings.push((air ? "Air" : "Ground") + " coins · " + missed.length + " never collected, starting at "
      + metres(missed[0].s) + ". Check " + (air ? "flight height and speed." : "edge and obstacle clearance."));
    return { air, seen: coins.length - missed.length, total: coins.length };
  });
  return { ...report, counts, data: { sections, jumps, access, rivals: totals(c).rivals,
    density: c.obstacles.length * 1000 / d.target, range: magnetRange, duration: POWER_UPS.magnet.duration,
    seconds: mean(finished.map(r => r.seconds!)), podium: runs.filter(r => r.place && starsForPlace(r.place)).length / runs.length,
    economy: economy(d, runs), runs: runs.map(({ taken, trouble, ...r }) => r) } };
}
export type Report = ReturnType<typeof analyze>;

import type { GroundCoinTrail, RampCoinTrails } from "../../src/content/collectibles";
import { BENCHMARK_RAMP_TRAILS } from "../../src/content/collectibles";
import { PLAYABLE_LEVEL, type AdvancedRampDefinition, type ObstacleKind, type RampDefinition } from "../../src/content/levels";
import { RaceCourse } from "../../src/race/course";
import { benchmark, copy, type Draft, type Mutable } from "./draft";
import { limits, obstacleNames, obstacles } from "./options";
import { jumps, spans, totalLength, type Jump, type Span } from "./roads";

type Position = { road: string; distance: number; end?: number };
export type Item = Position & { x: number } & (
  | { kind: "Obstacle"; type: ObstacleKind }
  | { kind: "Magnet" | "Speed Pad" }
  | { kind: "Coins"; trail: Mutable<GroundCoinTrail>; end: number }
  | { kind: "Ramp"; shape: Mutable<RampDefinition>; trails?: Mutable<RampCoinTrails> }
  | { kind: "Tilt"; shape: Mutable<AdvancedRampDefinition> }
);
export const rampTypes = ["Standard Ramp", "Left-Tilted Ramp", "Right-Tilted Ramp"] as const;
export type RampType = typeof rampTypes[number];
export const itemName = (o: Item) => o.kind === "Obstacle" ? obstacleNames[o.type] : o.kind === "Coins" ? o.trail.offsets.length + " × Coin Trail" :
  o.kind === "Tilt" ? rampTypes[o.shape.tilt > 0 ? 1 : 2] : o.kind === "Ramp" ? rampTypes[0] : o.kind;
export const airTrail = (o: Item) => o.kind === "Tilt" ? o.shape.trails : o.kind === "Ramp" ? o.trails : undefined;
export function items(d: Draft): Item[] {
  const c = d.level.course, roads = spans(d), total = totalLength(roads), out: Item[] = [];
  function at(f: number, x: number, end?: number) {
    const s = f * total, road = roads.find(r => s < r.start + r.length + r.gap - 1e-7) ?? roads.at(-1)!;
    const saved = d.positions?.[out.length];
    return { road: saved?.road ?? road.id, distance: saved?.distance ?? s - road.start, x, end: saved?.end ?? (end ?? 0) * total - road.start };
  }
  for (const [type, f, x] of c.obstacles) out.push({ kind: "Obstacle", type, ...at(f, x) });
  for (const [f, x] of c.boosts) out.push({ kind: "Speed Pad", ...at(f, x) });
  for (const [f, x] of c.magnets ?? []) out.push({ kind: "Magnet", ...at(f, x) });
  for (const trail of c.groundCoinTrails ?? []) out.push({ kind: "Coins", trail, ...at(trail.start, 0, trail.end) });
  if (c.ramp) out.push({ kind: "Ramp", shape: c.ramp, trails: c.rampCoinTrails, ...at(c.ramp.fraction, 0) });
  for (const shape of c.advancedRamps ?? []) out.push({ kind: "Tilt", shape, ...at(shape.fraction, shape.lateral) });
  return out;
}
// Preserve the engine's original fraction format. Keep local anchors even if
// the author temporarily shortens a road past one of its objects.
export function writeItems(d: Draft, list: Item[]) {
  const c = d.level.course, roads = spans(d), total = totalLength(roads);
  c.obstacles = []; c.boosts = []; c.magnets = []; c.groundCoinTrails = []; c.advancedRamps = [];
  c.ramp = null; delete c.rampCoinTrails;
  d.positions = [];
  const order = ["Obstacle", "Speed Pad", "Magnet", "Coins", "Ramp", "Tilt"];
  for (const o of [...list].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
    const r = roads.find(r => r.id === o.road);
    if (!r) throw Error("Move or remove objects on the deleted road first.");
    const fraction = (x: number) => Math.max(0, Math.min(1, (r.start + x) / total));
    const f = fraction(o.distance);
    d.positions.push({ road: r.id, distance: o.distance, ...(o.kind === "Coins" ? { end: o.end } : {}) });
    switch (o.kind) {
      case "Obstacle": c.obstacles.push([o.type, f, o.x]); break;
      case "Magnet": c.magnets.push([f, o.x]); break;
      case "Speed Pad": c.boosts.push([f, o.x]); break;
      case "Coins": c.groundCoinTrails.push({ ...o.trail, start: f, end: fraction(o.end) }); break;
      case "Ramp":
        if (c.ramp) throw Error("One standard ramp is supported per race. Choose a tilted ramp for the next one.");
        c.ramp = { ...o.shape, fraction: f }; if (o.trails) c.rampCoinTrails = o.trails; break;
      case "Tilt": c.advancedRamps.push({ ...o.shape, lateral: o.x, fraction: f }); break;
    }
  }
}
export function footprint(o: Item): [number, number] {
  const s = o.distance;
  switch (o.kind) {
    case "Coins": return [s, o.end];
    case "Ramp": return [s - 4, s + o.shape.length + 45];
    case "Tilt": return [s - 4, s + o.shape.length + o.shape.landing.length];
    case "Speed Pad": return [s - 2.5, s + 2.5];
    case "Obstacle": return [s - 2, s + 2];
    case "Magnet": return [s - 0.7, s + 0.7];
  }
}
export function clear(track: RaceCourse, r: Span, list: Item[], o: Item) {
  const [a, b] = footprint(o), start = r.start + a, end = r.start + b;
  const gridEnd = Math.max(8, ...(track.definition.raceGrid?.rivals.map(v => v.start[0]) ?? []));
  if (a < 0 || b > r.length || start < gridEnd + 5 || end >= track.finishS - 5 ||
    track.gaps.some(g => start < g.end + g.definition.landing.length + 3 && end > g.checkpoint - 3)) return false;
  if (list.some(p => {
    if (p.road !== r.id || p === o) return false;
    const [left, right] = footprint(p);
    if (o.kind === "Coins" && p.kind === "Coins" && o.trail.offsets.every(x => p.trail.offsets.every(y => Math.abs(x - y) > 0.25))
      && !p.trail.curve && !o.trail.curve) return false;
    return a < right + 0.6 && b > left - 0.6;
  })) return false;
  if (o.kind === "Ramp" || o.kind === "Tilt") {
    const width = o.kind === "Tilt" ? Math.max(Math.abs(o.x) + o.shape.halfWidth + 0.25, o.shape.landing.halfWidth) : o.shape.halfWidth + 0.25;
    const direction = track.sample(start).normal;
    for (let s = start; s <= end; s += 2)if (track.halfWidth(s) < width || track.sample(s).normal.dot(direction) < 0.98) return false;
    return true;
  }
  return Math.abs(o.x) + 1.2 < track.halfWidth(r.start + o.distance);
}
export function makeRamp(road: string, distance: number, type: RampType, id: string = crypto.randomUUID()): Item {
  if (type === rampTypes[0]) return { kind: "Ramp", road, distance, x: 0, shape: copy(PLAYABLE_LEVEL.course.ramp) };
  const shape = copy(benchmark.advancedRamps![type === rampTypes[1] ? 0 : 1]);
  shape.id = id; delete shape.trails;
  return { kind: "Tilt", road, distance, x: 0, shape };
}
export const patterns = ["Straight", "Curved", "Staggered"] as const;
export type Pattern = typeof patterns[number];
export function offsets(lines: number) {
  return lines === 3 ? [-0.45, 0, 0.45] : lines === 2 ? [-0.38, 0.38] : [0];
}
export function trail(road: string, distance: number, end: number, spacing: number, lines: number, pattern: Pattern, x = 0): Item {
  return {
    kind: "Coins", road, distance, end, x: 0, trail: {
      start: 0, end: 1, spacing, offsets: lines === 1 ? [x] : offsets(lines),
      ...(pattern === "Staggered" ? { stagger: spacing / lines } : {}),
      ...(pattern === "Curved" ? { curve: { amplitude: 0.28, wavelength: 55 } } : {})
    }
  };
}
export function coinCount(o: Item) {
  if (o.kind !== "Coins") return 0;
  return o.trail.offsets.reduce((n, _, row) => n + Math.max(0, Math.ceil((o.end - o.distance - row * (o.trail.stagger ?? 0)) / o.trail.spacing - 1e-8)), 0);
}
export type ObjectRequest = {
  kind: "Obstacle" | "Magnet" | "Speed Pad" | "Coins" | "Ramp"; automatic: boolean; type: ObstacleKind | "Mix"; ramp: RampType;
  start: number; end: number; quantity: number; spacing: number; bySpacing: boolean; lines: number; pattern: Pattern;
  before: boolean; lane: "Left" | "Centre" | "Right" | "Alternate"; precise?: number;
};
export function request(r: Span, kind: ObjectRequest["kind"]): ObjectRequest {
  return {
    kind, automatic: true, type: "Mix", ramp: rampTypes[0], start: Math.min(r.start ? 10 : 42, r.length / 3),
    end: Math.max(r.length * 0.65, r.length - (r.start ? 10 : 20)), quantity: kind === "Coins" ? 12 : kind === "Obstacle" ? 3 : 1,
    spacing: kind === "Coins" ? 5 : kind === "Ramp" ? 90 : 40, bySpacing: false, lines: 1, pattern: "Straight", before: false,
    lane: kind === "Obstacle" ? "Alternate" : "Centre"
  };
}
export function place(track: RaceCourse, r: Span, list: Item[], p: ObjectRequest) {
  const { kind, start, end, automatic, lines, pattern } = p;
  if (start < 0 || start >= r.length || (automatic || kind === "Coins") && (end <= start || end > r.length)) throw Error("Choose a start and later end within this road.");
  const spacing = p.bySpacing ? p.spacing : kind === "Coins" ? Math.min(5, (end - start) / Math.ceil(p.quantity / lines)) : 0;
  if ((p.bySpacing || kind === "Coins") && spacing < 1) throw Error("Leave at least 1 m between placements. Extend the range or reduce the quantity.");
  const want = p.bySpacing ? kind === "Coins" ? coinCount(trail(r.id, start, end, spacing, lines, pattern)) : 1 + Math.floor((end - start) / spacing) :
    automatic || kind === "Coins" ? p.quantity : 1;
  if (!Number.isInteger(want) || want < 1 || want > (kind === "Coins" ? limits.coins : limits.objects)) throw Error("Reduce the quantity or increase spacing.");
  const left = list.length;
  let count = 0, before = false;
  const accept = (o: Item) => {
    if (!clear(track, r, list, o)) return false;
    list.push(o); return true;
  };
  if (kind === "Coins") {
    // Split at occupied intervals. Each run remains an editable game trail.
    let run: Item | undefined;
    for (let s = start; s < end - 0.001 && count < want; s += spacing) {
      const n = Math.min(lines, want - count);
      const last = Math.min(end, s + 0.05 + (pattern === "Staggered" ? spacing * (n - 1) / n : 0));
      const row = trail(r.id, s, last, spacing, n, pattern, p.lane === "Left" ? -0.45 : p.lane === "Right" ? 0.45 : 0);
      if (!clear(track, r, list, row)) {
        if (!automatic) throw Error("The manual trail crosses an occupied or protected area. Choose another start or shorten the trail.");
        run = undefined; continue;
      }
      if (run?.kind === "Coins" && run.trail.offsets.length === n && clear(track, r, list.filter(o => o !== run), { ...run, end: last })) {
        run.end = last;
      } else {
        run = row; list.push(row);
        if (n > 1 && p.before && !before) before = accept({ kind: "Magnet", road: r.id, distance: s - 6, x: 0 });
      }
      count += coinCount(row);
    }
  } else {
    const step = automatic && !p.bySpacing ? Math.max(1, (end - start) / want) : p.spacing;
    for (let i = 0; i < want; i++) {
      if (kind === "Ramp" && p.ramp === rampTypes[0] && list.some(o => o.kind === "Ramp")) break;
      const target = start + step * i;
      for (let s = target; s <= Math.min(end, target + step - 0.01) || s === target; s += 2) {
        const road = r.id, distance = s, side = p.lane === "Alternate" ? (i % 2 ? -1 : 1) : p.lane === "Left" ? -1 : p.lane === "Right" ? 1 : 0;
        const x = p.precise ?? side * Math.min(1.6, track.halfWidth(r.start + s) * 0.38);
        const item: Item = kind === "Ramp" ? makeRamp(road, s, p.ramp) : kind === "Obstacle" ?
          { kind, type: p.type === "Mix" ? obstacles[i % obstacles.length] : p.type, road, distance, x } : { kind, road, distance, x };
        if (accept(item)) { count++; break; }
        if (!automatic || p.bySpacing) break;
      }
    }
  }
  if (!count || list.length === left) throw Error(kind === "Ramp" ? "No clear takeoff and landing. Leave about 75 m of straight road and use a tilted ramp if a standard one already exists." :
    "No clear space here. Move farther from the start, finish, jumps or other objects.");
  return `Placed ${count} of ${want} ${kind.toLowerCase()}${count < want ? " · occupied or protected areas skipped" : ""}` +
    (p.before && lines > 1 ? (before ? " · lead magnet added" : " · no room for a lead magnet") : "");
}
export function airborne(target: Item | Jump, lines: number, count: number, magnet: boolean) {
  if (target.kind === "airborne") {
    const defaults = jumps[0].pickups!;
    const t = target.pickups ?? copy(defaults);
    if (!target.pickups) delete t.approachMagnet;
    t.count = count; t.offsets = lines === 3 ? [-1, 0, 1] : lines === 2 ? [0, 1] : [0];
    if (magnet) t.airMagnet ??= defaults.airMagnet; else delete t.airMagnet;
    target.pickups = t;
  } else if (target.kind === "Ramp" || target.kind === "Tilt") {
    const source = target.kind === "Ramp" ? BENCHMARK_RAMP_TRAILS : benchmark.advancedRamps![0].trails!;
    const t = airTrail(target) ?? copy(source);
    t.count = count; t.offsets = lines === 3 ? [...source.offsets] : lines === 2 ? [-0.7, 0.7] : [0];
    if (magnet) t.magnet ??= copy(source.magnet!); else delete t.magnet;
    if (target.kind === "Tilt") target.shape.trails = t; else target.trails = t;
  }
}

import { RaceCourse } from "../../src/race/course";
import { benchmark, copy, section, type Draft } from "./draft";
import { difficulty, limits, normalWidth, presets, styles, type Curve, type Environment } from "./options";

export type Layout = NonNullable<Draft["level"]["course"]["stages"]>;
export type Road = Layout["stages"][number];
export type Link = Layout["connections"][number];
export type Jump = Extract<Link, { kind: "airborne" }>;
export const jumps = benchmark.stages!.connections.filter(link => link.kind === "airborne");
export const lengthOf = (r: Road) => r.sections.reduce((n, s) => n + s.length, 0);
export function spans(d: Draft) {
  const c = d.level.course, layout = c.stages;
  if (!layout) {
    const total = c.road?.sections.reduce((n, s) => n + s.length, 0) ?? new RaceCourse(c).length;
    return (c.environments ?? [{ start: 0, end: 1, environment: "alpine" as const }]).map((zone, i) => ({
      id: "zone-" + i, environment: zone.environment, start: zone.start * total, length: (zone.end - zone.start) * total, gap: 0
    }));
  }
  let start = 0;
  return layout.stages.map((r, i) => {
    const link = layout.connections[i];
    const air = link?.kind === "airborne" ? link : undefined;
    const length = lengthOf(r) + (air?.ramp.length ?? 0), gap = air ? Math.hypot(air.forward, air.lateral ?? 0) : 0;
    const span = { id: r.id, environment: r.environment, start, length, gap };
    start += length + gap;
    return span;
  });
}
export type Span = ReturnType<typeof spans>[number];
export const totalLength = (roads: Span[]) => roads.reduce((sum, r) => sum + r.length + r.gap, 0);
export const title = (span: Span, i: number) => `Road ${i + 1} — ${styles[span.environment].name}`;
export function options(d: Draft, r: Road) {
  return d.roadOptions?.find(o => o.id === r.id);
}
export function configure(d: Draft, r: Road) {
  const old = options(d, r);
  if (old) return old;
  const opt = { id: r.id };
  (d.roadOptions ??= []).push(opt);
  return options(d, r)!;
}
export function changeEnvironment(d: Draft, r: Road, env: Environment) {
  const old = styles[r.environment], next = styles[env];
  for (const s of r.sections) {
    if (s.surface === old.surface) s.surface = next.surface;
    if (options(d, r)?.automatic) s.boundary = next.edge;
  }
  r.environment = env;
}
export function addRoad(d: Draft, length: number, environment = d.defaultEnvironment ?? "alpine", id: string = crypto.randomUUID()) {
  const layout = d.level.course.stages!;
  if (layout.stages.length >= limits.roads) throw Error("This race already has 64 roads.");
  const p = presets[difficulty(d.difficulty)], s = section(id + "-1", length);
  s.surface = styles[environment].surface; s.boundary = styles[environment].edge;
  s.profile[0].halfWidth = normalWidth / 2; s.profile[0].grade = -p.slope / 100;
  const road: Road = { id, environment, sections: [s] };
  layout.stages.push(road);
  Object.assign(configure(d, road), { curve: p.curve, automatic: true });
  relink(d);
  shape(d, layout.stages.length - 1, p.curve, length);
  return road;
}
export function relink(d: Draft) {
  const layout = d.level.course.stages!;
  const last = layout.stages.at(-1);
  if (layout.connections.some(l => l.kind === "airborne" && l.from === last?.id))
    throw Error("The last road cannot end in a jump. Move its landing road with it or choose Continue directly first.");
  layout.connections = layout.stages.slice(1).map((r, i) => {
    const from = layout.stages[i].id;
    return { ...layout.connections.find(l => l.from === from) ?? { kind: "continuous" as const }, from, to: r.id };
  });
  layout.stages.forEach((r, i) => {
    if (layout.connections[i - 1]?.kind !== "airborne") delete r.initial;
  });
}
export function locked(d: Draft, r: Road) { return r.sections.some(s => d.locked.includes(s.id)); }
export function setLock(d: Draft, r: Road, value: boolean) {
  d.locked = d.locked.filter(id => !r.sections.some(s => s.id === id));
  if (value) d.locked.push(...r.sections.map(s => s.id));
}
export function resize(d: Draft, i: number, length: number) {
  const layout = d.level.course.stages!, r = layout.stages[i], span = spans(d)[i];
  if (locked(d, r)) throw Error("Unlock this road to change its length.");
  const curve = options(d, r)?.curve;
  if (curve) return shape(d, i, curve, length);
  const fixed = r.sections.filter((_, j) => j === 0 && layout.connections[i - 1]?.kind === "airborne" ||
    j === r.sections.length - 1 && layout.connections[i]?.kind === "airborne");
  const free = r.sections.filter(s => !fixed.includes(s));
  const original = free.reduce((n, s) => n + s.length, 0), budget = original + length - span.length;
  if (!free.length || free.some(s => s.length * budget / original < 10)) throw Error("Leave 10 m per stretch plus space for jump approaches and landings.");
  free.forEach(s => s.length *= budget / original);
}
// A road can contain many ordinary engine sections. Reserve the level parts of
// both benchmark connections before fitting the alternating turns.
export function shape(d: Draft, i: number, curve: Curve, length = spans(d)[i].length) {
  const layout = d.level.course.stages!, r = layout.stages[i], opt = configure(d, r);
  if (locked(d, r)) throw Error("Unlock this road before reshaping it.");
  const incoming = layout.connections[i - 1], outgoing = layout.connections[i];
  const landing = incoming?.kind === "airborne" ? incoming : undefined;
  const launch = outgoing?.kind === "airborne" ? outgoing : undefined;
  const first = landing ? Math.max(66, landing.landing.length) : 0;
  const last = launch ? Math.max(70, launch.checkpoint.back) + launch.ramp.length : 0;
  if (length < Math.max(limits.minRoad, first + last + 10))
    throw Error(`Road ${i + 1} needs at least ${Math.max(limits.minRoad, first + last + 10)} m for this layout. Increase its length or remove a jump.`);
  const base = r.sections.find((_, j) => j >= (r.initial ? 1 : 0)) ?? r.sections[0];
  const { halfWidth, grade } = base.profile.at(-1)!;
  const sections: Road["sections"] = [];
  function stretch(size: number, degrees = 0, profile = { halfWidth, grade, bank: degrees ? -Math.sign(degrees) * 2 : 0 }) {
    const s = section(r.id + "-" + (sections.length + 1), size);
    s.surface = base.surface; s.boundary = base.boundary;
    s.profile = [{ at: 1, ...profile }];
    if (degrees) s.turn = { degrees, ease: 0.3 };
    sections.push(s);
  }
  if (landing) {
    r.initial = { halfWidth: Math.max(halfWidth, landing.landing.halfWidth), grade: -0.055, bank: 0 };
    stretch(first, 0, r.initial);
  } else delete r.initial;
  let available = length - first - last;
  const buffer = available >= 140 ? Math.min(60, available * 0.18) : 0;
  if (buffer && !i && !landing) { stretch(buffer); available -= buffer; }
  const tail = buffer && !launch ? buffer : 0;
  available -= tail;
  if (curve === "Straight") stretch(available);
  else {
    const n = Math.min(40, Math.max(1, Math.round(available / 115)));
    const size = available / n;
    for (let j = 0; j < n; j++) {
      const rate = curve === "Gentle Curves" ? 0.14 : curve === "Moderate Curves" ? 0.27 : curve === "Sharp Curves" ? 0.43 : [0.2, 0.2, 0.39, 0.39][j % 4];
      stretch(size, Math.min(52, size * rate) * (j % 2 ? -1 : 1) * (opt.direction ?? (i % 2 ? -1 : 1)));
    }
  }
  if (tail) stretch(tail);
  if (launch) stretch(last - launch.ramp.length, 0, { halfWidth: Math.max(5, halfWidth), grade: -0.15, bank: 0 });
  r.sections = sections; opt.curve = curve;
  if (i === 0) layout.initial = { halfWidth, grade, bank: 0 };
}
export function connection(d: Draft, i: number, template?: typeof jumps[number] | Jump) {
  const layout = d.level.course.stages!, roads = layout.stages, before = spans(d);
  if (!roads[i + 1]) throw Error("Add a landing road after this road first.");
  const from = roads[i].id, to = roads[i + 1].id, old = layout.connections[i];
  const next: Link = template ? { ...copy(template), from, to } : { kind: "continuous", from, to };
  if (next.kind === "airborne") {
    delete next.pickups;
    if (old?.kind === "airborne" && old.pickups) next.pickups = old.pickups;
  }
  layout.connections[i] = next;
  for (const j of [i, i + 1]) shape(d, j, options(d, roads[j])?.curve ?? "Straight", before[j].length);
}
export function moveRoad(d: Draft, from: number, to: number) {
  const layout = d.level.course.stages!;
  const former = layout.stages.map((r, i) => ({ id: r.id, length: spans(d)[i].length, landing: layout.connections[i - 1]?.kind === "airborne" }));
  layout.stages.splice(to, 0, ...layout.stages.splice(from, 1));
  relink(d);
  layout.stages.forEach((r, i) => {
    const was = former.find(x => x.id === r.id)!;
    if (was.landing !== (layout.connections[i - 1]?.kind === "airborne")) {
      const curve = options(d, r)?.curve;
      if (!curve) throw Error("Keep custom landing roads together with their takeoff or remove the jump first.");
      shape(d, i, curve, was.length);
    }
  });
}

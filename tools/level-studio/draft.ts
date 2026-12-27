import { PLAYABLE_LEVEL, PRODUCTION_CAMPAIGN, type ChapterDefinition, type LevelDefinition } from "../../src/content/levels";
import { DEVELOPMENT_CAMPAIGN } from "../../src/content/campaignTest";
import { zoneDebugCourse } from "../../src/content/roadDebug";
import type { RoadSectionDefinition } from "../../src/race/road";
import { RaceCourse } from "../../src/race/course";
import type { Environment, Difficulty, Curve } from "./options";

export type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
export type Draft = Mutable<{
  version: 1;
  update?: { number: number; revision: number };
  key: string;
  target: number;
  difficulty: string;
  locked: string[];
  defaultEnvironment?: Environment;
  rivalDifficulty?: Difficulty;
  manualBoards?: boolean;
  starterObjects?: boolean;
  generationRequest?: { coins: number; magnets: number; obstacles: number; ramps: number; jumps: number; pads: number };
  roadOptions?: { id: string; curve?: Curve; automatic?: boolean; direction?: number }[];
  positions?: { road: string; distance: number; end?: number }[];
  chapter: ChapterDefinition;
  level: LevelDefinition;
}>;
export const originals = [...PRODUCTION_CAMPAIGN.levels, ...DEVELOPMENT_CAMPAIGN.levels];
export const chapters = [...PRODUCTION_CAMPAIGN.chapters, ...DEVELOPMENT_CAMPAIGN.chapters];
export const benchmark = zoneDebugCourse(undefined, true);
export const jump = benchmark.stages!.connections[0];
export const profile = { halfWidth: 5, grade: -0.05, bank: 0 };
export const section = (id: string, length = 200): Mutable<RoadSectionDefinition> =>
  ({ id, length, surface: "alpine-asphalt", boundary: ["metal", "metal"], profile: [{ at: 1, ...profile }] });

export function copy<T>(value: T): Mutable<T> {
  // JSON also separates shared references in the built-in fixtures.
  return JSON.parse(JSON.stringify(value));
}

export function wrap(level: LevelDefinition, key = crypto.randomUUID() as string): Draft {
  const track = new RaceCourse(level.course);
  return copy({
    version: 1, key, level, chapter: chapters.find(c => c.id === level.chapterId)
      ?? { id: level.chapterId, name: level.chapterId }, difficulty: "custom", locked: [], target: paved(track)
  } as const);
}
export function paved(c: RaceCourse) {
  return c.length - c.gaps.reduce((sum, g) => sum + g.end - g.start, 0);
}
export function fresh(seed = 1, key: string = crypto.randomUUID(), id = crypto.getRandomValues(new Uint32Array(1))[0] + 100): Draft {
  return wrap({
    ...PLAYABLE_LEVEL, id, order: 1, name: "New descent", course: {
      sampleStep: 2, finishInset: 8, fenceClearance: 0.4, boostHalfLength: 2.4, boostHalfWidth: 1.15,
      ramp: null, obstacles: [], boosts: [], magnets: [], groundCoinTrails: [], advancedRamps: [],
      raceGrid: { seed, rivals: [], commonLaunch: true }, stages: {
        id: key, seed, origin: [0, 100, 0], initial: profile,
        stages: [{ id: "opening", environment: "alpine", sections: [section("start", 400), section("finish", 600)] }], connections: []
      }
    }
  }, key);
}
export function nextNumber(peers: Draft[] = []) {
  const used = new Set(peers.map(d => d.level.id));
  let n = 1 + Math.max(...originals.map(l => l.id));
  while (used.has(n)) n++;
  return n;
}
export function numberLevel(d: Draft, number: number) {
  delete d.update;
  d.level.id = d.level.order = number;
  d.level.name = "Level " + number;
}
export function duplicate(source: Draft, number = nextNumber([source])) {
  const next = copy(source);
  const key = crypto.randomUUID();
  next.key = key;
  numberLevel(next, number);
  if (next.level.course.stages) next.level.course.stages.id = key;
  return next;
}

export function readDraft(json: string): Draft {
  if (json.length > 2000000) throw Error("Maximum draft size is 2 MB");
  const value = JSON.parse(json);
  if (value?.version !== 1 || !value.level?.course || typeof value.key !== "string")
    throw Error("Choose a version 1 Level Studio export.");
  return value;
}
export function saveDraft(storage: Storage, d: Draft) {
  storage.setItem("downhill.studio.1." + d.key, JSON.stringify(d));
}
export function saved(storage: Storage) {
  return Object.keys(storage).filter(k => k.startsWith("downhill.studio.1.")).map(k => readDraft(storage.getItem(k)!));
}

export function fit(d: Draft) {
  const c = d.level.course;
  const stages = c.stages;
  const sections = c.road?.sections ?? stages?.stages.flatMap(s => s.sections) ?? [];
  const fixed = new Set(d.locked);
  let budget = d.target;
  stages?.connections.forEach((link, i) => {
    if (link.kind === "airborne") {
      budget -= link.ramp.length;
      fixed.add(stages.stages[i].sections.at(-1)!.id);
      fixed.add(stages.stages[i + 1].sections[0].id);
    }
  });
  const free = sections.filter(s => !fixed.has(s.id));
  for (const s of sections) if (fixed.has(s.id)) budget -= s.length;
  if (!free.length || budget < free.length * 10) throw Error("Unlock a road or increase the target. Each adjustable stretch needs 10 m after reserving jump approaches and landings.");
  const sum = free.reduce((n, s) => n + s.length, 0);
  for (const s of free) s.length = 10 + (budget - free.length * 10) * s.length / sum;
  // Placement fractions are updated by the caller after the new road is compiled.
  new RaceCourse({ ...c, ramp: null, advancedRamps: [], rampCoinTrails: undefined, groundCoinTrails: [] });
}

import type { ENVIRONMENTS } from "../config/rendering";
import registry from "./published.json?raw";
import bridge from "../assets/alpine/bridge-rail.glb?url";
import { RACE_RULES } from "../config/gameplay";
import type { SectionedRoad } from "../race/road";
import type { JumpTrick, StagedRoad } from "../race/stages";
import { DEFAULT_RIVALS, type RaceGrid } from "./roster";
import type { EnvironmentZoneDefinition } from "./environments";
import { benchmarkCoinTrails, BENCHMARK_RAMP_TRAILS, type GroundCoinTrail, type RampCoinTrails } from "./collectibles";
import { SKATEBOARDS, type BoardRequirements, type EquipmentQualification, type SkateboardId } from "./equipment";

export type ObstacleKind = "barrier" | "cone" | "log" | "hay" | "rock";

export type RampDefinition = Readonly<{
  fraction: number; length: number; height: number; halfWidth: number; flatHalfWidth: number; edgeWidth: number;
}>;

export type AdvancedRampDefinition = RampDefinition & Readonly<{
  id: string;
  lateral: number;
  launchAngle: number;
  tilt: number;
  direction: number;
  landing: Readonly<{ length: number; halfWidth: number }>;
  tricks: readonly JumpTrick[];
  minAirtime: number;
  trails?: RampCoinTrails;
}>;

type AlpineLayout = Readonly<{
  road?: undefined;
  stages?: undefined;
  roadHalf: number;
  fenceOffset: number;
  spline: Readonly<{ segments: number; stride: number; elevation: number; descent: number; tension: number }>;
  bends: readonly [readonly [frequency: number, amplitude: number], readonly [frequency: number, amplitude: number]];
}>;

export type CourseDefinition = (AlpineLayout
  | Readonly<{ road: SectionedRoad; stages?: undefined; fenceClearance: number }>
  | Readonly<{ road?: undefined; stages: StagedRoad; fenceClearance: number }>) & Readonly<{
  sampleStep: number;
  finishInset: number;
  environments?: readonly EnvironmentZoneDefinition[];
  raceGrid?: RaceGrid;
  ramp: RampDefinition | null;
  advancedRamps?: readonly AdvancedRampDefinition[];
  obstacles: readonly (readonly [kind: ObstacleKind, fraction: number, lateral: number])[];
  boosts: readonly (readonly [fraction: number, lateral: number])[];
  boostHalfWidth: number;
  boostHalfLength: number;
  magnets?: readonly (readonly [fraction: number, lateral: number])[];
  magnetCoinTrail?: Readonly<{
    firstMetres: number;
    spacingMetres: number;
    lengthMetres: number;
    lateralOffsets: readonly number[];
  }>;
  coins?: Readonly<{ seed: number; count: number; first: number; spacing: number; spread: number }>;
  groundCoinTrails?: readonly GroundCoinTrail[];
  rampCoinTrails?: RampCoinTrails;
}>;

const ALPINE_COURSE = {
  roadHalf: 4.15,
  fenceOffset: 4.55,
  spline: { segments: 28, stride: 46, elevation: 52, descent: 46, tension: 0.35 },
  bends: [[0.62, 26], [1.35, 11]],
  sampleStep: 2,
  finishInset: 8,
  raceGrid: { rivals: DEFAULT_RIVALS },
  ramp: { fraction: 0.40, length: 11, height: 1.85, halfWidth: 2.7, flatHalfWidth: 2.15, edgeWidth: 0.55 },
  obstacles: [
    ["cone", 0.10, -2.15],
    ["cone", 0.108, -1.15],
    ["hay", 0.145, 0.05],
    ["hay", 0.17, 2.05],
    ["barrier", 0.24, -1.85],
    ["log", 0.31, 1.9],
    ["rock", 0.35, -2.45],
    ["hay", 0.50, -2.05],
    ["cone", 0.56, 1.9],
    ["cone", 0.568, 2.55],
    ["barrier", 0.60, 0.0],
    ["barrier", 0.63, 1.85],
    ["log", 0.70, -1.9],
    ["hay", 0.735, 0.1],
    ["hay", 0.76, 2.05],
    ["barrier", 0.83, -1.7],
    ["cone", 0.88, 2.15],
    ["rock", 0.91, -2.4],
  ],
  boosts: [
    [0.14, 1.6],
    [0.28, -1.7],
    [0.47, 0.2],
    [0.60, -1.5],
    [0.79, 0.4],
    [0.93, 1.2],
  ],
  boostHalfWidth: 1.15,
  boostHalfLength: 2.4,
  magnets: [[0.075, 0], [0.435, 0], [0.795, 0]],
  groundCoinTrails: benchmarkCoinTrails(5.8),
  rampCoinTrails: BENCHMARK_RAMP_TRAILS,
} satisfies CourseDefinition;

export type UnlockRequirements = Readonly<{
  totalStars?: number;
  chapterStars?: Readonly<{ chapterId: string; stars: number }>;
  levelStars?: readonly Readonly<{ levelId: number; stars: number }>[];
}>;

export type RaceRewardComponent = "collected" | "podium" | "firstCompletion" | "repeat";

export type RaceRewards = Readonly<{
  perPickup: number;
  podium: readonly [first: number, second: number, third: number];
  firstCompletion: number;
  repeat: number;
  /** Legacy draft metadata only. New payouts always use the global offer. */
  rewardedAd?: Readonly<{
    components: readonly RaceRewardComponent[];
    multiplier: number;
    maximumPlace?: number;
  }>;
}>;

export type LevelDefinition<Course extends CourseDefinition = CourseDefinition> = Readonly<{
  id: number;
  order: number;
  name: string;
  chapterId: string;
  environment: keyof typeof ENVIRONMENTS;
  setting: string;
  preview?: string;
  course: Course;
  equipment?: EquipmentQualification;
  unlock?: UnlockRequirements;
  rewards: RaceRewards;
}>;

export type ChapterDefinition = Readonly<{
  id: string;
  name: string;
  requiresChapter?: string;
  unlock?: UnlockRequirements;
  rewardedUnlock?: boolean;
}>;

export type CampaignDefinition = Readonly<{
  chapters: readonly ChapterDefinition[];
  levels: readonly LevelDefinition[];
  boardRequirements?: Readonly<Partial<Record<SkateboardId, BoardRequirements>>>;
}>;

const { finish, perStar, perPickup } = RACE_RULES.reward;
export const ALPINE_PREVIEW = "home/assets/map-bg.jpg";

export const PLAYABLE_LEVEL: LevelDefinition<typeof ALPINE_COURSE> = {
  id: 9, order: 9, name: "Alpine Descent", chapterId: "alpine", environment: "alpine",
  setting: "Alpine mountains", preview: ALPINE_PREVIEW, course: ALPINE_COURSE,
  rewards: { perPickup, podium: [finish + 3 * perStar, finish + 2 * perStar, finish + perStar], firstCompletion: 0, repeat: 0 },
};

const baseCampaign: CampaignDefinition = {
  chapters: [{ id: "alpine", name: "Alpine Summit" }],
  levels: [PLAYABLE_LEVEL],
  boardRequirements: {
    speed: { ...SKATEBOARDS.speed.requirements, stars: 1 },
    handling: { ...SKATEBOARDS.handling.requirements, stars: 1 },
  },
};

export type PublishedEntry = {
  revision: number;
  difficulty: string;
  level: Omit<LevelDefinition, "course">;
  course: string;
};
export type Registry = { version: number; chapters: ChapterDefinition[]; entries: PublishedEntry[] };
export const published: Registry = JSON.parse(registry);

export function campaignGate(order: number, present: ReadonlySet<number>): UnlockRequirements | undefined {
  return present.has(order - 1) ? { levelStars: [{ levelId: order - 1, stars: 2 }] } : undefined;
}

export function loadCampaign(data: Registry): CampaignDefinition {
  if (data.version !== 1) throw Error("Unsupported campaign format.");
  const present = new Set([...baseCampaign.levels, ...data.entries.map(e => e.level)].map(l => l.id));
  const levels = new Map(baseCampaign.levels.map(level => {
    const unlock = level.unlock ?? campaignGate(level.order, present);
    return [level.id, unlock ? { ...level, unlock } : level];
  }));
  const ids = new Set<number>(), numbers = new Set<number>();
  // Keep serialized courses cold during map, garage and progression queries.
  let last: { entry: PublishedEntry; course: CourseDefinition } | undefined;
  for (const entry of data.entries) {
    const { id, order } = entry.level;
    if (ids.has(id) || numbers.has(order) || id !== order || !Number.isSafeInteger(order) || order < 1
      || !Number.isSafeInteger(entry.revision) || entry.revision < (levels.has(id) ? 2 : 1))
      throw Error("Invalid or duplicate published level number or revision.");
    ids.add(id);
    numbers.add(order);
    levels.set(id, {
      ...entry.level,
      unlock: entry.level.unlock ?? campaignGate(order, present),
      get course() {
        if (last?.entry !== entry) {
          const course: CourseDefinition = JSON.parse(entry.course, (key, value) =>
            key === "url" && value === "bridge-rail" ? bridge : value);
          last = { entry, course };
        }
        return last.course;
      }
    });
  }
  return { ...baseCampaign, chapters: [...baseCampaign.chapters, ...data.chapters], levels: [...levels.values()] };
}

export const PRODUCTION_CAMPAIGN = loadCampaign(published);

// The isolated equipment fixtures retain their original map seed.
export const EQUIPMENT_FIXTURE_STARS = [3, 3, 3, 3, 3, 2, 2, 1, 0, 0] as const;

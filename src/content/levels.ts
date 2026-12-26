import type { ENVIRONMENTS } from "../config/rendering";
import type { SectionedRoad } from "../race/road";
import type { JumpTrick, StagedRoad } from "../race/stages";
import { DEFAULT_RIVALS, type RaceGrid } from "./roster";
import type { EnvironmentZoneDefinition } from "./environments";
import { benchmarkCoinTrails, BENCHMARK_RAMP_TRAILS, type GroundCoinTrail, type RampCoinTrails } from "./collectibles";
import type { EquipmentQualification } from "./equipment";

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

type LevelDefinition<Course extends CourseDefinition = CourseDefinition> = Readonly<{
  id: number;
  environment: keyof typeof ENVIRONMENTS;
  course: Course;
  equipment?: EquipmentQualification;
}>;

export const PLAYABLE_LEVEL: LevelDefinition<typeof ALPINE_COURSE> = { id: 9, environment: "alpine", course: ALPINE_COURSE };

type UnlockRequirements = Readonly<{ totalStars: number }>;

type MapLevel = Readonly<{ id: number; x: number; y: number; seedStars: number; unlock?: UnlockRequirements; isBoss?: boolean }>;

type ChapterMap = Readonly<{
  unlock?: UnlockRequirements;
  levels: readonly MapLevel[];
  boss: MapLevel & { readonly unlock: UnlockRequirements };
}>;

export const CHAPTER_MAP: ChapterMap = {
  levels: [
    { id: 1, x: 29.2, y: 72.6, seedStars: 3 },
    { id: 2, x: 47.1, y: 68.3, seedStars: 3 },
    { id: 3, x: 66.3, y: 63.9, seedStars: 3 },
    { id: 4, x: 61.8, y: 56.8, seedStars: 3 },
    { id: 5, x: 43.9, y: 52.0, seedStars: 3 },
    { id: 6, x: 52.7, y: 45.5, seedStars: 2 },
    { id: 7, x: 63.8, y: 38.4, seedStars: 2 },
    { id: 8, x: 35.0, y: 27.6, seedStars: 1 },
    { id: 9, x: 51.2, y: 33.4, seedStars: 0 },
  ],
  boss: { id: 10, x: 71.5, y: 11.2, seedStars: 0, unlock: { totalStars: 30 }, isBoss: true },
};

export const LEVEL_MAP: readonly MapLevel[] = [...CHAPTER_MAP.levels, CHAPTER_MAP.boss];

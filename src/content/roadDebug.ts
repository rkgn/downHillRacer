import type { AdvancedRampDefinition, CourseDefinition } from "./levels";
import type { RoadSectionDefinition } from "../race/road";
import type { EnvironmentZoneDefinition } from "./environments";
import { compileStages, type StagedRoad } from "../race/stages";
import bridgeRail from "../assets/alpine/bridge-rail.glb?url";
import { POWER_UP_TEST_COURSE } from "./powerUpTest";
import { ALPINE_ART } from "../config/rendering";
import { BENCHMARK_RIVALS } from "../config/gameplay";
import { DEFAULT_RIVALS, type RaceGrid } from "./roster";
import { benchmarkCoinTrails, BENCHMARK_RAMP_TRAILS } from "./collectibles";

const bridge = {
  url: bridgeRail, sourceLength: ALPINE_ART.fence.sourceLength, sourceHalfWidth: ALPINE_ART.fence.sourceHalfWidth,
  tileLength: 8, faceSegments: ALPINE_ART.fence.faceSegments,
  yaw: -Math.PI / 2, baseY: 0.7, anchor: "fence",
} as const;

export const ROAD_DEBUG_COURSE = {
  fenceClearance: 0.4,
  sampleStep: 0.75,
  finishInset: 8,
  ramp: null,
  road: {
    origin: [0, 95, 0],
    initial: { halfWidth: 2.5, grade: -0.035, bank: 0 },
    sections: [
      {
        id: "mountain-approach", name: "Mountain Approach", length: 175, surface: "alpine-asphalt",
        controls: [45, [23, 120], [23, 170]],
        profile: [{ at: 1, halfWidth: 2.5, grade: -0.055, bank: 0 }],
      },
      {
        id: "banked-switch", name: "Banked Switch", length: 145, surface: "alpine-asphalt",
        controls: [20, [49, 85], [49, 107]],
        profile: [
          { at: 0.14, halfWidth: 2.5, grade: -0.16, bank: -10 },
          { at: 0.84, halfWidth: 2.5, grade: -0.15, bank: 10 },
          { at: 1, halfWidth: 2.5, grade: -0.07, bank: 0 },
        ],
      },
      {
        id: "standard-width", name: "Standard Road", length: 100, surface: "alpine-asphalt",
        controls: [30, [-17, 69], [-17, 96]],
        profile: [
          { at: 0.4, halfWidth: 4.15, grade: -0.035, bank: 0 },
          { at: 1, halfWidth: 4.15, grade: -0.035, bank: 0 },
        ],
      },
      {
        id: "highway-merge", name: "Highway Merge", length: 50, surface: "highway-asphalt",
        profile: [{ at: 1, halfWidth: 7, grade: 0, bank: 0 }],
      },
      {
        id: "highway-bridge", name: "Highway Bridge", length: 128, surface: "highway-asphalt",
        asset: bridge,
        profile: [{ at: 1, halfWidth: 7, grade: 0, bank: 0 }],
      },
      {
        id: "mountain-return", name: "Mountain Return", length: 230, surface: "alpine-asphalt",
        controls: [65, [-34, 160], [-34, 224]],
        profile: [
          { at: 0.55, halfWidth: 4.15, grade: -0.1, bank: -5 },
          { at: 1, halfWidth: 4.15, grade: -0.035, bank: 0 },
        ],
      },
    ],
  },
  obstacles: [["cone", 0.38, -1.6], ["barrier", 0.62, 1.8], ["hay", 0.81, -1.5]],
  boosts: [],
  boostHalfWidth: 1.15,
  boostHalfLength: 2.4,
  magnets: [],
  coins: { seed: 19, count: 0, first: 0, spacing: 0, spread: 0 },
} satisfies CourseDefinition;

// Grade, width and bank carry through from the preceding section.
export const ENVIRONMENT_ROUTES = {
  alpine: [
    {
      id: "ridge-straight", length: 96, surface: "alpine-asphalt", boundary: ["metal", "stone"],
      profile: [
        { at: 0.38, halfWidth: 4.6, grade: -0.11, bank: 0 },
        { at: 1, halfWidth: 4.1, grade: -0.19, bank: 0 },
      ],
    },
    {
      id: "cliff-traverse", length: 76, surface: "alpine-asphalt", boundary: ["metal", "rock"],
      turn: { degrees: -34, ease: 0.22 },
      profile: [
        { at: 0.42, halfWidth: 3.95, grade: -0.225, bank: 6 },
        { at: 1, halfWidth: 4.6, grade: -0.15, bank: 0 },
      ],
    },
    {
      id: "pass-hairpin", length: 110, surface: "alpine-asphalt", boundary: ["metal", "stone"],
      turn: { degrees: 174, ease: 0.14 },
      profile: [
        { at: 0.24, halfWidth: 5.05, grade: -0.135, bank: 10 },
        { at: 0.78, halfWidth: 4.85, grade: -0.165, bank: 10 },
        { at: 1, halfWidth: 4.6, grade: -0.18, bank: 0 },
      ],
    },
    {
      id: "pass-exit", length: 110, surface: "alpine-asphalt", boundary: ["metal", "rock"],
      turn: { degrees: -92, ease: 0.24 },
      profile: [
        { at: 0.44, halfWidth: 4.1, grade: -0.19, bank: -7 },
        { at: 1, halfWidth: 5.1, grade: -0.055, bank: 0 },
      ],
    },
  ],
  desert: [
    {
      id: "dune-wash", length: 126, surface: "sand", boundary: "invisible",
      turn: { degrees: -32, ease: 0.36 },
      profile: [
        { at: 0.23, halfWidth: 6.25, grade: 0.045, bank: -2 },
        { at: 0.54, halfWidth: 5.7, grade: -0.095, bank: -3 },
        { at: 0.77, halfWidth: 5.9, grade: 0.035, bank: -1 },
        { at: 1, halfWidth: 4.8, grade: -0.07, bank: 0 },
      ],
    },
    {
      id: "canyon-floor", length: 96, surface: "compacted-dirt", boundary: "rock",
      turn: { degrees: 53, ease: 0.23 },
      profile: [
        { at: 0.35, halfWidth: 4.25, grade: -0.13, bank: 5 },
        { at: 0.7, halfWidth: 4.35, grade: 0.01, bank: 4 },
        { at: 1, halfWidth: 4.8, grade: -0.06, bank: 0 },
      ],
    },
    {
      id: "canyon-lip", length: 98, surface: "compacted-dirt", boundary: "rock",
      profile: [{ at: 1, halfWidth: 4.8, grade: -0.06, bank: 0 }],
    },
  ],
  countryside: [
    {
      id: "valley-lane", length: 82, surface: "alpine-asphalt", boundary: "terrain",
      turn: { degrees: -32, ease: 0.25 },
      profile: [
        { at: 0.38, halfWidth: 3.35, grade: 0.065, bank: -3 },
        { at: 0.70, halfWidth: 3.35, grade: -0.045, bank: -3 },
        { at: 1, halfWidth: 3.6, grade: -0.075, bank: 0 },
      ],
    },
    {
      id: "farm-esses", length: 78, surface: "alpine-asphalt", boundary: ["stone", "terrain"],
      turn: { degrees: 61, ease: 0.24 },
      profile: [
        { at: 0.42, halfWidth: 3.45, grade: -0.11, bank: 6 },
        { at: 1, halfWidth: 5.4, grade: 0, bank: 0 },
      ],
    },
    {
      id: "farm-bridge", length: 64, surface: "concrete", asset: bridge, boundary: "metal",
      profile: [
        { at: 0.5, halfWidth: 7, grade: 0, bank: 0 },
        { at: 1, halfWidth: 4.8, grade: -0.05, bank: -2 },
      ],
    },
    {
      id: "field-track", length: 88, surface: "gravel", boundary: "terrain",
      turn: { degrees: -44, ease: 0.2 },
      profile: [
        { at: 0.38, halfWidth: 3.3, grade: 0.045, bank: -5 },
        { at: 1, halfWidth: 3.95, grade: -0.11, bank: 0 },
      ],
    },
  ],
  snow: [
    {
      id: "snow-shelf", length: 114, surface: "snow", boundary: ["metal", "snowbank"],
      turn: { degrees: -78, ease: 0.25 },
      profile: [
        { at: 0.42, halfWidth: 4.35, grade: -0.205, bank: -9 },
        { at: 1, halfWidth: 4.5, grade: -0.125, bank: 0 },
      ],
    },
    {
      id: "cleared-traverse", length: 104, surface: "highway-asphalt", boundary: ["stone", "snowbank"],
      turn: { degrees: 82, ease: 0.28 },
      profile: [
        { at: 0.43, halfWidth: 4.15, grade: -0.16, bank: 8 },
        { at: 1, halfWidth: 4.5, grade: -0.085, bank: 0 },
      ],
    },
    {
      id: "glacier-run", length: 90, surface: "snow", boundary: "snowbank",
      profile: [
        { at: 0.44, halfWidth: 4.6, grade: -0.10, bank: 0 },
        { at: 1, halfWidth: 5, grade: -0.035, bank: 0 },
      ],
    },
  ],
} satisfies Record<EnvironmentZoneDefinition["environment"], RoadSectionDefinition[]>;

const order = ["alpine", "desert", "countryside", "snow"] as const;
const sections = order.flatMap((id): RoadSectionDefinition[] => ENVIRONMENT_ROUTES[id]);
const length = sections.reduce((total, section) => total + section.length, 0);
const rampStation = sections.slice(0, sections.findIndex(section => section.id === "canyon-lip"))
  .reduce((s, section) => s + section.length, 0) + 24;
let distance = 0;
const environments = order.map(environment => {
  const start = distance / length;
  for (const section of ENVIRONMENT_ROUTES[environment]) distance += section.length;
  return { environment, start, end: distance / length };
});

export const ZONE_DEBUG_COURSE = {
  ...ROAD_DEBUG_COURSE,
  road: {
    ...ROAD_DEBUG_COURSE.road,
    origin: [0, 182, 0],
    initial: { ...ROAD_DEBUG_COURSE.road.initial, halfWidth: 4.15 },
    sections,
  },
  environments,
  raceGrid: {
    commonLaunch: true,
    rivals: DEFAULT_RIVALS.map(entry => ({ ...entry, board: "longboard", attributes: undefined, driving: BENCHMARK_RIVALS[entry.personality] })),
  },
  ramp: { ...POWER_UP_TEST_COURSE.ramp, fraction: rampStation / length },
  obstacles: POWER_UP_TEST_COURSE.obstacles,
  boosts: POWER_UP_TEST_COURSE.boosts,
  magnets: POWER_UP_TEST_COURSE.magnets,
  groundCoinTrails: benchmarkCoinTrails(5.2),
  rampCoinTrails: BENCHMARK_RAMP_TRAILS,
} satisfies CourseDefinition;

const snowEntry = { halfWidth: 5.2, grade: -0.055, bank: 2 };
const desertEntry = { halfWidth: 5.4, grade: -0.06, bank: -2 };
const stagedBenchmark = {
  id: "zones-cinematic",
  seed: 811,
  origin: ZONE_DEBUG_COURSE.road.origin,
  initial: ZONE_DEBUG_COURSE.road.initial,
  stages: [
    { id: "alpine", environment: "alpine", sections: [...ENVIRONMENT_ROUTES.alpine,
      { id: "alpine-run-up", length: 70, surface: "alpine-asphalt", boundary: "metal",
        profile: [{ at: 1, halfWidth: 5, grade: -0.15, bank: 0 }] }] },
    { id: "snow", environment: "snow", initial: snowEntry, sections: [
      { id: "snow-landing", length: 66, surface: "snow", boundary: "snowbank", profile: [{ at: 1, ...snowEntry }] },
      ...ENVIRONMENT_ROUTES.snow,
      { id: "snow-run-up", length: 70, surface: "highway-asphalt", boundary: "metal",
        profile: [{ at: 1, halfWidth: 5, grade: -0.15, bank: 0 }] }] },
    { id: "desert", environment: "desert", initial: desertEntry, sections: [
      { id: "desert-landing", length: 70, surface: "compacted-dirt", boundary: "rock", profile: [{ at: 1, ...desertEntry }] },
      ...ENVIRONMENT_ROUTES.desert] },
    { id: "countryside", environment: "countryside", sections: ENVIRONMENT_ROUTES.countryside },
  ],
  connections: [
    { kind: "airborne", from: "alpine", to: "snow", forward: 42, drop: 29, landingYaw: 0.035,
      ramp: { length: 12, exitGrade: 0.18 }, landing: { length: 61, halfWidth: 4.6 }, speed: [20, 35],
      gravity: 15, airTurnRate: 0.18, tricks: ["Indy", "Melon"], checkpoint: { back: 62, delay: 0.4 },
      camera: { anticipation: 22, height: 1.6, back: 1.8, fov: 8, reveal: 0.34 },
      pickups: { referenceSpeed: 26, offsets: [-1, 0, 1], first: 6, count: 8, spacing: 5, approachMagnet: 15, airMagnet: 23 } },
    { kind: "airborne", from: "snow", to: "desert", forward: 46, drop: 34, landingYaw: -0.04,
      ramp: { length: 12, exitGrade: 0.18 }, landing: { length: 65, halfWidth: 4.7 }, speed: [20, 35],
      gravity: 15, airTurnRate: 0.18, tricks: ["Indy", "Melon"], checkpoint: { back: 62, delay: 0.4 },
      camera: { anticipation: 24, height: 1.8, back: 2, fov: 9, reveal: 0.36 },
      pickups: { referenceSpeed: 26, offsets: [-1, 0, 1], first: 7, count: 8, spacing: 5.3, airMagnet: 25 } },
    { kind: "continuous", from: "desert", to: "countryside" },
  ],
} satisfies StagedRoad;

export function zoneDebugCourse(count?: number, staged = false): CourseDefinition {
  const grid = ZONE_DEBUG_COURSE.raceGrid;
  const original = grid.rivals.length;
  const firstRow = 11;
  const rowSpacing = 4;
  // Keep the expanded grid within the first half of the opening straight.
  const extraRows = 1 + Math.floor((ENVIRONMENT_ROUTES.alpine[0].length / 2 - firstRow) / rowSpacing);
  if (staged) {
    const course = zoneDebugCourse(count);
    const layout = compileStages(stagedBenchmark);
    const connectedRamp = layout.sections.find(section => section.id === "canyon-lip")!;
    const glacier = layout.sections.find(section => section.id === "glacier-run")!;
    const tiltedRamp = (id: string, station: number, side: -1 | 1): AdvancedRampDefinition => ({
      id, fraction: station / layout.length, length: 12, height: 3, halfWidth: 2.65, flatHalfWidth: 2.1, edgeWidth: 0.55,
      lateral: 0, launchAngle: 0.41, tilt: -side * 0.18, direction: side * 0.012,
      landing: { length: 56, halfWidth: 3.5 }, minAirtime: 1.15,
      tricks: [side < 0 ? "BodyRollLeft" : "BodyRollRight", "Ollie", "Indy", "Melon"],
      trails: { speed: 25, start: 0.2, interval: 0.12, count: 8, offsets: [-0.9, 0, 0.9],
        magnet: { offset: 0, time: 0.44 } },
    });
    return { ...course, road: undefined, stages: stagedBenchmark, environments: undefined,
      fenceClearance: ZONE_DEBUG_COURSE.fenceClearance,
      advancedRamps: [tiltedRamp("alpine-left-tilt", 52, -1), tiltedRamp("snow-right-tilt", glacier.start + 27, 1)],
      ramp: { ...POWER_UP_TEST_COURSE.ramp, fraction: (connectedRamp.start + 24) / layout.length } };
  }
  if (count === undefined || count === original || count > original + extraRows * 2) return ZONE_DEBUG_COURSE;
  const rivals: RaceGrid["rivals"][number][] = grid.rivals.slice(0, count);
  for (let index = original; index < count; index++) {
    const extra = index - original;
    const template = grid.rivals[extra % original];
    rivals.push({
      ...template,
      id: `zones-rival-${index + 1}`,
      start: [firstRow + Math.floor(extra / 2) * rowSpacing, extra % 2 === 0 ? -1.45 : 1.45],
    });
  }
  return { ...ZONE_DEBUG_COURSE, raceGrid: { ...grid, rivals } };
}

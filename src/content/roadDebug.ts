import type { CourseDefinition } from "./levels";
import bridgeRail from "../assets/alpine/bridge-rail.glb?url";
import { POWER_UP_TEST_COURSE } from "./powerUpTest";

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
        asset: {
          url: bridgeRail, sourceLength: 8, sourceHalfWidth: 1.92, tileLength: 8,
          yaw: -Math.PI / 2, baseY: 0.7, anchor: "fence",
        },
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

export const ZONE_DEBUG_COURSE: CourseDefinition = {
  ...ROAD_DEBUG_COURSE,
  road: {
    ...ROAD_DEBUG_COURSE.road,
    initial: { ...ROAD_DEBUG_COURSE.road.initial, halfWidth: 4.15 },
    sections: ROAD_DEBUG_COURSE.road.sections.map(section => ({
      ...section,
      profile: section.profile.map(knot => ({ ...knot, halfWidth: Math.max(4.15, knot.halfWidth) })),
    })),
  },
  environments: [
    { environment: "alpine", start: 0, end: 0.23 },
    { environment: "desert", start: 0.23, end: 0.46 },
    { environment: "countryside", start: 0.46, end: 0.73 },
    { environment: "snow", start: 0.73, end: 1 },
  ],
  ramp: { ...POWER_UP_TEST_COURSE.ramp, fraction: 0.43 },
  obstacles: POWER_UP_TEST_COURSE.obstacles,
  boosts: POWER_UP_TEST_COURSE.boosts,
  magnets: POWER_UP_TEST_COURSE.magnets,
  coins: POWER_UP_TEST_COURSE.coins,
  magnetCoinTrail: { ...POWER_UP_TEST_COURSE.magnetCoinTrail, lengthMetres: 54 },
};

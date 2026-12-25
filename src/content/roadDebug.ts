import type { CourseDefinition } from "./levels";
import bridgeRail from "../assets/alpine/bridge-rail.glb?url";

export const ROAD_DEBUG_COURSE: CourseDefinition = {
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
};

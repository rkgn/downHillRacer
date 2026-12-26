import { PHYSICS, POWER_UPS } from "../config/gameplay";
import { PLAYABLE_LEVEL, type CourseDefinition } from "./levels";

export const POWER_UP_TEST_SPEED_BOOSTERS = 5;

export const POWER_UP_TEST_COURSE = {
  ...PLAYABLE_LEVEL.course,
  groundCoinTrails: undefined,
  rampCoinTrails: undefined,
  magnets: [
    [0.025, 0], [0.12, 0.65], [0.21, -0.65], [0.30, 0],
    [0.39, 0], [0.48, 0.65], [0.57, -0.65], [0.66, 0],
    [0.75, -0.65], [0.84, 0.65], [0.92, 0],
  ],
  coins: { seed: 19, count: 80, first: 0.012, spacing: 0.012, spread: 5 },
  magnetCoinTrail: {
    firstMetres: 2,
    spacingMetres: 6,
    lengthMetres: PHYSICS.speed.maximum * POWER_UPS.magnet.duration,
    lateralOffsets: [-2.1, 2.1],
  },
} satisfies CourseDefinition;

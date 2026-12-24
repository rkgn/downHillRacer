import { RACE_RULES } from "../config/gameplay";

export function starsForTime(time: number): number {
  if (time < RACE_RULES.stars.threeSeconds) return 3;
  if (time < RACE_RULES.stars.twoSeconds) return 2;
  if (time < RACE_RULES.stars.oneSeconds) return 1;
  return 1;
}

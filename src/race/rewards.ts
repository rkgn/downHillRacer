import type { RaceRewardComponent, RaceRewards } from "../content/levels";
import { starsForPlace } from "./scoring";

export type RewardBreakdown = Readonly<Record<RaceRewardComponent, number> & { total: number; adBonus: number }>;

const coinAmount = (amount: number) => Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(amount)));

export function pickupCoins(pickups: number, rules: RaceRewards): number {
  return coinAmount(pickups * rules.perPickup);
}

export function raceRewards(
  rules: RaceRewards, place: number, pickups: number, firstCompletion: boolean, replay: boolean,
): RewardBreakdown {
  const components = {
    collected: pickupCoins(pickups, rules),
    podium: starsForPlace(place) > 0 ? rules.podium[place - 1] : 0,
    firstCompletion: firstCompletion ? rules.firstCompletion : 0,
    repeat: replay && !firstCompletion ? rules.repeat : 0,
  };
  const total = coinAmount(Object.values(components).reduce((sum, value) => sum + value, 0));
  const ad = rules.rewardedAd;
  const adBonus = ad && place <= (ad.maximumPlace ?? Infinity)
    ? coinAmount([...new Set(ad.components)].reduce((sum, key) => sum + components[key], 0) * (ad.multiplier - 1)) : 0;
  return { ...components, total, adBonus };
}

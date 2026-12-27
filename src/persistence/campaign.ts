import { campaignProgress, syncCampaignProgress } from "../race/progression";
import { DEFAULT_RIVALS } from "../content/roster";
import { raceRewards, type RewardBreakdown } from "../race/rewards";
import { starsForPlace } from "../race/scoring";
import type { RewardedAdOutcome, RewardedAdProvider, RewardedAdRequest } from "../app/rewardedAds";
import { campaignForSlot, loadSave, validAttemptId, validCoinAmount, withSaveLock, writeSave, type SaveSlot } from "./save";

export type RaceFinish = Readonly<{
  attemptId: string;
  levelId: number;
  place: number;
  field: number;
  seconds: number;
  pickups: number;
}>;
export type RaceReceipt = Readonly<{ rewards: RewardBreakdown; best: boolean }>;

export function settleRace(slot: SaveSlot, finish: RaceFinish) {
  const { attemptId, levelId, place, field, seconds, pickups } = finish;
  return withSaveLock(slot, () => {
    const campaign = campaignForSlot(slot);
    const save = loadSave(slot);
    const progress = campaignProgress(campaign, save);
    const level = progress.levelById.get(levelId);
    if (!level || !progress.access.get(levelId)?.unlocked || !validAttemptId(attemptId)
      || !Number.isSafeInteger(place) || place < 1 || place > field
      || field !== (level.course.raceGrid?.rivals ?? DEFAULT_RIVALS).length + 1
      || !Number.isFinite(seconds) || seconds <= 0 || !validCoinAmount(pickups)) {
      throw new RangeError("Invalid race finish.");
    }
    if (Object.hasOwn(save.campaign.raceClaims, attemptId)) return null;
    const previous = save.levels[levelId];
    const stars = starsForPlace(place);
    const first = stars > 0 && !save.campaign.firstCompletions[levelId];
    const rewards = raceRewards(level.rewards, place, pickups, first, previous.bestTime !== null || previous.stars > 0);
    const best = previous.bestTime === null || seconds < previous.bestTime;
    save.coins = Math.min(Number.MAX_SAFE_INTEGER, save.coins + rewards.total);
    save.levels[levelId] = { ...previous, stars: Math.max(previous.stars, stars), bestTime: best ? seconds : previous.bestTime };
    if (first) save.campaign.firstCompletions[levelId] = true;
    save.campaign.raceClaims[attemptId] = { levelId, adBonus: rewards.adBonus, adClaimed: false };
    const next = syncCampaignProgress(save, campaign);
    writeSave(next, slot);
    return { rewards, best } satisfies RaceReceipt;
  });
}

function eligibleReward(slot: SaveSlot, request: RewardedAdRequest, save = loadSave(slot)): number {
  const campaign = campaignForSlot(slot);
  if (request.kind === "chapter") {
    return campaignProgress(campaign, save).chapters.get(request.chapterId)?.adEligible ? 1 : 0;
  }
  if (!validAttemptId(request.attemptId)) return 0;
  const claim = save.campaign.raceClaims[request.attemptId];
  if (!claim || claim.adClaimed) return 0;
  return claim.adBonus;
}

export async function claimRewardedAd(slot: SaveSlot, provider: RewardedAdProvider, request: RewardedAdRequest): Promise<{
  outcome: RewardedAdOutcome | "already-claimed";
  coins: number;
}> {
  try {
    if (!eligibleReward(slot, request)) return { outcome: "already-claimed", coins: 0 };
    if (!provider.available(request)) return { outcome: "unavailable", coins: 0 };
    const outcome = await provider.show(request);
    if (outcome !== "completed") return { outcome, coins: 0 };
    return await grantReward(slot, request);
  } catch {
    return { outcome: "failed", coins: 0 };
  }
}

export async function claimTesterCoins(slot: SaveSlot, attemptId: string) {
  if (slot !== "tester" && slot !== "campaign" && slot !== "campaignGarage" && slot !== "campaignChapter") {
    throw Error("Test rewards require an isolated tester save.");
  }
  return (await grantReward(slot, { kind: "race-coins", attemptId })).coins;
}

function grantReward(slot: SaveSlot, request: RewardedAdRequest) {
  return withSaveLock(slot, () => {
    const save = loadSave(slot);
    const amount = eligibleReward(slot, request, save);
    if (!amount) return { outcome: "already-claimed" as const, coins: 0 };
    let coins = 0;
    if (request.kind === "chapter") {
      save.campaign.rewardedChapters[request.chapterId] = true;
    } else {
      coins = Math.min(amount, Number.MAX_SAFE_INTEGER - save.coins);
      save.coins += coins;
      save.campaign.raceClaims[request.attemptId].adClaimed = true;
    }
    writeSave(syncCampaignProgress(save, campaignForSlot(slot)), slot);
    return { outcome: "completed" as const, coins };
  });
}

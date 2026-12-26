export type RewardedAdRequest = Readonly<
  { kind: "race-coins"; attemptId: string } | { kind: "chapter"; chapterId: string }
>;
export type RewardedAdOutcome = "completed" | "failed" | "cancelled" | "unavailable";

export interface RewardedAdProvider {
  available(request: RewardedAdRequest): boolean;
  show(request: RewardedAdRequest): Promise<RewardedAdOutcome>;
}

export const unavailableRewardedAds: RewardedAdProvider = {
  available: () => false,
  show: async () => "unavailable",
};

export function debugRewardedAds(outcome: string | null): RewardedAdProvider {
  switch (outcome) {
    case "completed":
    case "failed":
    case "cancelled":
      return { available: () => true, show: async () => outcome };
    default:
      return unavailableRewardedAds;
  }
}

export const adNotice = {
  completed: "Reward received.",
  failed: "The video could not finish. Try again or continue.",
  cancelled: "Video cancelled.",
  unavailable: "No video available. You can keep playing.",
} satisfies Record<RewardedAdOutcome, string>;

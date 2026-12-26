import type { EquipmentQualification } from "./equipment";

export const EQUIPMENT_TEST = {
  coins: 28000,
  lowCoins: 0,
  bonusStars: 8,
  qualification: {
    soft: { mode: "soft", recommendedPR: 500 },
    hard: { mode: "hard", recommendedPR: 500, minimumPR: 460 },
  },
} as const satisfies {
  coins: number;
  lowCoins: number;
  bonusStars: number;
  qualification: Record<"soft" | "hard", EquipmentQualification>;
};

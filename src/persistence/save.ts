import { EQUIPMENT_FIXTURE_STARS, PLAYABLE_LEVEL, PRODUCTION_CAMPAIGN, type CampaignDefinition } from "../content/levels";
import { DEVELOPMENT_CAMPAIGN } from "../content/campaignTest";
import { syncCampaignProgress } from "../race/progression";
import { BOARD_ATTRIBUTE_KEYS, SKATEBOARD_IDS, STARTER_BOARD, isSkateboardId, validUpgradeTier, type SkateboardId, type UpgradeTiers } from "../content/equipment";
import { EQUIPMENT_TEST } from "../content/equipmentTest";

export type LevelProgress = {
  stars: number;
  bestTime: number | null;
  status: "completed" | "current" | "locked";
};

export type SaveData = {
  coins: number;
  bonusStars: number;
  muted: boolean;
  lowQuality: boolean;
  levels: Record<string, LevelProgress>;
  seeded: boolean;
  inventory: { speedBoosters: number };
  equipment: EquipmentInventory;
  campaign: CampaignSave;
};

export type CampaignSave = {
  unlockedLevels: Record<string, true>;
  unlockedChapters: Record<string, true>;
  firstCompletions: Record<string, true>;
  rewardedChapters: Record<string, true>;
  raceClaims: Record<string, { levelId: number; adBonus: number; adClaimed: boolean }>;
};

export type EquipmentInventory = Readonly<{
  owned: Readonly<Partial<Record<SkateboardId, UpgradeTiers>>>;
  equipped: SkateboardId;
}>;

const SAVE_KEYS = {
  tester: "downhill-legends-ad-free-tester-v1",
  production: "downhill-legends-race-v1",
  equipment: "downhill-legends-equipment-test-v1",
  equipmentLow: "downhill-legends-equipment-test-low-v1",
  campaign: "downhill-legends-campaign-test-v1",
  campaignChapter: "downhill-legends-campaign-chapter-v1",
  campaignGarage: "downhill-legends-campaign-garage-v1",
  raceDebug: "downhill-legends-race-debug-v1",
};

export type SaveSlot = keyof typeof SAVE_KEYS;

const EQUIPMENT_FIXTURE_CAMPAIGN = { ...PRODUCTION_CAMPAIGN, boardRequirements: undefined };

export function campaignForSlot(slot: SaveSlot): CampaignDefinition {
  if (slot === "equipment" || slot === "equipmentLow") return EQUIPMENT_FIXTURE_CAMPAIGN;
  return slot === "campaign" || slot === "campaignChapter" || slot === "campaignGarage" ? DEVELOPMENT_CAMPAIGN : PRODUCTION_CAMPAIGN;
}

export function defaultSave(slot: SaveSlot = "production"): SaveData {
  const levels: Record<string, LevelProgress> = {};
  const campaign = campaignForSlot(slot);
  if (slot === "equipment" || slot === "equipmentLow") EQUIPMENT_FIXTURE_STARS.forEach((stars, index) => {
    const id = index + 1;
    levels[id] = {
      stars,
      bestTime: null,
      status: id < PLAYABLE_LEVEL.id ? "completed" : id === PLAYABLE_LEVEL.id ? "current" : "locked",
    };
  });
  if (slot === "campaignChapter" || slot === "campaignGarage") {
    for (const [index, stars] of (slot === "campaignChapter" ? [2, 2, 2] : [3, 2, 2]).entries()) {
      levels[index + 1] = { stars, bestTime: null, status: "completed" };
    }
  }
  const coins = slot === "campaignGarage" || slot === "equipment" ? EQUIPMENT_TEST.coins
    : slot === "equipmentLow" ? EQUIPMENT_TEST.lowCoins : slot === "raceDebug" ? 0 : 1245;
  const firstCompletions = Object.fromEntries(Object.entries(levels).filter(([, entry]) => entry.stars > 0).map(([id]) => [id, true as const]));
  return syncCampaignProgress({
    coins, bonusStars: slot === "equipment" || slot === "equipmentLow" ? EQUIPMENT_TEST.bonusStars : 0,
    muted: false, lowQuality: false, levels, seeded: true, inventory: { speedBoosters: 0 },
    equipment: { owned: { [STARTER_BOARD]: {} }, equipped: STARTER_BOARD },
    campaign: { unlockedLevels: {}, unlockedChapters: {}, firstCompletions, rewardedChapters: {}, raceClaims: {} },
  }, campaign);
}

function restoreEquipment(value: unknown): EquipmentInventory {
  const owned: Partial<Record<SkateboardId, UpgradeTiers>> = { [STARTER_BOARD]: {} };
  if (typeof value !== "object" || value === null) return { owned, equipped: STARTER_BOARD };
  const { equipped, owned: raw } = value as Partial<EquipmentInventory>;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const board of SKATEBOARD_IDS) {
      const tiers = Object.hasOwn(raw, board) ? raw[board] : undefined;
      if (!tiers || typeof tiers !== "object" || Array.isArray(tiers)) continue;
      owned[board] = Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(attribute => [attribute, validUpgradeTier(board, attribute, tiers[attribute])]));
    }
  }
  return { owned, equipped: isSkateboardId(equipped) && owned[equipped] ? equipped : STARTER_BOARD };
}

export function validCoinAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function validAttemptId(id: string): boolean {
  return /^[0-9a-f]{32}$/.test(id);
}

export function newAttemptId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function loadSave(slot: SaveSlot = "production"): SaveData {
  const base = defaultSave(slot);
  try {
    const raw = localStorage.getItem(SAVE_KEYS[slot]);
    if (!raw) return base;
    const parsed = record(JSON.parse(raw));
    const quantity = record(parsed.inventory).speedBoosters;
    const levels = { ...base.levels };
    for (const [id, value] of Object.entries(record(parsed.levels))) {
      if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) continue;
      const { stars, bestTime, status } = record(value);
      if (!Object.keys(record(value)).length) continue;
      levels[id] = {
        stars: validCoinAmount(stars) && stars <= 3 ? stars : 0,
        bestTime: typeof bestTime === "number" && Number.isFinite(bestTime) && bestTime > 0 ? bestTime : null,
        status: status === "completed" || status === "current" ? status : "locked",
      };
    }
    const definition = campaignForSlot(slot);
    const saved = record(parsed.campaign);
    const knownLevels = new Set(definition.levels.map(level => level.id));
    const knownChapters = new Set(definition.chapters.map(chapter => chapter.id));
    const flags = (value: unknown, valid: (id: string) => boolean) =>
      Object.fromEntries(Object.entries(record(value)).filter(([id, flag]) => flag === true && valid(id)).map(([id]) => [id, true as const]));
    const raceClaims: CampaignSave["raceClaims"] = {};
    for (const [id, value] of Object.entries(record(saved.raceClaims))) {
      const { levelId, adBonus, adClaimed } = record(value);
      if (validAttemptId(id) && typeof levelId === "number" && knownLevels.has(levelId) && validCoinAmount(adBonus)
        && typeof adClaimed === "boolean") raceClaims[id] = { levelId, adBonus, adClaimed };
    }
    const firstCompletions = flags(saved.firstCompletions, id => Object.hasOwn(levels, id));
    for (const [id, entry] of Object.entries(levels)) if (entry.stars > 0 || entry.status === "completed") firstCompletions[id] = true;
    return syncCampaignProgress({
      ...base,
      coins: validCoinAmount(parsed.coins) ? parsed.coins : base.coins,
      bonusStars: validCoinAmount(parsed.bonusStars) ? parsed.bonusStars : base.bonusStars,
      muted: typeof parsed.muted === "boolean" ? parsed.muted : base.muted,
      lowQuality: typeof parsed.lowQuality === "boolean" ? parsed.lowQuality : base.lowQuality,
      seeded: typeof parsed.seeded === "boolean" ? parsed.seeded : base.seeded,
      levels,
      inventory: { speedBoosters: validCoinAmount(quantity) ? quantity : 0 },
      equipment: restoreEquipment(parsed.equipment),
      campaign: {
        unlockedLevels: flags(saved.unlockedLevels, id => knownLevels.has(Number(id)) && String(Number(id)) === id),
        unlockedChapters: flags(saved.unlockedChapters, id => knownChapters.has(id)),
        rewardedChapters: flags(saved.rewardedChapters, id => definition.chapters.some(chapter => chapter.id === id && chapter.rewardedUnlock)),
        firstCompletions,
        raceClaims,
      },
    }, definition);
  } catch {
    return base;
  }
}

export function writeSave(data: SaveData, slot: SaveSlot = "production"): void {
  localStorage.setItem(SAVE_KEYS[slot], JSON.stringify(data));
}

// All game writes to a single slot share this lock, including rewards and inventory.
export function withSaveLock<T>(slot: SaveSlot, update: () => T): T | Promise<T> {
  const locks = globalThis.window?.navigator?.locks;
  return locks ? locks.request(SAVE_KEYS[slot], update) : update();
}

export function changeSpeedBoosterQuantity(data: SaveData, change: number, slot: SaveSlot = "production"): boolean {
  const quantity = data.inventory.speedBoosters + change;
  if (!Number.isSafeInteger(change) || !Number.isSafeInteger(quantity) || quantity < 0) return false;
  const inventory = { ...data.inventory, speedBoosters: quantity };
  try {
    writeSave({ ...data, inventory }, slot);
  } catch {
    return false;
  }
  data.inventory = inventory;
  return true;
}

export function totalStars(data: SaveData): number {
  return (data.bonusStars || 0) + Object.values(data.levels).reduce((sum, level) => sum + (level.stars || 0), 0);
}

import { LEVEL_MAP, PLAYABLE_LEVEL } from "../content/levels";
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
};

export type EquipmentInventory = Readonly<{
  owned: Readonly<Partial<Record<SkateboardId, UpgradeTiers>>>;
  equipped: SkateboardId;
}>;

const SAVE_KEYS = {
  production: "downhill-legends-race-v1",
  equipment: "downhill-legends-equipment-test-v1",
  equipmentLow: "downhill-legends-equipment-test-low-v1",
};

export type SaveSlot = keyof typeof SAVE_KEYS;

export function defaultSave(slot: SaveSlot = "production"): SaveData {
  const levels: Record<string, LevelProgress> = {};
  for (const { id, seedStars } of LEVEL_MAP) {
    levels[String(id)] = {
      stars: seedStars,
      bestTime: null,
      status: id < PLAYABLE_LEVEL.id ? "completed" : id === PLAYABLE_LEVEL.id ? "current" : "locked",
    };
  }
  const coins = slot === "production" ? 1245 : slot === "equipment" ? EQUIPMENT_TEST.coins : EQUIPMENT_TEST.lowCoins;
  return {
    coins, bonusStars: slot === "production" ? 7 : EQUIPMENT_TEST.bonusStars,
    muted: false, lowQuality: false, levels, seeded: true, inventory: { speedBoosters: 0 },
    equipment: { owned: { [STARTER_BOARD]: {} }, equipped: STARTER_BOARD },
  };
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

export function loadSave(slot: SaveSlot = "production"): SaveData {
  const base = defaultSave(slot);
  try {
    const raw = localStorage.getItem(SAVE_KEYS[slot]);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as SaveData;
    const quantity = parsed.inventory?.speedBoosters;
    return {
      ...base,
      ...parsed,
      coins: Number.isSafeInteger(parsed.coins) && parsed.coins >= 0 ? parsed.coins : base.coins,
      levels: { ...base.levels, ...(parsed.levels ?? {}) },
      inventory: { ...parsed.inventory, speedBoosters: Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : 0 },
      equipment: restoreEquipment(parsed.equipment),
    };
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

export function changeSpeedBoosterQuantity(data: SaveData, change: number): boolean {
  const quantity = data.inventory.speedBoosters + change;
  if (!Number.isSafeInteger(change) || !Number.isSafeInteger(quantity) || quantity < 0) return false;
  const inventory = { ...data.inventory, speedBoosters: quantity };
  try {
    writeSave({ ...data, inventory });
  } catch {
    return false;
  }
  data.inventory = inventory;
  return true;
}

export function totalStars(data: SaveData): number {
  return (data.bonusStars || 0) + Object.values(data.levels).reduce((sum, level) => sum + (level.stars || 0), 0);
}

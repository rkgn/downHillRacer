import { LEVEL_MAP, PLAYABLE_LEVEL } from "../content/levels";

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
};

const KEY = "downhill-legends-race-v1";

export function defaultSave(): SaveData {
  const levels: Record<string, LevelProgress> = {};
  for (const { id, seedStars } of LEVEL_MAP) {
    levels[String(id)] = {
      stars: seedStars,
      bestTime: null,
      status: id < PLAYABLE_LEVEL.id ? "completed" : id === PLAYABLE_LEVEL.id ? "current" : "locked",
    };
  }
  return { coins: 1245, bonusStars: 7, muted: false, lowQuality: false, levels, seeded: true };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as SaveData;
    const base = defaultSave();
    return {
      ...base,
      ...parsed,
      levels: { ...base.levels, ...(parsed.levels ?? {}) },
    };
  } catch {
    return defaultSave();
  }
}

export function writeSave(data: SaveData): void {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function totalStars(data: SaveData): number {
  return (data.bonusStars || 0) + Object.values(data.levels).reduce((sum, level) => sum + (level.stars || 0), 0);
}

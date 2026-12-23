export type GhostSample = [number, number, number, number];

export type LevelSave = {
  stars: number;
  bestTime: number | null;
  ghost: GhostSample[] | null;
};

export type SaveData = {
  coins: number;
  muted: boolean;
  board: string;
  ownedBoards: string[];
  levels: Record<string, LevelSave>;
  dailyKey: string;
  dailyBest: number | null;
};

const KEY = "downhill-legends-v1";

const EMPTY_LEVEL = (): LevelSave => ({ stars: 0, bestTime: null, ghost: null });

export function defaultSave(): SaveData {
  return {
    coins: 0,
    muted: false,
    board: "sunset",
    ownedBoards: ["sunset"],
    levels: {},
    dailyKey: "",
    dailyBest: null,
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as SaveData;
    return { ...defaultSave(), ...parsed, levels: parsed.levels ?? {}, ownedBoards: parsed.ownedBoards ?? ["sunset"] };
  } catch {
    return defaultSave();
  }
}

export function writeSave(data: SaveData): void {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function levelSave(data: SaveData, id: string): LevelSave {
  if (!data.levels[id]) data.levels[id] = EMPTY_LEVEL();
  return data.levels[id];
}

export function totalStars(data: SaveData): number {
  return Object.values(data.levels).reduce((sum, level) => sum + (level.stars || 0), 0);
}

export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

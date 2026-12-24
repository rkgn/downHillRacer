import type { HomeState } from "../home/home";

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

const SEED_STARS: Record<string, number> = {
  "1": 3,
  "2": 3,
  "3": 3,
  "4": 3,
  "5": 3,
  "6": 2,
  "7": 2,
  "8": 1,
  "9": 0,
  "10": 0,
};

export function defaultSave(): SaveData {
  const levels: Record<string, LevelProgress> = {};
  for (const [id, stars] of Object.entries(SEED_STARS)) {
    const n = Number(id);
    levels[id] = {
      stars,
      bestTime: null,
      status: n < 9 ? "completed" : n === 9 ? "current" : "locked",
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

export function homeStateFromSave(data: SaveData): HomeState {
  const levels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((id) => {
    const progress = data.levels[String(id)] ?? defaultSave().levels[String(id)];
    const layout = HOME_LAYOUT[id - 1];
    return {
      id,
      x: layout.x,
      y: layout.y,
      stars: progress.stars,
      maxStars: 3,
      status: progress.status,
      isBoss: id === 10,
    };
  });
  const current = levels.find((level) => level.status === "current") ?? levels[8];
  return {
    totalStars: totalStars(data),
    coins: data.coins,
    currentLevel: current.id,
    selectedLevel: current.id,
    gateRequiredStars: 30,
    activeTab: "boards",
    levels,
  };
}

const HOME_LAYOUT = [
  { x: 29.2, y: 72.6 },
  { x: 47.1, y: 68.3 },
  { x: 66.3, y: 63.9 },
  { x: 61.8, y: 56.8 },
  { x: 43.9, y: 52.0 },
  { x: 52.7, y: 45.5 },
  { x: 63.8, y: 38.4 },
  { x: 35.0, y: 27.6 },
  { x: 51.2, y: 33.4 },
  { x: 71.5, y: 11.2 },
];

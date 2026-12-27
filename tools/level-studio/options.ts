import { CHARACTERS, SKATEBOARDS, SKATEBOARD_IDS, type SkateboardId } from "../../src/content/equipment";
import { DEFAULT_RIVALS } from "../../src/content/roster";
import { ROAD_SURFACES, ZONE_ENVIRONMENTS } from "../../src/content/environments";
import { OBSTACLE_GEOMETRY } from "../../src/config/rendering";
import type { RoadBoundary, RoadSurfaceId } from "../../src/race/road";
import { PLAYABLE_LEVEL, type ObstacleKind } from "../../src/content/levels";

export type Environment = keyof typeof ZONE_ENVIRONMENTS;
export const environments = Object.keys(ZONE_ENVIRONMENTS) as Environment[];
export const styles = {
  alpine: { name: "Mountain / Alpine", color: "#62cbbe", edge: "metal", surface: "alpine-asphalt" },
  desert: { name: "Desert", color: "#efac63", edge: "rock", surface: "compacted-dirt" },
  snow: { name: "Snow", color: "#aedaff", edge: "snowbank", surface: "snow" },
  countryside: { name: "Countryside", color: "#a1cd62", edge: "terrain", surface: "gravel" }
} as const satisfies Record<Environment, { name: string; color: string; edge: RoadBoundary; surface: RoadSurfaceId }>;
export const edges = {
  timber: "Timber Fence", metal: "Metal Barrier", stone: "Stone Wall", rock: "Rocky Edge",
  snowbank: "Snowbank", terrain: "Natural Edge", invisible: "Invisible Boundary"
} satisfies Record<RoadBoundary, string>;
export const surfaces = {
  "alpine-asphalt": "Asphalt", "highway-asphalt": "Highway Asphalt", "compacted-dirt": "Dirt",
  sand: "Sand", gravel: "Gravel", snow: "Snow", concrete: "Concrete"
} satisfies Record<keyof typeof ROAD_SURFACES, string>;
export const obstacles = Object.keys(OBSTACLE_GEOMETRY) as ObstacleKind[];
export const obstacleNames = { cone: "Traffic Cone", hay: "Hay Bale", barrier: "Barrier", log: "Log", rock: "Rock" };
export const characters = Object.keys(CHARACTERS) as (keyof typeof CHARACTERS)[];
export const riderName = (key: typeof characters[number]) => DEFAULT_RIVALS.find(r => r.character === key)?.name ?? "Hero";
export const boards = SKATEBOARD_IDS;
export const boardName = (key: SkateboardId) => SKATEBOARDS[key].name;
export const limits = { roads: 64, rivals: 64, length: 30000, minRoad: 20, width: [6, 24], objects: 500, ramps: 60, coins: 5000, batch: 100 };
export const normalWidth = PLAYABLE_LEVEL.course.roadHalf * 2;
export const slopes = { Gentle: 4, Moderate: 8, Steep: 14 };
export const curves = ["Straight", "Gentle Curves", "Moderate Curves", "Sharp Curves", "Mixed Curves"] as const;
export type Curve = typeof curves[number];
export const difficulties = ["Easy", "Medium", "Hard", "Expert"] as const;
export type Difficulty = typeof difficulties[number];
export const presets = {
  Easy: { curve: curves[1], slope: 4, obstacles: 5, coins: 60, lines: 1, magnets: 2, ramps: 0, rivals: 2, board: "longboard", personality: "balanced", pace: 0.84 },
  Medium: { curve: curves[2], slope: 6, obstacles: 8, coins: 90, lines: 2, magnets: 3, ramps: 1, rivals: 3, board: "longboard", personality: "technical", pace: 0.91 },
  Hard: { curve: curves[4], slope: 8, obstacles: 11, coins: 120, lines: 3, magnets: 4, ramps: 1, rivals: 5, board: "handling", personality: "technical", pace: 0.95 },
  Expert: { curve: curves[3], slope: 10, obstacles: 15, coins: 150, lines: 3, magnets: 4, ramps: 2, rivals: 7, board: "speed", personality: "aggressive", pace: 0.98 }
} as const;
export function difficulty(label: string): Difficulty {
  return difficulties.find(x => x === label) ?? (label === "advanced" ? "Hard" : label === "intermediate" ? "Medium" : "Easy");
}
export const metres = (n: number) => Number(n.toFixed(2)) + " m";
export const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;

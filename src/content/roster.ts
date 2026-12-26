import type { RIVAL_PROFILES, RivalDrivingProfile } from "../config/gameplay";
import { STARTER_BOARD, type BoardSetup, type CHARACTERS } from "./equipment";

export type RacerId = string;

export type RacerEntry = BoardSetup & Readonly<{
  id: RacerId;
  name: string;
  isPlayer: boolean;
  character: keyof typeof CHARACTERS;
  start: readonly [distance: number, lateral: number];
  personality: keyof typeof RIVAL_PROFILES;
  driving?: RivalDrivingProfile;
  lineBias: number;
}>;

export type RaceGrid = Readonly<{
  player?: BoardSetup;
  rivals: readonly Omit<RacerEntry, "isPlayer">[];
  commonLaunch?: boolean;
  seed?: number;
}>;

export const PLAYER_ENTRY = {
  id: "hero", name: "You", isPlayer: true, character: "hero", board: STARTER_BOARD, start: [5, 0], personality: "balanced", lineBias: 0,
} as const satisfies RacerEntry;

export const DEFAULT_RIVALS = [
  { id: "girl", name: "Mia", character: "girl", board: "longboard", start: [7.2, -1.45], personality: "balanced", lineBias: -0.35 },
  // Keep the tuned rival profiles independent of player shop stock.
  { id: "frost", name: "Frost", character: "frost", board: "handling", attributes: { handling: 1.35, stability: 1.2 },
    start: [7.0, 1.45], personality: "technical", lineBias: 0.4 },
  { id: "zip", name: "Zip", character: "zip", board: "speed", attributes: { maxNormalSpeed: 29.5, acceleration: 1.35 },
    start: [6.2, 0.2], personality: "aggressive", lineBias: 0.1 },
] as const satisfies RaceGrid["rivals"];

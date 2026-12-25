import type { RIVAL_PROFILES } from "../config/gameplay";
import type { CHARACTERS, SKATEBOARDS } from "./equipment";

export type RacerId = "hero" | "girl" | "frost" | "zip";

type RosterEntry = Readonly<{
  id: RacerId;
  name: string;
  isPlayer: boolean;
  character: keyof typeof CHARACTERS;
  board: keyof typeof SKATEBOARDS;
  start: readonly [distance: number, lateral: number];
  personality: keyof typeof RIVAL_PROFILES;
  lineBias: number;
}>;

// Keep the player first. Simulation, ranking ties and view loading use this order.
export const RACE_ROSTER: readonly RosterEntry[] = [
  { id: "hero", name: "You", isPlayer: true, character: "hero", board: "longboard", start: [5, 0], personality: "balanced", lineBias: 0 },
  { id: "girl", name: "Mia", isPlayer: false, character: "girl", board: "longboard", start: [7.2, -1.45], personality: "balanced", lineBias: -0.35 },
  { id: "frost", name: "Frost", isPlayer: false, character: "frost", board: "longboard", start: [7.0, 1.45], personality: "technical", lineBias: 0.4 },
  { id: "zip", name: "Zip", isPlayer: false, character: "zip", board: "longboard", start: [6.2, 0.2], personality: "aggressive", lineBias: 0.1 },
];

import type { CHARACTERS, SKATEBOARDS } from "./equipment";

export type RacerId = "hero" | "girl" | "frost" | "zip";

type RosterEntry = Readonly<{
  id: RacerId;
  name: string;
  isPlayer: boolean;
  character: keyof typeof CHARACTERS;
  board: keyof typeof SKATEBOARDS;
  start: readonly [distance: number, lateral: number];
  skill: number;
  aiSkill: number;
  lineBias: number;
}>;

// Keep the player first. Simulation, ranking ties and view loading use this order.
export const RACE_ROSTER: readonly RosterEntry[] = [
  { id: "hero", name: "You", isPlayer: true, character: "hero", board: "longboard", start: [5, 0], skill: 1, aiSkill: 0.94, lineBias: 0 },
  { id: "girl", name: "Mia", isPlayer: false, character: "girl", board: "longboard", start: [7.2, -1.45], skill: 0.96, aiSkill: 0.96, lineBias: -0.35 },
  { id: "frost", name: "Frost", isPlayer: false, character: "frost", board: "longboard", start: [7.0, 1.45], skill: 0.985, aiSkill: 0.985, lineBias: 0.4 },
  { id: "zip", name: "Zip", isPlayer: false, character: "zip", board: "longboard", start: [6.2, 0.2], skill: 0.94, aiSkill: 0.94, lineBias: 0.1 },
];

export const AI_SKILL_BY_RACER: ReadonlyMap<RacerId, number> = new Map(RACE_ROSTER.map(({ id, aiSkill }) => [id, aiSkill]));

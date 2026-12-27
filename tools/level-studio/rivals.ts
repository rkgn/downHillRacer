import { BENCHMARK_RIVALS } from "../../src/config/gameplay";
import { DEFAULT_RIVALS, type RaceGrid } from "../../src/content/roster";
import { copy, type Draft, type Mutable } from "./draft";
import { difficulty, limits, presets, riderName, type Difficulty } from "./options";

export type Rival = Mutable<RaceGrid["rivals"][number]>;
export function roster(d: Draft): Mutable<RaceGrid> {
  return d.level.course.raceGrid ??= { rivals: copy(DEFAULT_RIVALS) };
}
export const rivalTier = (d: Draft) => d.rivalDifficulty ?? difficulty(d.difficulty);
function tune(d: Draft, r: Rival) {
  const p = presets[rivalTier(d)];
  r.personality = p.personality;
  r.driving = { ...BENCHMARK_RIVALS[r.personality], preferredSpeed: p.pace };
  if (!d.manualBoards) {
    r.board = p.board;
    delete r.attributes; delete r.upgrades;
  }
}
export function setRivals(d: Draft, n: number) {
  if (!Number.isInteger(n) || n < 0 || n > limits.rivals) throw Error("Choose 0 to " + limits.rivals + " rivals.");
  const grid = roster(d), rs = grid.rivals;
  rs.splice(n);
  while (rs.length < n) {
    const i = rs.length, example = DEFAULT_RIVALS[i % DEFAULT_RIVALS.length];
    const r: Rival = {
      ...example, id: "rider-" + i, board: presets[rivalTier(d)].board,
      name: riderName(example.character), start: [8 + Math.floor(i / 2) * 3, i % 2 ? -1.35 : 1.35]
    };
    while (rs.some(old => old.id === r.id)) r.id += "-new";
    delete r.attributes;
    tune(d, r); rs.push(r);
  }
}
export function setRivalDifficulty(d: Draft, tier: Difficulty) {
  d.rivalDifficulty = tier;
  for (const rival of roster(d).rivals) tune(d, rival);
}

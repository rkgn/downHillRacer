import { boardRating, PERFORMANCE_RATING } from "../../src/content/equipment";
import { DEFAULT_RIVALS } from "../../src/content/roster";
import { BENCHMARK_RIVALS } from "../../src/config/gameplay";
import { node, number, select, row, more, toggle, card, type Editor } from "./inspector";
import { copy, type Draft } from "./draft";
import { PRODUCTION_CAMPAIGN } from "../../src/content/levels";
import { starterObjects } from "./generate";
import { boards, boardName, characters, difficulties, limits, riderName } from "./options";
import { rivalTier, roster, setRivalDifficulty, setRivals, type Rival } from "./rivals";

export function rivalForm({ panel, d, edit, draw }: Editor) {
  const riders: Rival[] = d.level.course.raceGrid?.rivals ?? copy(DEFAULT_RIVALS);
  const line = row(card(panel)), manual = d.manualBoards ?? !d.roadOptions;
  number(line, "Number of Rivals", riders.length, n => edit(() => {
    setRivals(d, n);
    if (d.starterObjects) starterObjects(d);
  }), 0, limits.rivals);
  select(line, "Rival Difficulty", rivalTier(d), difficulties, v => {
    if (!riders.length || confirm("Apply driving presets to every rival? Manual skateboard choices will stay in place.")) edit(() => {
      d.manualBoards = manual; setRivalDifficulty(d, v);
    }); else draw();
  });
  select(line, "Rival Skateboards", manual ? "Manual Selection" : "Recommended for this Level", ["Recommended for this Level", "Manual Selection"], v => {
    if (v === "Manual Selection") edit(() => d.manualBoards = true);
    else if (confirm("Use recommended equipment for all rivals?")) edit(() => {
      d.manualBoards = false; setRivalDifficulty(d, rivalTier(d));
    }); else draw();
  });
  node(panel, "p", "Choose zero for a solo race. The player rides their equipped skateboard with purchased upgrades. Rival starting positions are automatic.");
  const group = more(panel, "Individual riders (" + riders.length + ")");
  riders.forEach((r, i) => {
    const current = (): Rival => roster(d).rivals[i];
    const b = card(group); node(b, "b", "Rival " + (i + 1)); const f = row(b);
    select(f, "Character", r.character, ["auto", ...characters] as const, v => edit(() => {
      const character = v === "auto" ? DEFAULT_RIVALS[i % DEFAULT_RIVALS.length].character : v;
      current().character = character; current().name = riderName(character);
    }), v => v === "auto" ? "Choose automatically" : riderName(v));
    select(f, "Skateboard", r.board, boards, v => edit(() => {
      d.manualBoards = true; const a = current(); a.board = v; delete a.upgrades; delete a.attributes;
    }), boardName);
    const advanced = more(b), fields = row(advanced);
    const driving = r.driving ?? BENCHMARK_RIVALS[r.personality];
    const set = (k: "risk" | "aimError" | "anticipation", v: number) => edit(() => {
      const a = current(); a.driving = { ...driving, [k]: v };
    });
    number(fields, "Risk Taking (%)", 100 * driving.risk, v => set("risk", v / 100), 0, 100, "any");
    number(fields, "Steering error (m)", driving.aimError, v => set("aimError", v), 0, 2, "any");
    number(fields, "Obstacle anticipation (% of normal)", 100 * driving.anticipation, v => set("anticipation", v / 100), 40, 180, "any");
  });
}

export function rewardForm({ panel, d, edit }: Editor, peers: Draft[]) {
  const l = d.level, ch = d.chapter, rule = l.unlock, ref = rule?.levelStars?.[0];
  const previous = [...new Set([...PRODUCTION_CAMPAIGN.levels, ...peers.filter(p => p.key !== d.key).map(p => p.level)]
    .map(v => v.id).filter(n => n < l.id))].sort((a, b) => b - a);
  const section = card(panel); node(section, "h3", "Level Access");
  const fields = row(section);
  const access = ["Available", "Requires Previous Level Completion", "Requires Stars", "Requires Board Performance", "Campaign default"] as const;
  const mode = ref?.stars === 1 ? access[1] : !rule ? access[4] : Object.keys(rule).length ? access[2] : l.equipment?.mode === "hard" ? access[3] : access[0];
  select(fields, "Entry rule", mode, access, v => edit(() => {
    if (v === access[1] && !previous.length) throw Error("Save an earlier level first.");
    if (v === access[1]) l.unlock = { levelStars: [{ levelId: previous[0], stars: 1 }] };
    else if (v === access[2]) l.unlock = previous.length ? { levelStars: [{ levelId: previous[0], stars: 2 }] } : { totalStars: 2 };
    else if (v === access[4]) delete l.unlock;
    else l.unlock = {};
    if (v === access[3]) l.equipment = { mode: "hard", minimumPR: Math.round(boardRating({ board: boards[0] })) };
    else if (v === access[0]) delete l.equipment;
  }));
  if (!rule) node(section, "p", "Campaign default requires two stars on the preceding level number when present. Otherwise entry is open.");
  if (ref) {
    select(fields, "Earlier level", String(ref.levelId), [...new Set([...previous, ref.levelId])].map(String), v => edit(() => ref.levelId = +v), v => "Level " + v);
    number(fields, "Minimum stars", ref.stars, v => edit(() => ref.stars = v), 1, 3);
  }
  if (rule?.totalStars !== undefined) number(fields, "Total stars", rule.totalStars, v => edit(() => rule.totalStars = v), 1, 10000);
  if (rule?.chapterStars) number(fields, "Group stars", rule.chapterStars.stars, v => edit(() => rule.chapterStars!.stars = v), 1, 10000);
  const board = row(section);
  select(board, "Board Performance", l.equipment?.mode ?? "none", ["none", "soft", "hard"] as const, v => edit(() => {
    if (v === "none") delete l.equipment;
    else l.equipment = v === "soft" ? { mode: v, recommendedPR: 450 } : { mode: v, minimumPR: 430 };
  }), v => v === "none" ? "Any owned board" : v === "soft" ? "Recommended" : "Required");
  const q = l.equipment;
  if (q) {
    const key = q.mode === "soft" ? "recommendedPR" : "minimumPR";
    number(board, q.mode === "soft" ? "Recommended performance" : "Required performance", q[key] ?? 0, v => edit(() => q[key] = v), 0, Math.floor(PERFORMANCE_RATING.maximum));
    select(board, "Use performance of", "custom", ["custom", ...boards] as const, v => {
      if (v !== "custom") edit(() => q[key] = Math.round(boardRating({ board: v })));
    }, v => v === "custom" ? "Custom score" : boardName(v));
    node(section, "p", "Any equipped board can meet the score. The board list fills in a stock performance score.");
  }
  const group = more(section, "Advanced Options · Campaign group");
  node(group, "p", ch.name + " · Group requirements apply before individual level rules. A rewarded video can unlock the group only.");
  toggle(group, "Require total stars to enter group", ch.unlock?.totalStars !== undefined, v => edit(() => {
    if (v) (ch.unlock ??= {}).totalStars = 3; else if (ch.unlock) delete ch.unlock.totalStars;
  }));
  if (ch.unlock?.totalStars !== undefined) number(group, "Total stars for group", ch.unlock.totalStars, v => edit(() => ch.unlock!.totalStars = v), 1, 10000);
  if (ch.unlock?.chapterStars) number(group, "Stars from previous group", ch.unlock.chapterStars.stars, v => edit(() => ch.unlock!.chapterStars!.stars = v), 1, 10000);
  if (ch.unlock) toggle(group, "Optional rewarded ad unlock", !!ch.rewardedUnlock, v => edit(() => ch.rewardedUnlock = v));
  const rewards = card(panel); node(rewards, "h3", "Race Rewards");
  node(rewards, "p", "Each collected coin adds one wallet coin on victory or defeat. These bonuses are separate. A completed optional video doubles eligible earnings once.");
  const amounts = row(rewards);
  ["First", "Second", "Third"].forEach((name, i) => number(amounts, name + " Place Bonus (coins)", l.rewards.podium[i], v => edit(() => l.rewards.podium[i] = v)));
  number(amounts, "First Completion Bonus (coins)", l.rewards.firstCompletion, v => edit(() => l.rewards.firstCompletion = v));
  number(amounts, "Replay Bonus (coins)", l.rewards.repeat, v => edit(() => l.rewards.repeat = v));
  node(panel, "p", "1st earns 3 stars · 2nd earns 2 · 3rd earns 1 · 4th or below is a defeat with 0 stars. Finish time is recorded separately.");
}

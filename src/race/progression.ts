import type { CampaignDefinition, LevelDefinition, UnlockRequirements } from "../content/levels";
import type { SaveData } from "../persistence/save";

type ProgressInput = Pick<SaveData, "levels" | "bonusStars"> & {
  campaign: Pick<SaveData["campaign"], "unlockedLevels" | "unlockedChapters" | "rewardedChapters">;
};
export function campaignProgress(campaign: CampaignDefinition, save: ProgressInput) {
  const levels = [...campaign.levels].sort((a, b) => a.order - b.order);
  const levelById = new Map(levels.map(level => [level.id, level]));
  const chapterById = new Map(campaign.chapters.map(chapter => [chapter.id, chapter]));
  const chapterTotals = new Map<string, { stars: number; maximum: number }>();
  let total = save.bonusStars;
  for (const progress of Object.values(save.levels)) total += progress.stars;
  for (const level of levels) {
    const rating = chapterTotals.get(level.chapterId) ?? { stars: 0, maximum: 0 };
    rating.stars += save.levels[level.id]?.stars ?? 0;
    rating.maximum += 3;
    chapterTotals.set(level.chapterId, rating);
  }

  function unmet(rule?: UnlockRequirements): string[] {
    const messages: string[] = [];
    if (rule?.totalStars !== undefined && total < rule.totalStars) {
      messages.push(`Earn ${rule.totalStars} total stars (${total}/${rule.totalStars}).`);
    }
    if (rule?.chapterStars) {
      const { chapterId, stars } = rule.chapterStars;
      const earned = chapterTotals.get(chapterId)?.stars ?? 0;
      if (earned < stars) {
        const orders = levels.filter(level => level.chapterId === chapterId).map(level => level.order);
        const first = orders[0];
        const last = orders.at(-1);
        const races = orders.length === 1 ? `Level ${first}`
          : orders.length && orders.every((order, index) => order === first + index) ? `Levels ${first}–${last}` : "the required races";
        messages.push(`Earn ${stars} stars on ${races} (${earned}/${stars}).`);
      }
    }
    for (const { levelId, stars } of rule?.levelStars ?? []) {
      if ((save.levels[levelId]?.stars ?? 0) < stars) {
        messages.push(`Earn ${stars} stars on Level ${levelById.get(levelId)?.order ?? levelId}.`);
      }
    }
    return messages;
  }

  const chapters = new Map<string, { unlocked: boolean; messages: string[]; adEligible: boolean }>();
  const visiting = new Set<string>();
  function resolveChapter(id: string): boolean {
    const existing = chapters.get(id);
    if (existing) return existing.unlocked;
    const chapter = chapterById.get(id);
    if (!chapter || visiting.has(id)) return false;
    visiting.add(id);
    const prerequisiteMet = !chapter.requiresChapter || resolveChapter(chapter.requiresChapter);
    const messages = unmet(chapter.unlock);
    if (!prerequisiteMet) {
      const previous = levels.find(level => level.chapterId === chapter.requiresChapter);
      messages.unshift(previous ? `Unlock Level ${previous.order} first.` : "Unlock the earlier races first.");
    }
    const unlocked = prerequisiteMet && (
      messages.length === 0 || save.campaign.unlockedChapters[id] === true || save.campaign.rewardedChapters[id] === true
    );
    chapters.set(id, { unlocked, messages: unlocked ? [] : messages, adEligible: prerequisiteMet && !unlocked && !!chapter.rewardedUnlock });
    visiting.delete(id);
    return unlocked;
  }
  for (const chapter of campaign.chapters) resolveChapter(chapter.id);

  const access = new Map(levels.map(level => {
    const chapter = chapters.get(level.chapterId);
    const requirements = unmet(level.unlock);
    const unlocked = !!chapter?.unlocked && (save.campaign.unlockedLevels[level.id] === true
      || save.levels[level.id]?.status === "completed" || (save.levels[level.id]?.stars ?? 0) > 0 || requirements.length === 0);
    const messages = unlocked ? [] : [...(chapter?.messages ?? []), ...requirements];
    return [level.id, { unlocked, messages }] as const;
  }));
  const current = levels.find(level => access.get(level.id)?.unlocked && !save.levels[level.id]?.stars)
    ?? [...levels].reverse().find(level => access.get(level.id)?.unlocked) ?? levels[0];
  return { levels, levelById, chapters, chapterTotals, access, current, total };
}

export function syncCampaignProgress(save: SaveData, campaign: CampaignDefinition): SaveData {
  const progress = campaignProgress(campaign, save);
  const unlockedLevels = { ...save.campaign.unlockedLevels };
  const unlockedChapters = { ...save.campaign.unlockedChapters };
  const levels = { ...save.levels };
  for (const [id, access] of progress.chapters) if (access.unlocked) unlockedChapters[id] = true;
  for (const { id } of progress.levels) {
    const entry = levels[id] ?? { stars: 0, bestTime: null, status: "locked" };
    const unlocked = progress.access.get(id)?.unlocked;
    if (unlocked) unlockedLevels[id] = true;
    levels[id] = { ...entry, status: entry.stars > 0 || entry.status === "completed" ? "completed" : unlocked ? "current" : "locked" };
  }
  return { ...save, levels, campaign: { ...save.campaign, unlockedLevels, unlockedChapters } };
}

export function nextCampaignLevel(campaign: CampaignDefinition, level: LevelDefinition): LevelDefinition | undefined {
  return campaign.levels.reduce<LevelDefinition | undefined>((next, candidate) =>
    candidate.order > level.order && (!next || candidate.order < next.order) ? candidate : next, undefined);
}

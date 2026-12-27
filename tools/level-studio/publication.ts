import { ALPINE_PREVIEW, campaignGate, loadCampaign, published, type Registry, type UnlockRequirements, type CampaignDefinition } from "../../src/content/levels";
import { BOARD_ATTRIBUTE_KEYS, boardRating, isBoardAttribute, SKATEBOARDS, SKATEBOARD_IDS, PERFORMANCE_RATING } from "../../src/content/equipment";
import bridge from "../../src/assets/alpine/bridge-rail.glb?url";
import { campaignProgress } from "../../src/race/progression";
import { copy, wrap, type Draft } from "./draft";
import { check, schema } from "./schema";
import { spans } from "./roads";
import { metres, styles } from "./options";
import { friendly, totals, validate } from "./validate";

export function editPublished(number: number, registry = published) {
  const campaign = loadCampaign(registry);
  const level = campaign.levels.find(l => l.order === number)!;
  const entry = registry.entries.find(e => e.level.id === level.id);
  const draft = wrap(level);
  if (!entry?.level.unlock) delete draft.level.unlock;
  draft.chapter = copy(campaign.chapters.find(c => c.id === level.chapterId)!);
  draft.update = { number, revision: entry?.revision ?? 1 };
  draft.difficulty = entry?.difficulty ?? "Custom";
  return draft;
}

function dependencies(campaign: CampaignDefinition) {
  const { chapters, levels } = campaign;
  const errors: string[] = [];
  const groups = new Set(chapters.map(c => c.id));
  const numbers = new Map(levels.map(l => [l.id, l.order]));
  function checkRule(rule: UnlockRequirements | undefined, label: string, order = Infinity) {
    if (rule?.chapterStars && !groups.has(rule.chapterStars.chapterId))
      errors.push(label + " needs a missing campaign group.");
    for (const ref of rule?.levelStars ?? []) if ((numbers.get(ref.levelId) ?? Infinity) >= order)
      errors.push(label + " needs Level " + ref.levelId + " earlier in the production campaign.");
  }
  for (const c of chapters) {
    if (c.requiresChapter && !groups.has(c.requiresChapter)) errors.push(c.name + " needs a missing prerequisite group.");
    checkRule(c.unlock, c.name);
  }
  for (const l of levels) checkRule(l.unlock, "Level " + l.order, l.order);
  // Prove that a fresh save can open every star gate without ads or debug progress.
  const earned: Record<string, { stars: number; bestTime: null; status: "completed" }> = {};
  for (;;) {
    const { access } = campaignProgress(campaign, { levels: earned, bonusStars: 0,
      campaign: { unlockedChapters: {}, unlockedLevels: {}, rewardedChapters: {} } });
    const open = levels.filter(l => !earned[l.id] && access.get(l.id)?.unlocked);
    if (!open.length) break;
    for (const l of open) earned[l.id] = { stars: 3, bestTime: null, status: "completed" };
  }
  for (const l of levels) if (!earned[l.id]) errors.push("Level " + l.order + " cannot unlock. Check circular requirements and available stars.");
  return errors;
}

const bestBoard = Math.max(...SKATEBOARD_IDS.map(board => boardRating({ board,
  upgrades: Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(k => [k, SKATEBOARDS[board].upgrades[k].maxTier])) })));

function summary(d: Draft, course: NonNullable<ReturnType<typeof validate>["course"]>, campaign: CampaignDefinition, present: ReadonlySet<number>) {
  const { rewards: r, equipment: q } = d.level, t = totals(course);
  const group = (id: string) => campaign.chapters.find(c => c.id === id)?.name ?? "missing group";
  function gate(rule?: UnlockRequirements) {
    return [rule?.totalStars && rule.totalStars + " total stars",
      rule?.chapterStars && rule.chapterStars.stars + " stars in " + group(rule.chapterStars.chapterId),
      ...rule?.levelStars?.map(v => v.stars + " stars on Level " + v.levelId) ?? []].filter(Boolean).join(", ") || "open";
  }
  const roads = spans(d).map((s, i) => "Road " + (i + 1) + " · " + styles[s.environment].name + " " + metres(s.length));
  const jumps = d.level.course.stages?.connections.flatMap((link, i) => link.kind === "airborne"
    ? ["Road " + (i + 1) + " → " + (i + 2) + " · " + metres(link.forward) + " gap, " + metres(link.drop) + " drop, " + metres(link.landing.length) + " landing"] : []) ?? [];

  return [
    d.difficulty + " · " + metres(d.target) + " paved · " + t.rivals + " rivals",
    roads.join(" / "),
    t.ground + " ground coins · " + t.air + " air coins · " + t.magnets + " magnets · " + t.pads + " pads · " + t.obstacles + " obstacles",
    t.ramps + " ramps (" + (d.level.course.advancedRamps?.length ?? 0) + " advanced) · " + t.jumps + " cinematic jumps", ...jumps,
    d.chapter.name + " · " + gate(d.chapter.unlock) + (d.chapter.requiresChapter ? " after " + group(d.chapter.requiresChapter) : "") + (d.chapter.rewardedUnlock ? " · optional video" : ""),
    "Level entry · " + gate(d.level.unlock ?? campaignGate(d.level.order, present)) + " · " + (q ? [q.minimumPR !== undefined && "minimum " + q.minimumPR, q.recommendedPR !== undefined && "recommended " + q.recommendedPR].filter(Boolean).join(", ") + " board performance" : "any owned board"),
    "One coin per pickup · podium " + r.podium.join(" / ") + " · first completion " + r.firstCompletion + " · replay " + r.repeat,
    "2× Coins · all race earnings on victory or defeat"
  ];
}

export function review(drafts: Draft[], registry: Registry = published) {
  const current = loadCampaign(registry);
  const next = copy(registry);
  const present = new Set([...current.levels.map(l => l.id), ...drafts.map(d => d?.level?.id)]);
  const errors: string[] = [], warnings: string[] = [];
  const changes: { title: string; details: string[] }[] = [];
  const seen = new Set<number>(), keys = new Set<string>();
  if (!drafts.length) errors.push("Select at least one draft.");
  for (const d of drafts) {
    try { check(schema, d); }
    catch (e) { errors.push(friendly(e)); continue; }
    const { level: l, chapter, update } = d;
    const label = "Level " + l.order;
    const block = (message: string) => errors.push(label + " · " + message);
    if (keys.has(d.key) || seen.has(l.order) || l.id !== l.order) block("Duplicate or inconsistent level number. Duplicate the draft with a fresh number.");
    keys.add(d.key); seen.add(l.order);
    const old = current.levels.find(p => p.order === l.order);
    const previous = registry.entries.find(e => e.level.id === l.id);
    const revision = previous?.revision ?? (old ? 1 : 0);
    if (update) {
      if (!old || update.number !== l.order || update.revision !== revision)
        block("This replacement is out of date. Reopen the published level.");
      if (old && old.chapterId !== l.chapterId) block("Keep the existing campaign group to preserve unlocks.");
    } else if (old) block("Already published. Choose Edit published to prepare a replacement.");
    if (chapter.id in Object.prototype) block("Choose a different campaign group.");
    const known = current.chapters.find(c => c.id === chapter.id) ?? next.chapters.find(c => c.id === chapter.id);
    if (known && JSON.stringify(known) !== JSON.stringify(chapter)) block("Shared group rules differ. Keep the existing group and use level entry rules.");
    if (!known) next.chapters.push(chapter);
    const { rewards, equipment } = l, ad = rewards.rewardedAd;
    if (l.preview !== undefined && l.preview !== ALPINE_PREVIEW) block("Use the existing map preview.");
    for (const rider of l.course.raceGrid?.rivals ?? []) {
      if (Object.keys(rider.attributes ?? {}).some(key => !isBoardAttribute(key)))
        block("Choose supported rival board attributes.");
    }
    if (rewards.perPickup !== 1 || ad && (ad.multiplier !== 2 || new Set(ad.components).size !== ad.components.length))
      block("Use one coin per pickup and double each eligible component once.");
    if ((equipment?.minimumPR ?? 0) > bestBoard || (equipment?.recommendedPR ?? 0) > PERFORMANCE_RATING.maximum)
      block("Choose a performance score available in the garage.");
    const result = validate(d, drafts, current);
    result.errors.forEach(block);
    result.warnings.forEach(w => warnings.push(label + " · " + w));
    if (!result.course || result.errors.length) continue;
    if (l.course.groundCoinTrails?.some(t => t.end < t.start)) block("A coin trail ends before it starts.");
    const { course, ...level } = l;
    const { rewardedAd: legacyOffer, ...bonuses } = rewards;
    level.rewards = bonuses;
    const entry = { revision: revision + 1, difficulty: d.difficulty, level,
      course: JSON.stringify(course, (key, value) => key === "url" && value === bridge ? "bridge-rail" : value) };
    if (previous) next.entries[next.entries.findIndex(e => e.level.id === l.id)] = entry;
    else next.entries.push(entry);
    changes.push({ title: (old ? "Replace " + label + " (" + old.name + ", v" + revision + ")" : "Add " + label)
      + " → " + l.name + " v" + entry.revision, details: summary(d, result.course, { ...current, chapters: [...current.chapters, ...next.chapters] }, present) });
  }
  if (!errors.length) {
    const campaign = loadCampaign(next);
    errors.push(...dependencies(campaign));
    for (const level of current.levels) {
      if (!seen.has(level.id) && !level.unlock && campaign.levels.find(l => l.id === level.id)?.unlock) {
        warnings.push("Level " + level.order + " will require two stars on Level " + (level.order - 1) + " for new players. Existing unlocks stay saved.");
      }
    }
  }
  return { errors, warnings, changes, next };
}

export type Publication = { version: 1; drafts: Draft[]; playtestApproved: true };
export function plan(pkg: Publication, registry: Registry) {
  if (pkg?.version !== 1 || !Array.isArray(pkg.drafts)) throw Error("Choose a version 1 publication package.");
  if (pkg.playtestApproved !== true) throw Error("Manual playtest approval is required.");
  return review(pkg.drafts, registry);
}

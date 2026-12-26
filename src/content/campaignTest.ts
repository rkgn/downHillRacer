import { ALPINE_PREVIEW, PLAYABLE_LEVEL, type CampaignDefinition, type LevelDefinition, type RaceRewards } from "./levels";
import { DEFAULT_RIVALS } from "./roster";
import { ZONE_DEBUG_COURSE, zoneDebugCourse } from "./roadDebug";

const rewards: RaceRewards = {
  ...PLAYABLE_LEVEL.rewards,
  firstCompletion: 50,
  repeat: 20,
  rewardedAd: { components: ["collected", "podium", "firstCompletion", "repeat"], multiplier: 2 },
};

const alpine = { ...PLAYABLE_LEVEL.course, raceGrid: {
  commonLaunch: true,
  rivals: ZONE_DEBUG_COURSE.raceGrid.rivals,
} };
const zones = ZONE_DEBUG_COURSE;
const staged = zoneDebugCourse(undefined, true);
const frontierExtras = zoneDebugCourse(4).raceGrid?.rivals.slice(DEFAULT_RIVALS.length) ?? [];
const upgradedRivals = DEFAULT_RIVALS.map((entry, index) => {
  const { driving } = zones.raceGrid.rivals[index];
  return {
    ...entry, attributes: undefined, upgrades: { acceleration: index + 1, handling: index + 1 },
    driving: { ...driving, reactionSeconds: driving.reactionSeconds * 0.9, aimError: driving.aimError * 0.8 },
  };
});

function level(id: number, name: string, chapterId: string, details: Pick<LevelDefinition, "course" | "setting">
  & Partial<Pick<LevelDefinition, "equipment" | "preview">>, previous?: number): LevelDefinition {
  return {
    id, order: id, name, chapterId, environment: "alpine", rewards, ...details,
    unlock: previous === undefined ? undefined : { levelStars: [{ levelId: previous, stars: 2 }] },
  };
}

export const DEVELOPMENT_CAMPAIGN: CampaignDefinition = {
  chapters: [
    { id: "summit", name: "Summit Circuit" },
    { id: "frontier", name: "Frontier Tour", requiresChapter: "summit", rewardedUnlock: true,
      unlock: { chapterStars: { chapterId: "summit", stars: 7 } } },
  ],
  levels: [
    level(1, "Pine Run", "summit", { course: alpine, setting: "Alpine mountains", preview: ALPINE_PREVIEW }),
    level(2, "Canyon Circuit", "summit", { course: zones, setting: "Mountain to canyon", preview: ALPINE_PREVIEW,
      equipment: { mode: "soft", recommendedPR: 450 } }, 1),
    level(3, "Snowline Leap", "summit", { course: staged, setting: "Alpine and snow", preview: ALPINE_PREVIEW }, 2),
    level(4, "Frontier Rush", "frontier", { course: { ...zones, raceGrid: { rivals: upgradedRivals } },
      setting: "Mountain to canyon", preview: ALPINE_PREVIEW, equipment: { mode: "hard", minimumPR: 430, recommendedPR: 460 } }),
    level(5, "Summit Showdown", "frontier", { course: { ...PLAYABLE_LEVEL.course, raceGrid: { rivals: upgradedRivals } },
      setting: "Alpine mountains", preview: ALPINE_PREVIEW }, 4),
    level(6, "Skyline Relay", "frontier", { course: { ...staged, raceGrid: {
      rivals: [...upgradedRivals, ...frontierExtras],
    } },
      setting: "Alpine and snow", preview: ALPINE_PREVIEW }, 5),
  ],
  boardRequirements: {
    speed: { campaignLevel: 3, stars: 4, performanceRating: 455,
      previousBoards: [{ board: "longboard", upgrades: { maxNormalSpeed: 2, handling: 2 } }] },
    handling: { campaignLevel: 4, stars: 7, previousBoards: [{ board: "longboard", upgrades: { stability: 2, landingControl: 2 } }] },
  },
};

import { PHYSICS } from "../config/gameplay";
import { clamp } from "../shared/math";

type CharacterDefinition = Readonly<{ model: string; boardTint: number | null }>;

export const CHARACTERS = {
  hero: { model: "./models/hero.glb", boardTint: null },
  girl: { model: "./models/rival_girl.glb", boardTint: 0xb56bff },
  frost: { model: "./models/rival_frost.glb", boardTint: 0x7ec8ff },
  zip: { model: "./models/rival_zip.glb", boardTint: 0xffd24a },
} as const satisfies Record<string, CharacterDefinition>;

export const BOARD_ATTRIBUTES = {
  maxNormalSpeed: "Speed",
  acceleration: "Acceleration",
  handling: "Handling",
  stability: "Stability",
  recovery: "Recovery",
  landingControl: "Landing",
} as const;

export type BoardAttribute = keyof typeof BOARD_ATTRIBUTES;
export type SkateboardAttributes = Readonly<Record<BoardAttribute, number>>;
export type UpgradeTiers = Readonly<Partial<Record<BoardAttribute, number>>>;
export const BOARD_ATTRIBUTE_KEYS = Object.keys(BOARD_ATTRIBUTES) as BoardAttribute[];

type UpgradePrice = readonly number[] | Readonly<{ initial: number; growth: number }>;
type UpgradeTrack = Readonly<{ maxTier: number; increase: number | readonly number[]; price: UpgradePrice }>;
type BoardPrerequisite = Readonly<{ board: string; upgrades?: UpgradeTiers; fullyUpgraded?: boolean }>;
export type BoardRequirements = Readonly<{
  campaignLevel?: number;
  stars?: number;
  performanceRating?: number;
  previousBoards?: readonly BoardPrerequisite[];
}>;
export type SkateboardDefinition = Readonly<{
  name: string;
  description: string;
  model: string;
  preview: Readonly<{ kind: "model" | "image"; url: string }>;
  tier: number;
  price: number;
  requirements?: BoardRequirements;
  base: SkateboardAttributes;
  upgrades: Readonly<Record<BoardAttribute, UpgradeTrack>>;
  upgradePriceMultiplier?: number;
}>;

const longboardModel = "./models/board.glb";
const preview = { kind: "model", url: longboardModel } as const;

export const STARTER_BOARD = "longboard";

// Phase 6A.3 proposes wider upgrades and a stock specialty for each Tier 2 board.
const catalog = {
  longboard: {
    name: "Alpine Longboard", description: "Balanced ride for learning downhill lines and building speed.",
    model: longboardModel, preview, tier: 1, price: 0,
    base: { maxNormalSpeed: 26.9, acceleration: 1, handling: 1, stability: 1, recovery: 1, landingControl: 1 },
    upgrades: {
      maxNormalSpeed: { maxTier: 5, increase: 0.83, price: [95, 140, 200, 290, 415] },
      acceleration: { maxTier: 5, increase: 0.083, price: { initial: 85, growth: 1.43 } },
      handling: { maxTier: 5, increase: 0.08, price: { initial: 85, growth: 1.43 } },
      stability: { maxTier: 5, increase: 0.075, price: { initial: 65, growth: 1.43 } },
      recovery: { maxTier: 5, increase: 0.14, price: { initial: 60, growth: 1.43 } },
      landingControl: { maxTier: 5, increase: 0.14, price: { initial: 65, growth: 1.43 } },
    },
  },
  speed: {
    name: "Summit Speed", description: "Strong launch and high top speed reward a clean line through the bends.",
    model: longboardModel, preview, tier: 2, price: 3200, upgradePriceMultiplier: 1.35,
    requirements: {
      campaignLevel: 9, stars: 28, performanceRating: 455,
      previousBoards: [{ board: "longboard", upgrades: { maxNormalSpeed: 2, handling: 2 } }],
    },
    base: { maxNormalSpeed: 31.8, acceleration: 1.52, handling: 0.9, stability: 0.9, recovery: 0.95, landingControl: 0.9 },
    upgrades: {
      maxNormalSpeed: { maxTier: 5, increase: 0.50, price: { initial: 110, growth: 1.43 } },
      acceleration: { maxTier: 5, increase: 0.062, price: { initial: 95, growth: 1.43 } },
      handling: { maxTier: 5, increase: 0.085, price: { initial: 95, growth: 1.43 } },
      stability: { maxTier: 5, increase: 0.075, price: { initial: 70, growth: 1.43 } },
      recovery: { maxTier: 5, increase: 0.135, price: { initial: 65, growth: 1.43 } },
      landingControl: { maxTier: 5, increase: 0.13, price: { initial: 70, growth: 1.43 } },
    },
  },
  handling: {
    name: "Ridge Carver", description: "Extra grip and landing control for technical downhill sections.",
    model: longboardModel, preview, tier: 2, price: 2800, upgradePriceMultiplier: 1.25,
    requirements: {
      campaignLevel: 9, stars: 28,
      previousBoards: [{ board: "longboard", upgrades: { stability: 2, landingControl: 2 } }],
    },
    base: { maxNormalSpeed: 26.9, acceleration: 1, handling: 1.54, stability: 1.45, recovery: 1.2, landingControl: 1.25 },
    upgrades: {
      maxNormalSpeed: { maxTier: 5, increase: 0.85, price: { initial: 100, growth: 1.43 } },
      acceleration: { maxTier: 5, increase: 0.075, price: { initial: 85, growth: 1.43 } },
      handling: { maxTier: 5, increase: 0.075, price: { initial: 95, growth: 1.43 } },
      stability: { maxTier: 5, increase: 0.085, price: { initial: 80, growth: 1.43 } },
      recovery: { maxTier: 5, increase: 0.13, price: { initial: 65, growth: 1.43 } },
      landingControl: { maxTier: 5, increase: 0.125, price: { initial: 80, growth: 1.43 } },
    },
  },
} as const satisfies Record<string, SkateboardDefinition>;

export type SkateboardId = keyof typeof catalog;
export const SKATEBOARDS: Readonly<Record<SkateboardId, SkateboardDefinition>> = catalog;
export const SKATEBOARD_IDS = Object.keys(SKATEBOARDS) as SkateboardId[];
export type BoardSetup = Readonly<{ board: SkateboardId; upgrades?: UpgradeTiers; attributes?: Partial<SkateboardAttributes> }>;
export type EquipmentQualification = Readonly<{
  recommendedPR?: number;
} & ({ mode: "soft"; minimumPR?: number } | { mode: "hard"; minimumPR: number })>;

const multiplierRange = { low: PHYSICS.boardMultiplier.min, high: PHYSICS.boardMultiplier.max };
const BOARD_RANGES = {
  maxNormalSpeed: { low: PHYSICS.speed.minimumBoardSpeed, high: PHYSICS.speed.maximumBoardSpeed },
  acceleration: multiplierRange,
  handling: multiplierRange,
  stability: multiplierRange,
  recovery: multiplierRange,
  landingControl: multiplierRange,
} satisfies Record<BoardAttribute, { low: number; high: number }>;

const ratingWeights = { maxNormalSpeed: 30, acceleration: 20, handling: 20, stability: 10, recovery: 10, landingControl: 10 };
const totalWeight = Object.values(ratingWeights).reduce((sum, weight) => sum + weight, 0);
const ratingScale = 1000;

function attributeRating(attribute: BoardAttribute, value: number): number {
  const { low, high } = BOARD_RANGES[attribute];
  // Keep the old calibration for qualification while allowing headroom above its reference.
  const reference = attribute === "maxNormalSpeed" ? high : PHYSICS.boardMultiplier.ratingReference;
  return (clamp(value, low, high) - low) / (reference - low) * ratingWeights[attribute] / totalWeight * ratingScale;
}

export const PERFORMANCE_RATING = {
  maximum: Math.round(BOARD_ATTRIBUTE_KEYS.reduce((sum, attribute) => sum + attributeRating(attribute, BOARD_RANGES[attribute].high), 0) * 10) / 10,
  weights: ratingWeights,
  ranges: BOARD_RANGES,
};

export function isSkateboardId(id: unknown): id is SkateboardId {
  return typeof id === "string" && Object.hasOwn(SKATEBOARDS, id);
}

export function isBoardAttribute(attribute: unknown): attribute is BoardAttribute {
  return typeof attribute === "string" && Object.hasOwn(BOARD_ATTRIBUTES, attribute);
}

function attributesFrom(valueFor: (attribute: BoardAttribute) => number): SkateboardAttributes {
  return Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(attribute => [attribute, valueFor(attribute)])) as SkateboardAttributes;
}

export function resolveBoardPerformance({ board, upgrades, attributes }: BoardSetup): SkateboardAttributes {
  const base = upgrades ? upgradedBoard(board, upgrades).attributes : SKATEBOARDS[board].base;
  return attributesFrom(attribute => {
    const { low, high } = BOARD_RANGES[attribute];
    const value = attributes?.[attribute];
    return clamp(typeof value === "number" && Number.isFinite(value) ? value : base[attribute], low, high);
  });
}

function upgradeIncrease(track: UpgradeTrack, tier: number): number {
  return typeof track.increase === "number" ? track.increase : track.increase[tier - 1];
}

export function upgradedBoard(board: SkateboardId, tiers?: UpgradeTiers): BoardSetup & { attributes: SkateboardAttributes } {
  const definition = SKATEBOARDS[board];
  return { board, attributes: attributesFrom(attribute => {
    const track = definition.upgrades[attribute];
    const count = validUpgradeTier(board, attribute, tiers?.[attribute]);
    let value = definition.base[attribute];
    for (let tier = 1; tier <= count; tier++) value += upgradeIncrease(track, tier);
    return Number(value.toFixed(8));
  }) };
}

export function validUpgradeTier(board: SkateboardId, attribute: BoardAttribute, value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    && value <= SKATEBOARDS[board].upgrades[attribute].maxTier ? value : 0;
}

export function upgradePrice(board: SkateboardId, attribute: BoardAttribute, nextTier: number): number | undefined {
  const definition = SKATEBOARDS[board];
  if (validUpgradeTier(board, attribute, nextTier) === 0) return;
  const { price } = definition.upgrades[attribute];
  // Explicit prices are final. Formula prices may use a board-wide multiplier.
  return "initial" in price ? Math.round(price.initial * price.growth ** (nextTier - 1) * (definition.upgradePriceMultiplier ?? 1))
    : price[nextTier - 1];
}

export function boardRating(setup: BoardSetup): number {
  const actual = resolveBoardPerformance(setup);
  const score = BOARD_ATTRIBUTE_KEYS.reduce((sum, attribute) => sum + attributeRating(attribute, actual[attribute]), 0);
  return Math.round(score * 10) / 10;
}

function validateCatalog(): void {
  const nonnegativeInteger = (value: number) => Number.isSafeInteger(value) && value >= 0;
  const validRating = (value: number) => Number.isFinite(value) && value >= 0 && value <= PERFORMANCE_RATING.maximum;
  const starter = SKATEBOARDS[STARTER_BOARD];
  if (starter.price !== 0 || starter.requirements) throw new Error("Starter skateboard must be free and available");
  for (const attribute of BOARD_ATTRIBUTE_KEYS) {
    const { low, high } = PERFORMANCE_RATING.ranges[attribute];
    if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low || !(PERFORMANCE_RATING.weights[attribute] > 0)
      || !Number.isFinite(PERFORMANCE_RATING.weights[attribute])) throw new Error(`Invalid rating range or weight: ${attribute}`);
  }
  if (!Number.isFinite(PERFORMANCE_RATING.maximum) || PERFORMANCE_RATING.maximum <= 0) throw new Error("Invalid rating maximum");

  const validated = new Set<SkateboardId>();
  function validateBoard(id: SkateboardId, path: readonly SkateboardId[]): void {
    if (validated.has(id)) return;
    const board = SKATEBOARDS[id];
    const invalid = (field: string) => { throw new Error(`Invalid skateboard configuration: ${id} (${field})`); };
    if (path.includes(id)) invalid("cyclic prerequisites");
    if (!id.trim() || !board.name.trim() || !board.description.trim() || !board.model.trim() || !board.preview.url.trim()
      || !nonnegativeInteger(board.price) || !nonnegativeInteger(board.tier) || board.tier === 0
      || !Number.isFinite(board.upgradePriceMultiplier ?? 1) || (board.upgradePriceMultiplier ?? 1) <= 0) invalid("catalog data");
    for (const attribute of BOARD_ATTRIBUTE_KEYS) {
      const { low, high } = BOARD_RANGES[attribute];
      const track = board.upgrades[attribute];
      let value = board.base[attribute];
      if (!Number.isFinite(value) || value < low || value > high || !nonnegativeInteger(track.maxTier)
        || (typeof track.increase !== "number" && track.increase.length !== track.maxTier)
        || (!("initial" in track.price) && track.price.length !== track.maxTier)
        || ("initial" in track.price && (!nonnegativeInteger(track.price.initial) || !Number.isFinite(track.price.growth) || track.price.growth <= 0))) invalid(attribute);
      for (let tier = 1; tier <= track.maxTier; tier++) {
        const increase = upgradeIncrease(track, tier);
        const price = upgradePrice(id, attribute, tier);
        const next = value + increase;
        const ratingGain = attributeRating(attribute, next) - attributeRating(attribute, value);
        if (price === undefined || !nonnegativeInteger(price) || !Number.isFinite(increase) || increase <= 0
          || next > high + 1e-8 || ratingGain < 0.1) invalid(`${attribute} tier ${tier}`);
        value = next;
      }
    }
    const requirements = board.requirements;
    if (requirements && (!nonnegativeInteger(requirements.campaignLevel ?? 0) || !nonnegativeInteger(requirements.stars ?? 0)
      || !validRating(requirements.performanceRating ?? 0))) invalid("milestones");
    for (const previous of requirements?.previousBoards ?? []) {
      if (!isSkateboardId(previous.board)) throw new Error(`Unknown prerequisite skateboard: ${previous.board}`);
      for (const [attribute, tier] of Object.entries(previous.upgrades ?? {})) {
        if (!isBoardAttribute(attribute) || validUpgradeTier(previous.board, attribute, tier) === 0) invalid("prerequisite tier");
      }
      validateBoard(previous.board, [...path, id]);
    }
    validated.add(id);
  }
  for (const id of SKATEBOARD_IDS) validateBoard(id, []);
}

validateCatalog();

export function qualifyEquipment(rating: number, requirement?: EquipmentQualification) {
  const recommendedPR = requirement?.recommendedPR;
  const minimumPR = requirement?.mode === "hard" ? requirement.minimumPR : undefined;
  return {
    rating, recommendedPR, minimumPR,
    belowRecommended: recommendedPR !== undefined && rating < recommendedPR,
    allowed: minimumPR === undefined || rating >= minimumPR,
  };
}

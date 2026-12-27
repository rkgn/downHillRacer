import {
  BOARD_ATTRIBUTES, BOARD_ATTRIBUTE_KEYS, SKATEBOARDS, SKATEBOARD_IDS, boardRating, isBoardAttribute,
  isSkateboardId, upgradePrice, upgradedBoard, type BoardAttribute, type SkateboardId,
} from "../content/equipment";
import type { CampaignDefinition } from "../content/levels";
import { campaignProgress } from "../race/progression";
import { campaignForSlot, loadSave, totalStars, withSaveLock, writeSave, type SaveData, type SaveSlot } from "./save";

export function equippedBoard(save: SaveData) {
  const { equipped, owned } = save.equipment;
  return upgradedBoard(equipped, owned[equipped]);
}

type PurchaseRequirement = Readonly<{ label: string; met: boolean; performance?: { current: number; target: number } }>;

export function purchaseRequirements(save: SaveData, board: SkateboardId, campaign: CampaignDefinition = campaignForSlot("production")): readonly PurchaseRequirement[] {
  const requirements = campaign.boardRequirements?.[board] ?? SKATEBOARDS[board].requirements;
  if (!requirements) return [];
  const checks: PurchaseRequirement[] = [];
  const { campaignLevel, stars, performanceRating, previousBoards } = requirements;
  const { owned } = save.equipment;
  if (campaignLevel !== undefined) {
    const progress = campaignProgress(campaign, save);
    const reached = progress.levels.reduce((highest, level) =>
      progress.access.get(level.id)?.unlocked ? Math.max(highest, level.order) : highest, 0);
    checks.push({ label: `Reach Level ${campaignLevel}`, met: reached >= campaignLevel });
  }
  if (stars !== undefined) checks.push({ label: `Earn ${stars} total stars`, met: totalStars(save) >= stars });
  if (performanceRating !== undefined) {
    const best = Math.max(0, ...SKATEBOARD_IDS.filter(id => owned[id]).map(id => boardRating(upgradedBoard(id, owned[id]))));
    checks.push({
      label: "Upgrade a board you own to reach the required performance",
      met: best >= performanceRating,
      performance: { current: best, target: performanceRating },
    });
  }
  for (const previous of previousBoards ?? []) {
    if (!isSkateboardId(previous.board)) continue; // Validated when the catalog is loaded.
    const definition = SKATEBOARDS[previous.board];
    const tiers = owned[previous.board];
    checks.push({ label: `Own ${definition.name}`, met: tiers !== undefined });
    if (previous.fullyUpgraded) {
      checks.push({
        label: `Fully upgrade ${definition.name}`,
        met: !!tiers && BOARD_ATTRIBUTE_KEYS.every(attribute => (tiers[attribute] ?? 0) >= definition.upgrades[attribute].maxTier),
      });
    }
    for (const attribute of BOARD_ATTRIBUTE_KEYS) {
      const requiredTier = previous.upgrades?.[attribute];
      if (requiredTier === undefined) continue;
      checks.push({
        label: `Buy ${requiredTier} ${BOARD_ATTRIBUTES[attribute].toLowerCase()} upgrade${requiredTier === 1 ? "" : "s"} for ${definition.name}`,
        met: !!tiers && (tiers[attribute] ?? 0) >= requiredTier,
      });
    }
  }
  return checks;
}

export type EquipmentAction =
  | Readonly<{ kind: "buy" | "equip"; board: SkateboardId }>
  | Readonly<{ kind: "upgrade"; board: SkateboardId; attribute: BoardAttribute; expectedTier: number }>;

type EquipmentResult = Readonly<{ save: SaveData; ok: boolean; message: string }>;

export async function transactEquipment(slot: SaveSlot, action: EquipmentAction): Promise<EquipmentResult> {
  const apply = (): EquipmentResult => {
    const save = loadSave(slot);
    const fail = (message: string) => ({ save, ok: false, message });
    if (!isSkateboardId(action.board)) return fail("Unknown skateboard.");
    const { board } = action;
    const { coins, equipment } = save;
    const tiers = equipment.owned[board];
    const definition = SKATEBOARDS[board];
    let next: SaveData;
    let message: string;
    switch (action.kind) {
      case "buy":
        if (tiers) return fail("You already own this skateboard.");
        if (purchaseRequirements(save, board, campaignForSlot(slot)).some(check => !check.met)) return fail("Meet the board requirements to buy it.");
        if (coins < definition.price) return fail("You need more coins.");
        next = { ...save, coins: coins - definition.price, equipment: { ...equipment, equipped: board, owned: { ...equipment.owned, [board]: {} } } };
        message = `${definition.name} purchased and equipped.`;
        break;
      case "equip":
        if (!tiers) return fail("Buy this skateboard before equipping it.");
        if (equipment.equipped === board) return { save, ok: true, message: `${definition.name} is equipped.` };
        next = { ...save, equipment: { ...equipment, equipped: board } };
        message = `${definition.name} equipped.`;
        break;
      case "upgrade": {
        if (!tiers) return fail("Buy this skateboard before upgrading it.");
        if (!isBoardAttribute(action.attribute)) return fail("Unknown upgrade attribute.");
        const { attribute, expectedTier } = action;
        const currentTier = tiers[attribute] ?? 0;
        const price = upgradePrice(board, attribute, currentTier + 1);
        if (price === undefined) return fail("This attribute is fully upgraded.");
        if (expectedTier !== currentTier) return fail("This upgrade offer has changed. Check the current price.");
        if (coins < price) return fail("You need more coins.");
        const owned = { ...equipment.owned, [board]: { ...tiers, [attribute]: currentTier + 1 } };
        next = { ...save, coins: coins - price, equipment: { ...equipment, owned } };
        message = `${BOARD_ATTRIBUTES[attribute]} upgraded.`;
        break;
      }
      default:
        return fail("Unknown equipment action.");
    }
    try {
      writeSave(next, slot);
      return { save: next, ok: true, message };
    } catch {
      return fail("The equipment save could not be written. Try again.");
    }
  };
  try {
    return await withSaveLock(slot, apply);
  } catch {
    return { save: loadSave(slot), ok: false, message: "The equipment save could not be opened. Try again." };
  }
}

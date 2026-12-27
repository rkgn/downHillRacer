import type { CampaignDefinition } from "../../src/content/levels";
import { readDraft, type Draft } from "./draft";
import { validate } from "./validate";
import { equippedBoard } from "../../src/persistence/equipment";
import { loadSave } from "../../src/persistence/save";
import { roster } from "./rivals";

export function playCampaign(snapshot: string, peers: Draft[]): CampaignDefinition {
  const draft = readDraft(snapshot);
  const { errors } = validate(draft, peers);
  if (errors.length) throw Error(errors.join("\n"));
  const { level, chapter } = draft;
  // Only copy equipment. The game still runs against the isolated debug slot.
  roster(draft).player = equippedBoard(loadSave());
  return { chapters: [{ id: chapter.id, name: chapter.name }], levels: [{ ...level, unlock: undefined, preview: undefined }] };
}

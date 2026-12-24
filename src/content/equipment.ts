type CharacterDefinition = Readonly<{ model: string; boardTint: number | null }>;
type SkateboardDefinition = Readonly<{ model: string }>;

export const CHARACTERS = {
  hero: { model: "./models/hero.glb", boardTint: null },
  girl: { model: "./models/rival_girl.glb", boardTint: 0xb56bff },
  frost: { model: "./models/rival_frost.glb", boardTint: 0x7ec8ff },
  zip: { model: "./models/rival_zip.glb", boardTint: 0xffd24a },
} as const satisfies Record<string, CharacterDefinition>;

export const SKATEBOARDS = {
  longboard: { model: "./models/board.glb" },
} as const satisfies Record<string, SkateboardDefinition>;

type CharacterDefinition = Readonly<{ model: string; boardTint: number | null }>;
export type SkateboardAttributes = Readonly<{
  maxNormalSpeed: number;
  acceleration: number;
  handling: number;
  stability: number;
  recovery: number;
  landingControl: number;
}>;
type SkateboardDefinition = SkateboardAttributes & Readonly<{ model: string }>;

export const CHARACTERS = {
  hero: { model: "./models/hero.glb", boardTint: null },
  girl: { model: "./models/rival_girl.glb", boardTint: 0xb56bff },
  frost: { model: "./models/rival_frost.glb", boardTint: 0x7ec8ff },
  zip: { model: "./models/rival_zip.glb", boardTint: 0xffd24a },
} as const satisfies Record<string, CharacterDefinition>;

const longboardModel = "./models/board.glb";

export const SKATEBOARDS = {
  longboard: {
    model: longboardModel, maxNormalSpeed: 26.9, acceleration: 1,
    handling: 1, stability: 1, recovery: 1, landingControl: 1,
  },
  speed: {
    model: longboardModel, maxNormalSpeed: 29.5, acceleration: 1.35,
    handling: 0.9, stability: 0.9, recovery: 0.95, landingControl: 0.9,
  },
  handling: {
    model: longboardModel, maxNormalSpeed: 26.9, acceleration: 1,
    handling: 1.35, stability: 1.2, recovery: 1.2, landingControl: 1.25,
  },
} as const satisfies Record<string, SkateboardDefinition>;

export type SkateboardId = keyof typeof SKATEBOARDS;
export type BoardSetup = Readonly<{ board: SkateboardId; attributes?: Partial<SkateboardAttributes> }>;

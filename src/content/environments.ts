import { ENVIRONMENTS, type EnvironmentSettings } from "../config/rendering";
import { lerp } from "../shared/math";

type Scatter = Readonly<{ tint: number; density: number; scale: number }>;
type ZoneLighting = Pick<EnvironmentSettings, "fog" | "hemisphere" | "ambient"> & Readonly<{
  sun: Pick<EnvironmentSettings["sun"], "color" | "intensity" | "followOffset">;
}>;
type EnvironmentProfile = Readonly<{
  road: Readonly<{ tint: number; roughness: number }>;
  terrain: Readonly<{ light: number; dark: number; verge: number; roughness: number; relief: number }>;
  trees: Scatter;
  bushes: Scatter;
  rocks: Scatter;
  broadleaf: Scatter;
  cactus: Scatter;
  ridges: Scatter;
  sky: Readonly<{ top: number; mid: number; horizon: number }>;
  lighting: ZoneLighting;
}>;

const lighting = ENVIRONMENTS.alpine;
const scatter = (tint: number, density: number, scale = 1): Scatter => ({ tint, density, scale });
const alpine: EnvironmentProfile = {
  road: { tint: 0xffffff, roughness: 1 },
  terrain: { light: 0x80954d, dark: 0x516c3d, verge: 0x9b9869, roughness: 0.99, relief: 1 },
  trees: scatter(0xffffff, 0.85),
  bushes: scatter(0xffffff, 0.85),
  rocks: scatter(0xffffff, 0.75),
  broadleaf: scatter(0xffffff, 0),
  cactus: scatter(0xffffff, 0),
  ridges: scatter(0xb9cdd5, 0.9),
  sky: { top: 0x1f63b5, mid: 0x579ed1, horizon: 0xb5d6e6 },
  lighting,
};

export const ZONE_ENVIRONMENTS: Readonly<Record<"alpine" | "desert" | "countryside" | "snow", EnvironmentProfile>> = {
  alpine,
  desert: {
    ...alpine,
    road: { tint: 0xe2b48c, roughness: 0.88 },
    terrain: { light: 0xdfac72, dark: 0xac6947, verge: 0xcf9a69, roughness: 1, relief: 1.7 },
    trees: scatter(0xffffff, 0),
    bushes: scatter(0xc1a865, 0.35, 0.72),
    rocks: scatter(0xe8a376, 1.35, 2.45),
    cactus: scatter(0x68894e, 0.85),
    ridges: scatter(0xffffff, 0),
    sky: { top: 0x438ebd, mid: 0x9abecb, horizon: 0xf2cfab },
    lighting: {
      ...lighting,
      fog: { color: 0xe7c29b, near: 48, lowFar: 148, highFar: 205 },
      sun: { ...lighting.sun, color: 0xffdbac, intensity: 2.55, followOffset: [-36, 33, 18] },
      hemisphere: { sky: 0xd5e9f4, ground: 0xb67e4a, intensity: 0.98 },
      ambient: { color: 0xffe2c7, intensity: 0.2 },
    },
  },
  countryside: {
    ...alpine,
    road: { tint: 0xe0eee2, roughness: 0.8 },
    terrain: { light: 0x8bb654, dark: 0x4f863f, verge: 0x879c55, roughness: 0.96, relief: 0.63 },
    trees: scatter(0xbde4a9, 0.2, 0.71),
    bushes: scatter(0xb1d194, 1.15, 1.1),
    rocks: scatter(0xb7b7a2, 0.36),
    broadleaf: scatter(0x609840, 1.15),
    ridges: scatter(0xffffff, 0),
    sky: { top: 0x2a7fbe, mid: 0x6eb3d4, horizon: 0xc9e1db },
    lighting: {
      ...lighting,
      fog: { color: 0xc3dcd1, near: 49, lowFar: 155, highFar: 222 },
      sun: { ...lighting.sun, color: 0xffefd1, intensity: 2.25, followOffset: [-23, 42, 20] },
      hemisphere: { sky: 0xd5ecff, ground: 0x799b4b, intensity: 1.1 },
    },
  },
  snow: {
    ...alpine,
    road: { tint: 0xb4c9e6, roughness: 0.67 },
    terrain: { light: 0xf2f7ff, dark: 0xa7c1d7, verge: 0xdbe8f2, roughness: 0.8, relief: 1.26 },
    trees: scatter(0xccdeed, 1, 0.92),
    bushes: scatter(0xc8d9e8, 0.25, 0.73),
    rocks: scatter(0xc5d6ed, 0.85, 1.45),
    ridges: scatter(0xe8f0ff, 1.15, 1.15),
    sky: { top: 0x6b97bc, mid: 0xa4c4d9, horizon: 0xe8f2f7 },
    lighting: {
      ...lighting,
      fog: { color: 0xdce9f3, near: 27, lowFar: 109, highFar: 164 },
      sun: { ...lighting.sun, color: 0xf0f4ff, intensity: 1.76, followOffset: [-27, 34, 18] },
      hemisphere: { sky: 0xe5f0ff, ground: 0xa3bdcf, intensity: 1.22 },
      ambient: { color: 0xe0edff, intensity: 0.29 },
    },
  },
};

export type EnvironmentZoneDefinition = Readonly<{
  environment: keyof typeof ZONE_ENVIRONMENTS;
  start: number;
  end: number;
  // Total transition width in metres, centred on the start of the incoming zone.
  blendMetres?: number;
  profile?: {
    readonly [Key in keyof EnvironmentProfile]?: Key extends "lighting"
      ? { readonly [Light in keyof ZoneLighting]?: Partial<ZoneLighting[Light]> }
      : Partial<EnvironmentProfile[Key]>;
  };
}>;

const SCATTER_DENSITY_LIMIT = 2;
export const ZONE_SCATTER_STEP = 1 / SCATTER_DENSITY_LIMIT;

export function compileEnvironmentZones(definitions: readonly EnvironmentZoneDefinition[], length: number) {
  let previous = 0;
  const zones = definitions.map(({ environment, start, end, blendMetres = 56, profile }) => {
    if (!Object.hasOwn(ZONE_ENVIRONMENTS, environment) || start !== previous
      || !(end > start && end <= 1) || !Number.isFinite(blendMetres) || blendMetres <= 0) {
      throw new Error(`Invalid environment zone: ${environment} at ${start}–${end}`);
    }
    previous = end;
    const base = ZONE_ENVIRONMENTS[environment];
    const settings: EnvironmentProfile = {
      road: { ...base.road, ...profile?.road },
      terrain: { ...base.terrain, ...profile?.terrain },
      trees: { ...base.trees, ...profile?.trees },
      bushes: { ...base.bushes, ...profile?.bushes },
      rocks: { ...base.rocks, ...profile?.rocks },
      broadleaf: { ...base.broadleaf, ...profile?.broadleaf },
      cactus: { ...base.cactus, ...profile?.cactus },
      ridges: { ...base.ridges, ...profile?.ridges },
      sky: { ...base.sky, ...profile?.sky },
      lighting: {
        fog: { ...base.lighting.fog, ...profile?.lighting?.fog },
        sun: { ...base.lighting.sun, ...profile?.lighting?.sun },
        ambient: { ...base.lighting.ambient, ...profile?.lighting?.ambient },
        hemisphere: { ...base.lighting.hemisphere, ...profile?.lighting?.hemisphere },
      },
    };
    for (const key of ["trees", "bushes", "rocks", "broadleaf", "cactus", "ridges"] as const) {
      const { density, scale } = settings[key];
      if (!(density >= 0 && density <= SCATTER_DENSITY_LIMIT && Number.isFinite(scale) && scale > 0)) {
        throw new Error(`Invalid environment scenery for ${environment}: ${key}`);
      }
    }
    const { fog } = settings.lighting;
    if (!(fog.near >= 0 && fog.lowFar > fog.near && fog.highFar > fog.near)
      || ![fog.lowFar, fog.highFar].every(Number.isFinite)) throw new Error(`Invalid environment fog: ${environment}`);
    return { environment, start: start * length, end: end * length, blendMetres, profile: settings };
  });
  if (previous !== 1) throw new Error("Environment zones must cover the entire course");
  const transitions = zones.slice(1).map((to, i) => {
    const from = zones[i];
    const halfWidth = Math.min(to.blendMetres, from.end - from.start, to.end - to.start) / 2;
    return { from, to, start: to.start - halfWidth, end: to.start + halfWidth };
  });
  return { zones, transitions };
}

export type EnvironmentBlend = Readonly<{ from: EnvironmentProfile; to: EnvironmentProfile; mix: number }>;

export function environmentBlendAt(compiled: ReturnType<typeof compileEnvironmentZones>, s: number): EnvironmentBlend {
  const transition = compiled.transitions.find(({ start, end }) => s >= start && s <= end);
  if (transition) {
    const { start, end, from, to } = transition;
    const t = (s - start) / (end - start);
    return { from: from.profile, to: to.profile, mix: t * t * (3 - 2 * t) };
  }
  const { zones } = compiled;
  const profile = (zones.find(zone => s < zone.end) ?? zones[zones.length - 1]).profile;
  return { from: profile, to: profile, mix: 0 };
}

export function blendScatter(blend: EnvironmentBlend, key: "trees" | "bushes" | "rocks" | "broadleaf" | "cactus" | "ridges") {
  const { from, to, mix } = blend;
  const a = from[key], b = to[key];
  const density = lerp(a.density, b.density, mix);
  // Fade the population first. Empty palettes should not tint the incoming species.
  const weight = density > 0 ? b.density * mix / density : 0;
  return { a, b, density, weight, scale: lerp(a.scale, b.scale, weight) };
}


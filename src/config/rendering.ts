import { PHYSICS } from "./gameplay";

export const CAMERA = {
  perspective: { fov: 58, aspect: 9 / 16, near: 0.1, far: 980 },
  snap: { back: 6.4, height: 3.15, lookAhead: 8, lookHeight: 1.1 },
  chase: {
    back: 3.85, backSpeedLimit: 26, backSpeedGain: 0.025, sideOffset: -0.55,
    height: 2.15, airHeight: 0.55, lookAhead: 8.5, lookHeight: 1.15,
    positionResponse: 6, lookResponse: 7, fov: 56, fovGain: 12, boostFov: 3, fovResponse: 4,
  },
  finish: { side: -2.1, back: 2.8, height: 1.35, lookHeight: 0.7, fov: 49, blendResponse: 2.6 },
  shake: { scale: 0.14, frequency: 28, bump: 0.28, crash: 0.55 },
  focus: { targetHeight: 0.42, fov: 42, side: [-3.1, 0.15, 0.35], rear: [-2.1, -2.3, 0.7] },
} as const;

export const RENDERING = {
  maxVisualSpeed: PHYSICS.speed.maximum,
  speedLines: { start: 0.7, opacity: 0.22 },
  rider: {
    roll: 0.22, slideYaw: 0.37, airPitch: 0.16, aerialTweak: 0.24, poseResponse: 11,
    carveEnter: 0.28, carveExit: 0.18, carveMinSpeed: 3, steerLean: 0.16, deflectionLean: 0.35,
    footSide: -0.26, pushStride: 0.34, footLift: 0.12, brakeReach: -0.21,
    contactLower: 0.155, contactLean: 0.045, celebrateLower: 0.11,
  },
  finishPose: { nodAngle: 0.16, bowAngle: 0.28, response: 4 },
  dpr: { low: 1, high: 1.5, speedLines: 1.5 },
  exposure: 1.05,
  clearColor: 0x8ec8f5,
  particles: { low: 48, high: 90 },
} as const;

export const COIN_EFFECTS = {
  flight: { initialFollow: 0.35, lift: 0.85, sweep: 0.5, fullArcDistance: 4, spinTurns: 1.25 },
  trail: { low: 8, high: 20, length: 1.25, stretch: 2, opacity: 0.46, color: 0xffd66b },
  collection: { low: 4, high: 7, life: 0.3, spread: 2.8, lift: 1.55, size: 0.85, color: 0xffedab, riderCarry: 0.6 },
  counter: { durationMs: 210, peakScale: 1.18, peakOffset: 0.28 },
} as const;

type EnvironmentSettings = Readonly<{
  fog: Readonly<{ color: number; near: number; lowFar: number; highFar: number }>;
  sun: Readonly<{ color: number; intensity: number; initialPosition: readonly [number, number, number]; followOffset: readonly [number, number, number] }>;
  shadow: Readonly<{ lowSize: number; highSize: number; near: number; far: number; extent: number; bias: number; normalBias: number }>;
  hemisphere: Readonly<{ sky: number; ground: number; intensity: number }>;
  ambient: Readonly<{ color: number; intensity: number }>;
  detail: Readonly<{
    low: Readonly<{ clouds: number; terrainSegments: number; pineSpacing: number; rockSpacing: number; bushSpacing: number }>;
    high: Readonly<{ clouds: number; terrainSegments: number; pineSpacing: number; rockSpacing: number; bushSpacing: number }>;
  }>;
}>;

const alpine: EnvironmentSettings = {
  fog: { color: 0xb6d5e2, near: 42, lowFar: 145, highFar: 210 },
  sun: { color: 0xffedcf, intensity: 2.35, initialPosition: [-32, 48, 24], followOffset: [-27, 38, 21] },
  shadow: { lowSize: 512, highSize: 1024, near: 2, far: 100, extent: 31, bias: -0.00035, normalBias: 0.025 },
  hemisphere: { sky: 0xc5e2ff, ground: 0x67794d, intensity: 1.04 },
  ambient: { color: 0xe4efff, intensity: 0.17 },
  detail: {
    low: { clouds: 7, terrainSegments: 140, pineSpacing: 14, rockSpacing: 22, bushSpacing: 19 },
    high: { clouds: 11, terrainSegments: 180, pineSpacing: 9, rockSpacing: 15, bushSpacing: 13 },
  },
};

export const ENVIRONMENTS = { alpine } as const;
export type { EnvironmentSettings };

export const ALPINE_ART = {
  chunkLength: 72,
  terrain: { width: 280, padding: 160, roadBed: 1.35, vergeWidth: 3.9, blendWidth: 9 },
  road: {
    height: 0.06, textureMetres: 13, asphaltColor: 0xc4cbd5,
    paint: 0xf6f2df, edgeInset: 0.28, edgeWidth: 0.17, dashWidth: 0.13, dash: 3.2, dashGap: 5.8,
    shoulderFlatWidth: 0.9, shoulderWidth: 2.8,
    shoulderInner: 0xb5a992, shoulderOuter: 0x797552,
  },
  fence: {
    spacing: 2.2, railLength: 8.8,
    railRanges: [[0.055, 0.095], [0.223, 0.264], [0.43, 0.47], [0.615, 0.66], [0.83, 0.875]],
    signs: [[0.035, 1], [0.209, 1], [0.377, 1], [0.60, 1], [0.81, 1]],
  },
} as const;

export const OBSTACLE_GEOMETRY = {
  cone: { radius: 0.28, height: 0.7, base: [0.46, 0.06, 0.46] },
  hay: { radius: 0.55, length: 1.15, centerY: 0.55 },
  log: { topRadius: 0.28, bottomRadius: 0.32, length: 2.1, centerY: 0.3 },
  rock: { radius: 0.62, centerY: 0.4 },
  barrier: { body: [2.1, 0.85, 0.38], bodyY: 0.48, stripe: [2.12, 0.18, 0.4], stripeY: 0.62 },
} as const;

export const FENCE_POST_WIDTH = 0.16;

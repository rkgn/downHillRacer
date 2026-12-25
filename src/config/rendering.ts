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
  shadow: Readonly<{ lowSize: number; highSize: number; near: number; far: number; extent: number; bias: number }>;
  hemisphere: Readonly<{ sky: number; ground: number; intensity: number }>;
  ambient: Readonly<{ color: number; intensity: number }>;
  detail: Readonly<{
    low: Readonly<{ clouds: number; terrainSegments: number; pineSpacing: number; rockSpacing: number; bushSpacing: number }>;
    high: Readonly<{ clouds: number; terrainSegments: number; pineSpacing: number; rockSpacing: number; bushSpacing: number }>;
  }>;
}>;

const alpine: EnvironmentSettings = {
  fog: { color: 0xc5def2, near: 48, lowFar: 160, highFar: 230 },
  sun: { color: 0xfff1d2, intensity: 2.15, initialPosition: [-28, 46, -18], followOffset: [-28, 42, -16] },
  shadow: { lowSize: 512, highSize: 1024, near: 2, far: 90, extent: 28, bias: -0.0008 },
  hemisphere: { sky: 0xb9dcff, ground: 0x6f8f4a, intensity: 0.85 },
  ambient: { color: 0xfff6e8, intensity: 0.28 },
  detail: {
    low: { clouds: 7, terrainSegments: 140, pineSpacing: 7, rockSpacing: 16, bushSpacing: 12 },
    high: { clouds: 12, terrainSegments: 180, pineSpacing: 4.5, rockSpacing: 9, bushSpacing: 7 },
  },
};

export const ENVIRONMENTS = { alpine } as const;
export type { EnvironmentSettings };

export const OBSTACLE_GEOMETRY = {
  cone: { radius: 0.28, height: 0.7, base: [0.46, 0.06, 0.46] },
  hay: { radius: 0.55, length: 1.15, centerY: 0.55 },
  log: { topRadius: 0.28, bottomRadius: 0.32, length: 2.1, centerY: 0.3 },
  rock: { radius: 0.62, centerY: 0.4 },
  barrier: { body: [2.1, 0.85, 0.38], bodyY: 0.48, stripe: [2.12, 0.18, 0.4], stripeY: 0.62 },
} as const;

export const FENCE_POST_WIDTH = 0.16;

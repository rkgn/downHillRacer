import { PHYSICS } from "./gameplay";

export function speedCueRatio(speed: number): number {
  return Math.min(PHYSICS.speed.maximumBoardSpeed, Math.max(0, speed)) / PHYSICS.speed.maximum;
}

export const CAMERA = {
  perspective: { fov: 58, aspect: 9 / 16, near: 0.1, far: 980 },
  snap: { back: 6.4, height: 3.15, lookAhead: 8, lookHeight: 1.1 },
  chase: {
    back: 3.85, backSpeedLimit: 26, backSpeedGain: 0.025, sideOffset: -0.55,
    height: 2.15, airHeight: 0.55, lookAhead: 8.5, lookHeight: 1.15,
    positionResponse: 6, lookResponse: 7, fov: 56, fovGain: 12, boostFov: 3, fovResponse: 4,
    airResponse: 5, airLookLower: 0.32, airTangentScale: 0.45,
  },
  finish: { side: -2.1, back: 2.8, height: 1.35, lookHeight: 0.7, fov: 49, blendResponse: 2.6 },
  shake: { scale: 0.14, frequency: 28, bump: 0.28, crash: 0.55 },
  focus: { targetHeight: 0.42, fov: 42, side: [-3.1, 0.15, 0.35], rear: [-2.1, -2.3, 0.7] },
} as const;

export const RENDERING = {
  maxVisualSpeed: PHYSICS.speed.maximum,
  speedLines: { start: 0.7, opacity: 0.22, highSpeedGain: 1.3 },
  rider: {
    roll: 0.22, slideYaw: 0.37, airPitch: 0.16, aerialTweak: 0.24, poseResponse: 11,
    carveEnter: 0.28, carveExit: 0.18, carveMinSpeed: 3, steerLean: 0.16, deflectionLean: 0.35,
    footSide: -0.26, pushStride: 0.34, footLift: 0.12, brakeReach: -0.21,
    contactLower: 0.155, contactLean: 0.045, celebrateLower: 0.11,
    rampPreparation: 0.11, rampApproachMetres: 3, rampPoseResponse: 14,
    landingCompression: 0.075, touchdownBlendHeight: 0.75,
    fenceBrace: { start: 1.45, full: 0.78, maxLean: 0.5, margin: 0.1, headRadius: 0.34, chestRadius: 0.17,
      pushReach: 0.73 },
  },
  finishPose: { nodAngle: 0.16, bowAngle: 0.28, response: 4 },
  dpr: { low: 1, high: 1.5, speedLines: 1.5 },
  exposure: 1.05,
  clearColor: 0x8ec8f5,
  particles: { low: 48, high: 90 },
} as const;

export const GARAGE_PREVIEW = {
  camera: { fov: 36, minDistance: 2.95, elevation: 0.43, compactElevation: 0.25, aimHeight: 0.26, horizontalFill: 0.84 },
  board: { length: 2.38, height: 0.51, yaw: 1.0, pitch: -0.25, maxPitch: 0.42 },
  platform: {
    radius: 1.47, sides: 48, top: 0x183846, edge: 0x163f56, base: 0x0c2338,
    warmLight: 0xffad36, coolLight: 0x32edff,
  },
  light: {
    sky: 0xc9ebff, ground: 0x75727c, ambient: 1.9,
    key: 0xfff0d6, keyIntensity: 3.2, rim: 0x78dfff, rimIntensity: 2.7,
  },
  motion: { maxFps: 30, yawPerSecond: 0.31, radiansPerPixel: 0.009, switchSeconds: 0.24, switchDistance: 0.62, switchYaw: 0.22, feedbackMs: 2500 },
  swipe: { minDistance: 42, maxDistance: 78, widthFactor: 0.16, axisRatio: 1.45, maxMs: 310 },
} as const;

export const TRICKS = {
  // Seconds of conservative flight, then normalized animation windows.
  grabSeconds: 0.91, flipSeconds: 1.07, flipHalfWidth: 0.95,
  ollie: { compress: 0.045, peak: 0.35, release: 0.78 },
  grab: { start: 0.17, hold: 0.43, release: 0.58, ready: 0.83, compress: 0.095,
    wristOut: 0.035, fingerClearance: 0.008, elbowBend: 0.92, headCounter: 0.35,
    rearFold: -0.2, leadFold: 0.75, elbowSweep: 0.65 },
  cinematicGrab: { reachStart: 0.24, heldAt: 0.66, releaseBefore: 0.55, readyBefore: 0.29,
    balanceOut: 0.19, balanceUp: 0.1 },
  bodyRoll: { minimumSeconds: 1.02, start: 0.12, complete: 0.74, crouch: 0.08 },
  flip: { start: 0.14, rollStart: 0.3, flickEnd: 0.52, rollEnd: 0.68, catch: 0.82,
    drop: 0.105, lift: 0.14, flick: 0.105, bodyLift: 0.065 },
} as const;

export const COIN_EFFECTS = {
  display: { chunkLength: 48, airborneScale: 1.12, airborneSway: 0.52, airborneSpin: 3.6 },
  flight: { initialFollow: 0.44, lift: 0.75, sweep: 0.58, fullArcDistance: 4, spinTurns: 1.25 },
  trail: { low: 12, high: 28, length: 1.5, stretch: 2, opacity: 0.55, color: 0xffd66b },
  collection: {
    low: 4, high: 7, life: 0.3, spread: 2.8, lift: 1.55, size: 0.095, airScale: 1.22,
    color: 0xffedab, riderCarry: 0.6, poolLow: 44, poolHigh: 88, gravity: 4.5,
  },
  magnet: {
    color: 0xff7198, activationSeconds: 0.48, activationScale: 3, height: 0.57, rotationRate: 2,
    bobRate: 4, bobHeight: 0.13, pulseRate: 1.6, pulseScale: 1.4,
  },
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
  clearance: { terrainSide: 0.75, belowRoad: 0.30, scenerySide: 1.8, signSide: 0.35, placementStep: 3, placementSteps: 100 },
  road: {
    height: 0.06, textureMetres: 13,
    paint: 0xf6f2df, edgeInset: 0.28, edgeWidth: 0.17, dashWidth: 0.13, dash: 3.2, dashGap: 5.8,
    shoulderFlatWidth: 0.9, shoulderWidth: 2.8,
    shoulderInner: 0xb5a992, shoulderOuter: 0x797552,
  },
  fence: {
    spacing: 2.2, railLength: 8.8, sourceLength: 8, sourceHalfWidth: 1.92, faceSegments: 16,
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

export const ROAD_BOUNDARIES = {
  metal: { color: 0x7d8c98, height: 0.14, width: 0.13, roughness: 0.52, variation: 0 },
  stone: { color: 0x817b6e, height: 0.57, width: 0.48, roughness: 0.98, variation: 0.08 },
  rock: { color: 0xa27354, height: 0.73, width: 1.35, roughness: 1, variation: 0.30 },
  snowbank: { color: 0xe2eff9, height: 0.63, width: 1.55, roughness: 0.93, variation: 0.16 },
  terrain: { color: 0x737b47, height: 0.21, width: 1.6, roughness: 1, variation: 0.06 },
} as const;

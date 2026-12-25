export const PHYSICS = {
  step: 1 / 120,
  gravity: 15,
  steeringResponse: 10,
  airGrip: 2.2,
  groundGrip: 7.5,
  slideGrip: 3.5,
  airLateralSpeed: 3.4,
  groundLateralSpeed: 6.4,
  turnSpeedReference: 20,
  minimumSteering: 0.35,
  jump: { power: 5.4, cooldown: 0.42, landSeconds: 0.38, buffer: 0.12 },
  // Course distances use metres (the longboard is approximately one metre long).
  speed: { normal: 15, tuck: 25.6, maximum: 30 },
  acceleration: { drive: 4.8, governor: 1.1, gravityAlongRoad: 9.81, boost: 7.5 },
  drag: { rolling: 0.22, upright: 0.006, tucked: 0.002, steer: 0.85 },
  tuckResponse: 2.8,
  brake: { foot: 7, slide: 10, slideSteer: 0.55, slideMinSpeed: 11 },
  collision: {
    riderRadius: 0.48, riderLoss: 0.12, lateralBump: 1.8, cooldown: 0.65,
    airSeparation: 0.65, riderRelease: 0.28, obstacleAirClearance: 0.075, obstacleRadiusFactor: 0.82,
    lightLoss: [0.05, 0.15], scrapeLoss: [0.10, 0.20], directLoss: [0.30, 0.60],
    directThreshold: 0.64, fallImpact: 20, impactScale: 25,
    edgeClearance: 0.2, scrapeRelease: 0.24, fallOutMargin: 0.7, edgeFallSpeed: 4.7,
    recoverySeconds: 1.55, offRoadSeconds: 2.25, remountSeconds: 0.45,
  },
  pickups: { boostSeconds: 4.8, nearMissSeconds: 0.8, nearMissWidth: 0.46, nearMissMinSpeed: 13, coinRadius: 1.05 },
  draft: { near: 1.5, far: 9, width: 0.82, minSpeed: 10, dragFactor: 0.43, speedBonus: 1.4 },
  launch: {
    period: 0.49, contactStart: 0.22, contactEnd: 0.68, acceleration: 5.6,
    idleAcceleration: 0.52,
  },
  ramp: { minSpeed: 9, slopeGain: 0.8, maxImpulse: 8 },
  finish: { coastFraction: 0.95, stopSpeed: 0.15, sequenceSeconds: 2.35 },
  ai: {
    steerGain: 0.95, steerDamping: 0.18, edgeMargin: 0.75, turnLookAhead: 13,
    avoidBehind: 1, avoidAhead: 11, avoidWidth: 1.15,
    avoidanceWeight: 2, obstacleWeight: 8, obstacleRange: 2.4,
    laneStep: 0.66, lineFrequency: 0.018, lineAmplitude: 0.48,
    tuckMinSpeed: 9, jumpReachSeconds: 0.15, jumpWidth: 0.75,
    mistakeInterval: [3, 7], mistakeSeconds: 0.55,
  },
} as const;

export const RIVAL_PROFILES = {
  balanced: { lookSeconds: 0.8, clearance: 0.65, tuckTurn: 0.37, brakeTurn: 0.48, mistakeChance: 0.13, launchPeriod: 1.03, kicks: 2, jumpChance: 0.55 },
  technical: { lookSeconds: 1.05, clearance: 0.92, tuckTurn: 0.32, brakeTurn: 0.42, mistakeChance: 0.08, launchPeriod: 0.94, kicks: 2, jumpChance: 0.85 },
  aggressive: { lookSeconds: 0.51, clearance: 0.24, tuckTurn: 0.52, brakeTurn: 0.58, mistakeChance: 0.25, launchPeriod: 0.87, kicks: 3, jumpChance: 0.7 },
} as const;

export const INPUT = {
  left: ["ArrowLeft", "a"],
  right: ["ArrowRight", "d"],
  jump: ["ArrowUp", "w"],
  tuck: ["ArrowDown", "s"],
  brake: ["Shift", "x"],
  extraJumpKey: " ",
  preventDefault: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "],
  dragDistance: 78,
  swipeDistance: 46,
  swipeDominance: 1.15,
  tuckMs: 1600,
} as const;

export const RACE_RULES = {
  maxFrameSeconds: 0.1,
  countdown: { start: 3.2, three: 2.1, two: 1.1, one: 0.15, end: -0.35 },
  nextTapGuardMs: 500,
  stars: { threeSeconds: 52, twoSeconds: 60, oneSeconds: 90 },
  reward: { finish: 40, perStar: 30, perPickup: 5 },
} as const;

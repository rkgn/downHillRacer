export const PHYSICS = {
  step: 1 / 120,
  gravity: 15,
  steeringResponse: 10,
  groundTurnRate: 0.95,
  airTurnRate: 0.28,
  turnSpeedReference: 20,
  minimumSteering: 0.65,
  jump: { animationSeconds: 0.24, landSeconds: 0.38, landingLoss: [0.045, 0.16], landingImpactSpeed: 12 },
  // Course distances use metres (the longboard is approximately one metre long).
  speed: { minimumBoardSpeed: 18, maximum: 30, maximumBoardSpeed: 35, minimumTrackBoostHeadroom: 0.5 },
  boardMultiplier: { min: 0.75, max: 2.1, ratingReference: 1.5 },
  acceleration: { drive: 6.2, governor: 1.1, gravityAlongRoad: 9.81, boost: 7.5 },
  drag: { rolling: 0.22, upright: 0.006, tucked: 0.002 },
  tuckResponse: 2.8,
  riding: { tuckMinSpeed: 9, pushBelowSpeed: 5, pushCooldown: 0.4 },
  brake: { foot: 7, slide: 10, slideSteer: 0.55, slideMinSpeed: 11 },
  turning: { lateralAcceleration: 20.5, drag: 0.10, brakeResponse: 2.4, speedTolerance: 0.3 },
  collision: {
    riderRadius: 0.48, riderLoss: 0.12, lateralBump: 1.8, cooldown: 0.65,
    obstacleDriveSeconds: 1.6,
    riderHalfWidth: 0.28, riderHalfLength: 0.5, cornerBevel: 0.23, cornerSlope: 0.55, skin: 0.005,
    // The raised rails also meet the rider's leaning torso, pushing foot and slide pose.
    fenceHalfWidth: 0.42, fenceHalfLength: 0.56,
    airSeparation: 0.65, riderRelease: 0.28, riderSolverPasses: 8, contactRelease: 0.24,
    obstacleSpeedLoss: 0.5, deflectionSpeed: 7, deflectionResponse: 16,
    fenceExitAngle: 0.07,
    deflectionLaneStep: 0.2, deflectionLookAhead: 3, deflectionRetreat: 4,
    driftResponse: 15,
    fallOutMargin: 0.7, remountClearance: 0.65, remountRiderGap: 3,
    bumpLean: 0.65,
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
    headingGain: 5.5, steerLookSeconds: 0.22, minSteerLook: 3, edgeMargin: 0.75,
    avoidBehind: 1, avoidAhead: 11, avoidWidth: 1.15,
    avoidanceWeight: 2, obstacleWeight: 8, obstacleRange: 2.4,
    laneStep: 0.66, lineFrequency: 0.018, lineAmplitude: 0.48,
    mistakeInterval: [3, 7], mistakeSeconds: 0.55,
    cornerSample: 5, planningDeceleration: 3.5, cornerPreviewSeconds: 1.75, cornerPressure: 0.024,
    lapseSeconds: 0.65, lapseAnticipation: 0.52, lapseAim: 1.05, lapsePace: 0.13, lapseReaction: 1.75,
  },
} as const;

export const RIVAL_PROFILES = {
  balanced: { lookSeconds: 0.8, clearance: 0.65, mistakeChance: 0.13, launchPeriod: 1.03, kicks: 2 },
  technical: { lookSeconds: 1.05, clearance: 0.92, mistakeChance: 0.08, launchPeriod: 0.94, kicks: 2 },
  aggressive: { lookSeconds: 0.51, clearance: 0.24, mistakeChance: 0.25, launchPeriod: 0.87, kicks: 3 },
} as const;

export type RivalDrivingProfile = Readonly<{
  reactionSeconds: number;
  aimError: number;
  anticipation: number;
  risk: number;
  cornering: number;
  preferredSpeed: number;
  /** Steering response multiplier during the contact exit. Physical drive uses the board's recovery. */
  exitSteering: number;
}>;

export const BENCHMARK_RIVALS = {
  balanced: { reactionSeconds: 0.195, aimError: 0.42, anticipation: 0.9, risk: 0.23, cornering: 0.88, preferredSpeed: 0.90, exitSteering: 1 },
  technical: { reactionSeconds: 0.14, aimError: 0.23, anticipation: 1.06, risk: 0.12, cornering: 0.80, preferredSpeed: 0.92, exitSteering: 1.16 },
  aggressive: { reactionSeconds: 0.20, aimError: 0.60, anticipation: 0.64, risk: 0.38, cornering: 1.02, preferredSpeed: 0.95, exitSteering: 0.90 },
} as const satisfies Record<keyof typeof RIVAL_PROFILES, RivalDrivingProfile>;

export const INPUT = {
  left: ["ArrowLeft", "a"],
  right: ["ArrowRight", "d"],
  speedBooster: "b",
  dragFraction: 0.18,
  dragDeadzone: 0.05,
} as const;

export const POWER_UPS = {
  speedBooster: { duration: 4, acceleration: 36 },
  magnet: {
    duration: 6,
    pickupRadius: 1.2,
    height: 1.02,
    attractionRadius: 12,
    attractionSpeed: 44,
    repeat: "refresh" as "refresh" | "extend" | "ignore",
  },
} as const;

export const COLLECTIBLES = {
  coinHeight: 0.63,
  coinRadius: 0.28,
  pickupTargetHeight: 0.63,
  edgeClearance: 0.24,
  obstacleClearance: 0.1,
  rampLandingClearance: 0.3,
  cellSize: 12,
} as const;

export const RACE_RULES = {
  maxFrameSeconds: 0.1,
  countdown: { start: 3.2, three: 2.1, two: 1.1, one: 0.15, end: -0.35 },
  nextTapGuardMs: 500,
  reward: { finish: 40, perStar: 30, perPickup: 1 },
} as const;

export const PHYSICS = {
  gravity: 24,
  steeringResponse: 10,
  airGrip: 2.2,
  groundGrip: 7.5,
  airLateralSpeed: 3.4,
  groundLateralSpeed: 6.4,
  jump: { player: 5.4, rival: 6.2, cooldown: 0.35, landSeconds: 0.38 },
  speed: {
    player: 23.5, rival: 22.2, tuckBonus: 3.4, boostBonus: 5.5, pushMinimum: 10,
    overspeedAllowance: 1.5, collisionMaximum: 28, finishFactor: 0.4, crashFactor: 0.2,
  },
  acceleration: { normal: 5.4, tuck: 7.2, downhill: 3.2, boost: 8, overspeedBrake: 3.2 },
  slope: { lookAhead: 2, gain: 0.55, max: 1.4 },
  drag: { air: 0.15, steer: 1.6, crashResponse: 4 },
  collision: {
    riderRadius: 0.48, trailingMinSpeed: 6, trailingLoss: 0.35, leadingGain: 0.2, lateralBump: 1.4,
    edgeRadiusFactor: 0.35, roadTolerance: 0.15, fenceClearance: 0.2,
    obstacleRadiusFactor: 0.82, obstacleAirClearance: 0.15,
  },
  pickups: { boostSeconds: 1.15, boostSpeed: 1.6, boostEventThreshold: 0.05, coinRadius: 1.05 },
  launch: { pushSeconds: 1.15, beforeLip: 0.4, afterLip: 1.2, drop: 0.35, minSpeed: 12, impulse: 3.2, speedGain: 0.12 },
  ai: {
    lookAhead: 6, wobblePhase: 1.7, wobbleFrequency: 0.7, wobbleAmplitude: 0.12,
    rubberGain: 0.018, rubberMin: -0.05, rubberMax: 0.08, skillResponse: 1.4,
    avoidBehind: 1, avoidAhead: 8, avoidWidth: 1.05, avoidOffset: 1.15,
    edgeMargin: 0.8, steerGain: 1.45, straightLookAhead: 8, straightTolerance: 0.08,
    tuckMinSpeed: 12, rampLookAhead: 1.2, jumpBeforeRampEnd: 2.2,
    racingLine: { frequency: 0.018, amplitude: 0.45, preferredMargin: 0.85, obstacleBehind: 1.2, obstacleAhead: 42, obstacleClearance: 0.85, mergeGap: 0.15, candidateOffset: 0.2 },
  },
} as const;

export const INPUT = {
  left: ["ArrowLeft", "a", "A"],
  right: ["ArrowRight", "d", "D"],
  jump: ["ArrowUp", "w", "W"],
  tuck: ["ArrowDown", "s", "S"],
  extraJumpKey: " ",
  preventDefault: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "],
  dragDistance: 78,
  swipeDistance: 46,
  swipeDominance: 1.15,
  tuckMs: 1600,
} as const;

export const RACE_RULES = {
  maxFrameSeconds: 0.05,
  countdown: { start: 3.2, three: 2.1, two: 1.1, one: 0.15, end: -0.35 },
  nextTapGuardMs: 500,
  stars: { threeSeconds: 52, twoSeconds: 60, oneSeconds: 90 },
  reward: { finish: 40, perStar: 30, perPickup: 5 },
} as const;

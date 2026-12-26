import * as THREE from "three";
import { clamp, damp, lerp, mulberry32 } from "../shared/math";
import type { CoinPickup, ConnectedRamp, PickupCell, RaceCourse } from "./course";
import { sweepObstacle, withinObstacle, type Obstacle, type ObstacleHit } from "./obstacles";
import type { InputState } from "./input";
import { DEFAULT_RIVALS, PLAYER_ENTRY, type RacerEntry, type RacerId } from "../content/roster";
import { SKATEBOARDS, resolveBoardPerformance, type BoardSetup, type SkateboardId } from "../content/equipment";
import { COLLECTIBLES, PHYSICS, POWER_UPS, RIVAL_PROFILES, type RivalDrivingProfile } from "../config/gameplay";
import { departure, flightPoint, inLandingZone, intersectionTime, landingFrame, type Gap } from "./stages";

export type Racer = ReturnType<typeof makeRacer>;
type Braking = "none" | "foot" | "slide";
type Deflection = { s: number; lat: number; lateralSpeed: number; retreating: boolean };
type RiderStation = Pick<Racer, "s" | "lat" | "y"> & { airPosition?: THREE.Vector3 };
type GapFlight = { gap: Gap; position: THREE.Vector3; velocity: THREE.Vector3; progressLength: number };

export type RaceEvent =
  | { type: "boost" | "magnet" | "land" | "crash" | "finish" | "nearMiss" | "gapTakeoff" | "gapMiss"; id: RacerId }
  | { type: "coin"; id: RacerId; position: THREE.Vector3; attracted: boolean; airborne: boolean }
  | { type: "bump"; id: RacerId; source: "obstacle" | "boundary" | "rider" };

export class RaceSim {
  readonly racers: Racer[];
  private readonly entries: RacerEntry[];
  time = 0;
  running = false;
  coins = 0;
  events: RaceEvent[] = [];
  private accumulated = 0;
  private readonly stepStart: RiderStation[];
  private readonly pickupTarget = new THREE.Vector3();
  private readonly pickupCells: PickupCell[] = [];
  private readonly attractedCoins: CoinPickup[] = [];

  constructor(
    readonly course: RaceCourse,
    playerBoard?: SkateboardId | BoardSetup,
    readonly maxRaceSpeed?: number,
  ) {
    const grid = course.definition.raceGrid;
    const playerSetup = typeof playerBoard === "string" ? { board: playerBoard } : playerBoard ?? grid?.player;
    this.entries = [
      { ...PLAYER_ENTRY, ...playerSetup },
      ...(grid?.rivals ?? DEFAULT_RIVALS).map(entry => ({ ...entry, isPlayer: false })),
    ];
    const ids = new Set<RacerId>();
    for (const { id, start: [station, lat] } of this.entries) {
      if (!id.trim() || ids.has(id)) throw new Error(`Invalid or duplicate race grid ID: "${id}"`);
      if (course.layout && !(station >= 0 && station < (course.gaps[0]?.checkpoint ?? course.finishS)
        && Math.abs(lat) + PHYSICS.collision.riderHalfWidth < course.halfWidth(station))) {
        throw new Error(`Staged race grid starts outside the opening road: "${id}"`);
      }
      ids.add(id);
    }
    this.racers = this.entries.map((entry, i) => makeRacer(entry, i, grid?.seed ?? course.definition.stages?.seed, grid?.commonLaunch));
    this.stepStart = this.racers.map(() => ({ s: 0, lat: 0, y: 0 }));
    this.reset();
  }

  reset(playerSetup?: BoardSetup): void {
    if (playerSetup) this.entries[0] = { ...PLAYER_ENTRY, ...playerSetup };
    this.time = this.accumulated = this.coins = 0;
    this.running = false;
    this.events.length = 0;
    this.attractedCoins.length = 0;
    for (const coin of this.course.coins) {
      coin.taken = false;
      coin.attraction = undefined;
    }
    for (const magnet of this.course.magnets) magnet.taken = false;
    const grid = this.course.definition.raceGrid;
    this.racers.forEach((racer) => {
      Object.assign(racer, makeRacer(this.entries[racer.grid], racer.grid, grid?.seed ?? this.course.definition.stages?.seed, grid?.commonLaunch));
      racer.y = this.course.groundHeight(racer.s, racer.lat);
      this.alignForStart(racer);
    });
    this.updatePlaces();
  }

  start(): void {
    this.running = true;
  }

  get player(): Racer {
    return this.racers[0];
  }

  canActivateSpeedBooster(quantity: number): boolean {
    const player = this.player;
    return this.running && quantity > 0 && !player.finished && !player.crashed
      && player.speedBooster === 0 && player.speed < Math.min(player.performance.maxNormalSpeed, this.maxRaceSpeed ?? Infinity);
  }

  activateSpeedBooster(quantity: number, consume: () => boolean): boolean {
    if (!this.canActivateSpeedBooster(quantity) || !consume()) return false;
    this.player.speedBooster = POWER_UPS.speedBooster.duration;
    return true;
  }

  placeOf(id: RacerId): number {
    return this.racers.find((racer) => racer.id === id)?.place ?? 0;
  }

  rank(): Racer[] {
    return [...this.racers].sort(compareRacers);
  }

  private updatePlaces(): void {
    this.rank().forEach((racer, index) => {
      if (racer.finished && racer.finishLocked) return;
      racer.place = index + 1;
      racer.finishLocked = racer.finished;
    });
  }

  update(dt: number, input: InputState, autopilot: boolean): void {
    this.events.length = 0;
    if (!this.running) return;
    this.accumulated += dt;
    const step = PHYSICS.step;
    while (this.accumulated + 1e-9 >= step) {
      this.accumulated -= step;
      this.time += step;
      this.racers.forEach((racer, i) => {
        const start = this.stepStart[i];
        start.s = racer.s;
        start.lat = racer.lat;
        start.y = racer.y;
        start.airPosition = racer.gapFlight?.position.clone();
        this.advance(racer, step, input, autopilot);
      });
      this.resolveRiderCollisions(step);
      this.racers.forEach((racer, i) => {
        if (!racer.finished && !racer.crashed) this.completeStep(racer, this.stepStart[i], step);
      });
      const player = this.player;
      player.speedBooster = player.speedBooster > step + 1e-9 ? player.speedBooster - step : 0;
      player.magnet = player.magnet > step + 1e-9 ? player.magnet - step : 0;
      this.updatePlaces();
    }
  }

  worldOf(racer: Racer) {
    const sample = this.course.sample(racer.s);
    const position = racer.gapFlight?.position.clone() ?? this.course.offsetPosition(sample, racer.lat);
    position.y = racer.y;
    const tangent = new THREE.Vector3(Math.sin(racer.heading), 0, Math.cos(racer.heading));
    const normal = new THREE.Vector3(tangent.z, 0, -tangent.x);
    // Pitch the camera with the grade along the rider's direction of travel.
    tangent.y = racer.gapFlight ? racer.vy / Math.max(1, racer.speed)
      : sample.tangent.y * tangent.dot(sample.tangent) / (1 - sample.tangent.y ** 2);
    const surface = this.course.sections.length && !racer.gapFlight ? this.course.surfaceSlopes(racer.s, racer.lat, racer.heading, sample) : undefined;
    if (surface) tangent.y = surface.forward;
    tangent.normalize();
    return { position, tangent, normal, bank: Math.atan(surface?.side ?? 0), yaw: racer.heading, surface };
  }

  alignForStart(racer: Racer): void {
    const { tangent } = this.course.sample(racer.s);
    racer.heading = Math.atan2(tangent.x, tangent.z);
    racer.drift.set(0, 0, 0);
  }

  recover(racer: Racer, offRoad = false): void {
    racer.crashed = true;
    racer.deflection = undefined;
    racer.remounting = false;
    racer.recoveryOffRoad = offRoad;
    const c = PHYSICS.collision;
    const duration = offRoad ? c.offRoadSeconds : c.recoverySeconds;
    racer.recovery = c.remountSeconds + (duration - c.remountSeconds) / racer.performance.recovery;
    racer.speed = racer.vy = racer.boost = 0;
    racer.speedBooster = 0;
    racer.drift.set(0, 0, 0);
    racer.push = racer.pushCooldown = racer.tuckAmount = 0;
    racer.air = racer.rampAir = racer.tuck = racer.drafting = false;
    racer.braking = "none";
    this.events.push({ type: "crash", id: racer.id });
  }

  private advance(racer: Racer, dt: number, input: InputState, autopilot: boolean): void {
    if (racer.finished) {
      this.coast(racer, dt);
      return;
    }
    if (racer.crashed) {
      racer.recovery -= dt;
      if (racer.recovery <= PHYSICS.collision.remountSeconds && !racer.remounting) this.remount(racer);
      if (racer.recovery <= 0 && racer.remounting) racer.crashed = racer.remounting = false;
      return;
    }

    racer.contactCooldown = Math.max(0, racer.contactCooldown - dt);
    racer.obstacleDriveTime = Math.max(0, racer.obstacleDriveTime - dt);
    racer.boost = Math.max(0, racer.boost - dt);
    racer.jumpTimer = Math.max(0, racer.jumpTimer - dt);
    racer.landTimer = Math.max(0, racer.landTimer - dt);
    racer.push = Math.max(0, racer.push - dt);
    racer.pushCooldown = Math.max(0, racer.pushCooldown - dt);
    racer.nearMiss = Math.max(0, racer.nearMiss - dt);

    const controlled = !racer.isPlayer || autopilot;
    if (racer.gapFlight) {
      const { gap, position } = racer.gapFlight;
      const target = gap.destination.position.clone().addScaledVector(gap.landingForward, gap.definition.landing.length * 0.45);
      const steer = controlled ? this.steerToward(racer, position, target) : -input.steer;
      this.flyGap(racer, dt, steer);
      return;
    }
    const previous = racer.s;
    const lateral = racer.lat;
    const previousHeading = racer.heading;
    const gap = this.course.gaps[racer.nextGap];
    const approaching = gap && previous >= gap.checkpoint && previous <= gap.start;
    let steer = controlled ? this.aiSteer(racer) : -input.steer;
    let pace = controlled ? racer.paceTarget : Infinity;
    if (controlled && approaching) {
      const look = Math.max(7, racer.speed * 0.6);
      const target = this.course.worldPosition(Math.min(gap.start, previous + look), racer.lineBias + racer.aimBias * 0.15);
      if (gap.start - previous < look) target.addScaledVector(gap.forward, look - (gap.start - previous));
      steer = this.steerToward(racer, this.course.worldPosition(previous, lateral), target);
      pace = clamp(racer.performance.maxNormalSpeed, ...gap.definition.speed);
    }
    racer.steer = damp(racer.steer, steer, PHYSICS.steeringResponse, dt);
    this.integrateSpeed(racer, dt, steer, pace);
    const from = this.course.worldPosition(previous, lateral);
    from.y = racer.y;
    const movement = this.travelVelocity(racer).multiplyScalar(dt);
    if (racer.deflection) racer.heading = previousHeading;
    const to = racer.deflection
      ? this.deflectedPosition(racer, racer.deflection, movement, dt) : from.clone().add(movement);
    racer.gapStep = undefined;
    if (gap) {
      const before = from.clone().sub(gap.takeoff.position).dot(gap.forward);
      const after = to.clone().sub(gap.takeoff.position).dot(gap.forward);
      if (approaching && before <= 1e-7 && after > 0) {
        const fraction = clamp(-before / (after - before), 0, 1);
        to.lerp(from, 1 - fraction);
        racer.gapStep = dt * (1 - fraction);
      }
    }
    this.projectPosition(racer, to);
    if (gap && (racer.gapStep !== undefined || racer.s > gap.start)) racer.s = gap.start;
    this.checkHazards(racer, previous, lateral, previousHeading, from, to, dt);
    const lastGap = this.course.gaps[racer.nextGap - 1];
    if (lastGap && racer.s < lastGap.end) {
      racer.s = lastGap.end;
      racer.speed = 0;
    }
    if (racer.crashed) {
      // A fall before the line still requires a crossing after recovery.
      racer.s = Math.min(racer.s, this.course.finishS - 0.01);
      return;
    }
  }

  private completeStep(racer: Racer, start: RiderStation, dt: number): void {
    if (start.airPosition) return;
    const gap = this.course.gaps[racer.nextGap];
    if (gap && racer.gapStep !== undefined && racer.s >= gap.start - 1e-6) {
      this.launchGap(racer, gap, racer.gapStep);
      return;
    }
    const { s: previous, lat } = start;
    this.updateElevation(racer, previous, lat, dt, !racer.air);
    this.checkPickups(racer, dt);
    if (racer.s >= this.course.finishS && previous < this.course.finishS) {
      const fraction = (this.course.finishS - previous) / (racer.s - previous);
      racer.finished = true;
      racer.speedBooster = racer.magnet = 0;
      racer.finishTime = this.time - dt * (1 - fraction);
      racer.coastRate = racer.speed / ((this.course.length - this.course.finishS) * PHYSICS.finish.coastFraction);
      racer.finishElapsed = dt * (1 - fraction);
      racer.tuck = racer.drafting = false;
      racer.braking = "none";
      this.events.push({ type: "finish", id: racer.id });
    }
  }

  private steerToward(racer: Racer, position: THREE.Vector3, target: THREE.Vector3): number {
    const angle = Math.atan2(target.x - position.x, target.z - position.z) - racer.heading;
    return clamp(Math.atan2(Math.sin(angle), Math.cos(angle)) * PHYSICS.ai.headingGain, -1, 1);
  }

  private launchGap(racer: Racer, gap: Gap, remaining: number): void {
    const position = this.course.worldPosition(gap.start, racer.lat, 0.07);
    const velocity = departure(gap, this.travelVelocity(racer));
    const duration = intersectionTime(gap, position, velocity) ?? 0;
    const distance = velocity.dot(gap.forward) * duration;
    racer.gapFlight = { gap, position, velocity, progressLength: Math.max(gap.definition.forward, distance) };
    racer.gapStep = undefined;
    racer.air = racer.rampAir = true;
    racer.tuck = racer.drafting = false;
    racer.braking = "none";
    racer.deflection = undefined;
    racer.flightTime = 0;
    racer.flightBudget = duration;
    racer.takeoffLat = racer.lat;
    racer.jumpTimer = PHYSICS.jump.animationSeconds;
    racer.landTimer = 0;
    this.events.push({ type: "gapTakeoff", id: racer.id });
    this.flyGap(racer, remaining, 0);
  }

  private flyGap(racer: Racer, dt: number, steer: number): void {
    const flight = racer.gapFlight!;
    const { gap, position, velocity } = flight;
    const turn = steer * gap.definition.airTurnRate * dt;
    racer.heading += turn;
    racer.steer = damp(racer.steer, steer, PHYSICS.steeringResponse, dt);
    const x = velocity.x, z = velocity.z;
    velocity.x = x * Math.cos(turn) + z * Math.sin(turn);
    velocity.z = z * Math.cos(turn) - x * Math.sin(turn);
    const gravity = gap.definition.gravity;
    const crossing = intersectionTime(gap, position, velocity);
    const touchdown = crossing !== undefined && crossing <= dt ? flightPoint(position, velocity, gravity, crossing) : undefined;
    if (touchdown) {
      const { distance, lat } = landingFrame(gap, touchdown);
      if (inLandingZone(gap, distance, lat, racer.heading)) {
        const impact = -velocity.dot(gap.landingNormal) + gravity * crossing! * gap.landingNormal.y;
        racer.s = gap.end + distance;
        racer.lat = lat;
        racer.y = touchdown.y;
        racer.speed = Math.hypot(velocity.x, velocity.z);
        racer.nextGap++;
        racer.gapFlight = undefined;
        this.land(racer, impact);
        const momentumRetention = racer.speed / Math.max(1e-6, Math.hypot(velocity.x, velocity.z));
        racer.drift.set(velocity.x * momentumRetention - Math.sin(racer.heading) * racer.speed, 0,
          velocity.z * momentumRetention - Math.cos(racer.heading) * racer.speed);
        this.checkPickups(racer, dt);
        return;
      }
    }
    position.copy(flightPoint(position, velocity, gravity, dt));
    velocity.y -= gravity * dt;
    racer.flightTime += dt;
    this.updateFlightProgress(racer, flight);
    racer.vy = velocity.y;
    this.checkPickups(racer, dt);
    if (landingFrame(gap, position).height < -2 || racer.flightTime > Math.max(3, racer.flightBudget + 1)) {
      racer.gapFlight = undefined;
      racer.s = gap.checkpoint;
      racer.lat = 0;
      racer.y = this.course.groundHeight(racer.s, racer.lat);
      this.recover(racer, true);
      racer.recovery = gap.definition.checkpoint.delay + PHYSICS.collision.remountSeconds;
      this.events.push({ type: "gapMiss", id: racer.id });
    }
  }

  private updateFlightProgress(racer: Racer, { gap, position, progressLength }: GapFlight): void {
    const offset = position.clone().sub(gap.takeoff.position);
    const progress = offset.dot(gap.forward) / progressLength;
    racer.s = lerp(gap.start, gap.end, clamp(progress, 0, 0.9999));
    racer.lat = offset.dot(gap.takeoff.normal);
    racer.y = position.y;
  }

  private aiSteer(racer: Racer): number {
    const driving = racer.driving;
    if (driving) return this.planRivalSteering(racer, driving);
    const a = PHYSICS.ai;
    const profile = racer.profile;
    if (this.time >= racer.nextDecision) {
      racer.mistakeUntil = racer.random() < profile.mistakeChance ? this.time + a.mistakeSeconds : 0;
      racer.random(); // Keep the decision cadence on the existing seeded draw sequence.
      racer.nextDecision = this.time + THREE.MathUtils.lerp(...a.mistakeInterval, racer.random());
    }
    const mistake = this.time < racer.mistakeUntil;
    const look = Math.max(a.minSteerLook, racer.speed * a.steerLookSeconds);
    const lateral = this.chooseLane(racer, mistake, look);
    const target = this.course.worldPosition(racer.s + look, lateral);
    const position = this.course.worldPosition(racer.s, racer.lat);
    const error = Math.atan2(target.x - position.x, target.z - position.z) - racer.heading;
    return clamp(Math.atan2(Math.sin(error), Math.cos(error)) * a.headingGain, -1, 1);
  }

  private planRivalSteering(racer: Racer, driving: RivalDrivingProfile): number {
    const a = PHYSICS.ai;
    const course = this.course;
    const { speed, s, lat, performance } = racer;
    if (this.time >= racer.nextPlan) {
      racer.nextPlan = this.time + Math.max(PHYSICS.step, driving.reactionSeconds);
      const cornerStep = a.cornerSample;
      const distance = Math.min(course.finishS - s, Math.max(cornerStep, speed * a.cornerPreviewSeconds * driving.anticipation));
      let pace = performance.maxNormalSpeed * driving.preferredSpeed;
      let peakCurvature = 0;
      let heading = this.roadHeading(s);
      for (let d = cornerStep; d <= distance; d += cornerStep) {
        const next = this.roadHeading(s + d);
        const curvature = Math.abs(Math.atan2(Math.sin(next - heading), Math.cos(next - heading))) / cornerStep;
        heading = next;
        peakCurvature = Math.max(peakCurvature, curvature);
        if (curvature < 1e-5) continue;
        const physicalSpeed = Math.min(Math.sqrt(PHYSICS.turning.lateralAcceleration * performance.handling / curvature),
          PHYSICS.groundTurnRate * Math.sqrt(performance.handling) / curvature);
        const cornerSpeed = physicalSpeed * driving.cornering;
        const room = Math.max(0, d - cornerStep - speed * driving.reactionSeconds);
        pace = Math.min(pace, Math.sqrt(cornerSpeed ** 2 + 2 * a.planningDeceleration * room));
      }
      if (this.time >= racer.nextDecision) {
        racer.nextDecision = this.time + lerp(...a.mistakeInterval, racer.random());
        const equipmentLoad = (performance.acceleration - 1) + (1 - performance.handling);
        const pressure = clamp(peakCurvature / a.cornerPressure * (1 + equipmentLoad), 0, 1);
        racer.mistakeUntil = racer.random() < driving.risk * (0.45 + pressure * 0.55) ? this.time + a.lapseSeconds : 0;
        racer.aimBias = (2 * racer.random() - 1) * driving.aimError;
      }
      const lapse = this.time < racer.mistakeUntil;
      const look = Math.max(a.minSteerLook, speed * a.steerLookSeconds);
      const lane = this.chooseLane(racer, false, look,
        driving.anticipation * (lapse ? a.lapseAnticipation : 1), driving.risk);
      const ramp = course.ramps.find(candidate => s >= candidate.start - look && s <= candidate.end);
      // Look down the existing ramp on approach, without setting position or heading directly.
      racer.targetLane = ramp ? course.rampCenter(ramp, clamp(s + look, ramp.start, ramp.end))
        + clamp(racer.lineBias * 2, -ramp.shape.flatHalfWidth, ramp.shape.flatHalfWidth)
        : lane + racer.aimBias * (lapse ? 1 + a.lapseAim : 1);
      racer.paceTarget = lapse ? Math.min(performance.maxNormalSpeed, pace * (1 + a.lapsePace)) : pace;
    }
    const look = Math.max(a.minSteerLook, speed * a.steerLookSeconds);
    const limit = Math.max(0, course.halfWidth(s + look) - a.edgeMargin * (1 - driving.risk));
    const target = course.worldPosition(s + look, clamp(racer.targetLane, -limit, limit));
    const position = course.worldPosition(s, lat);
    const error = Math.atan2(target.x - position.x, target.z - position.z) - racer.heading;
    const desired = clamp(Math.atan2(Math.sin(error), Math.cos(error)) * a.headingGain / Math.sqrt(performance.handling), -1, 1);
    const lapse = this.time < racer.mistakeUntil;
    const exitResponse = racer.deflection ? driving.exitSteering : 1;
    const delay = driving.reactionSeconds * (lapse ? a.lapseReaction : 1) / exitResponse;
    racer.steeringCommand = damp(racer.steeringCommand, desired, 1 / Math.max(PHYSICS.step, delay), PHYSICS.step);
    return racer.steeringCommand;
  }

  private chooseLane(racer: Racer, mistake: boolean, steerLook: number, anticipation = 1, risk = 0): number {
    const a = PHYSICS.ai;
    const limit = Math.max(0, Math.min(this.course.halfWidth(racer.s), this.course.halfWidth(racer.s + steerLook)) - a.edgeMargin);
    const preferred = Math.sin(racer.s * a.lineFrequency) * a.lineAmplitude + racer.lineBias;
    if (racer.push > 0) return this.course.sections.length ? clamp(racer.lat, -limit, limit) : racer.lat;
    const look = racer.speed * racer.profile.lookSeconds * anticipation;
    let best = preferred;
    let bestCost = Infinity;
    for (let lane = -limit; lane <= limit; lane += a.laneStep) {
      let cost = Math.abs(lane - preferred) + Math.abs(lane - racer.lat) * 0.38;
      if (!mistake) {
        for (const obstacle of this.course.obstacles) {
          const ahead = obstacle.s - racer.s;
          if (ahead < -a.obstacleRange || ahead > look + a.obstacleRange) continue;
          const gap = obstacle.halfWidth + PHYSICS.collision.riderHalfWidth + racer.profile.clearance * (1 - risk);
          if (Math.abs(lane - obstacle.lat) < gap) cost += a.obstacleWeight * (1 - risk)
            * (1 - Math.max(0, ahead) / (look + a.obstacleRange + 1));
        }
        for (const other of this.racers) {
          if (other === racer || other.finished) continue;
          const ahead = other.s - racer.s;
          if (ahead < -a.avoidBehind || ahead > a.avoidAhead || Math.abs(other.lat - lane) > a.avoidWidth) continue;
          cost += a.avoidanceWeight * (1 - Math.max(0, ahead) / a.avoidAhead);
        }
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = lane;
      }
    }
    return best;
  }

  private integrateSpeed(racer: Racer, dt: number, steer: number, pace = Infinity): void {
    const p = PHYSICS;
    const performance = racer.performance;
    const grounded = !racer.air;
    const speedAuthority = clamp(racer.speed / p.turnSpeedReference, p.minimumSteering, 1);
    const turnRate = steer * (grounded ? p.groundTurnRate : p.airTurnRate) * speedAuthority * Math.sqrt(performance.handling);
    racer.heading += turnRate * dt;
    racer.drift.multiplyScalar(Math.exp(-p.collision.driftResponse * dt));
    if (grounded && racer.landTimer <= 0 && racer.pushCooldown <= 0 && racer.speed < p.riding.pushBelowSpeed) {
      racer.push = racer.pushPeriod;
      racer.pushCooldown = racer.pushPeriod + p.riding.pushCooldown;
    }
    const phase = this.pushPhase(racer);
    const lateralLoad = grounded ? Math.abs(turnRate) / performance.handling : 0;
    const turnLimit = p.turning.lateralAcceleration / lateralLoad;
    const turnError = racer.speed - turnLimit;
    const braking = grounded && phase < 0 && turnError > p.turning.speedTolerance;
    racer.braking = !braking ? "none" : Math.abs(racer.steer) >= p.brake.slideSteer && racer.speed >= p.brake.slideMinSpeed
      ? "slide" : "foot";
    racer.tuck = grounded && phase < 0 && !braking && racer.speed >= p.riding.tuckMinSpeed;
    racer.tuckAmount = damp(racer.tuckAmount, racer.tuck ? 1 : 0, p.tuckResponse, dt);
    racer.drafting = grounded && racer.braking === "none" && racer.speed >= p.draft.minSpeed && this.racers.some((other) => {
      const gap = other.s - racer.s;
      return other !== racer && !other.finished && !other.crashed && !other.air
        && gap >= p.draft.near && gap <= p.draft.far && Math.abs(other.lat - racer.lat) < p.draft.width;
    });

    const sample = this.course.sample(racer.s);
    const alongRoad = Math.cos(racer.heading) * sample.normal.x - Math.sin(racer.heading) * sample.normal.z;
    // One-sided samples at a disconnected edge never read a virtual flight frame as ground.
    const spanStart = this.course.sameRoadStation(racer.s, racer.s - 0.5);
    const spanEnd = this.course.sameRoadStation(racer.s, racer.s + 0.5);
    const heightChange = this.course.roadHeight(spanStart, racer.lat) - this.course.roadHeight(spanEnd, racer.lat);
    const grade = (heightChange / (this.course.gaps.length ? Math.max(0.01, spanEnd - spanStart) : 1)
      - this.course.rampGrade(racer.s, racer.lat)) * alongRoad;
    const boardMax = performance.maxNormalSpeed;
    const draftLimit = Math.max(p.speed.maximum, boardMax);
    const trackBoostLimit = Math.min(p.speed.maximumBoardSpeed, Math.max(draftLimit, boardMax + racer.trackBoostHeadroom));
    const normalLimit = Math.min(draftLimit, boardMax + (racer.drafting ? p.draft.speedBonus : 0));
    const target = Math.min(turnLimit, normalLimit, pace);
    const aero = THREE.MathUtils.lerp(p.drag.upright, p.drag.tucked, racer.tuckAmount)
      * (racer.drafting ? p.draft.dragFactor : 1);
    const turningDrag = p.turning.drag * racer.speed * lateralLoad;
    const governor = clamp((target - racer.speed) * p.acceleration.governor, -p.acceleration.drive, p.acceleration.drive);
    const kicking = phase >= p.launch.contactStart && phase <= p.launch.contactEnd;
    let drive = grounded ? governor : 0;
    if (grounded && phase >= 0) drive = p.launch.idleAcceleration + (kicking ? p.launch.acceleration : 0);
    if (drive > 0) {
      // The power increase can outlast a quick lateral exit. Separate timers keep it independent of contact poses and booster eligibility.
      const obstacleDrive = racer.obstacleDriveTime > 0 ? racer.obstacleDriveTime / p.collision.obstacleDriveSeconds : 0;
      const recovering = racer.deflection ? 1 : Math.max(obstacleDrive, racer.contactCooldown / p.collision.cooldown);
      const recovery = lerp(1, performance.recovery, recovering);
      drive *= performance.acceleration * recovery;
    }
    let acceleration = drive + (grounded ? grade * p.acceleration.gravityAlongRoad - p.drag.rolling : 0)
      - aero * racer.speed ** 2 - turningDrag
      + (racer.boost > 0 ? p.acceleration.boost : 0);
    // Existing pad and near-miss thrust keep their own speed rules.
    const boosterDriving = racer.speedBooster > 0 && racer.boost === 0 && racer.speed <= boardMax;
    if (boosterDriving && grounded && racer.contactCooldown === 0 && racer.landTimer === 0
      && racer.speed < turnLimit) {
      const boostedTarget = Math.min(boardMax, turnLimit, this.maxRaceSpeed ?? Infinity);
      const assist = Math.min(POWER_UPS.speedBooster.acceleration, (boostedTarget - racer.speed) / dt);
      acceleration = Math.max(acceleration, assist - turningDrag);
    }
    if (braking) {
      const maxBrake = racer.braking === "slide" ? p.brake.slide : p.brake.foot;
      const deceleration = Math.min(maxBrake, turnError * p.turning.brakeResponse);
      acceleration = Math.min(acceleration, -deceleration);
    }
    // Let temporary excess speed bleed off through the governor and drag when a bonus ends.
    const speedLimit = boosterDriving ? boardMax
      : racer.boost > 0 ? trackBoostLimit : Math.min(trackBoostLimit, Math.max(normalLimit, racer.speed));
    racer.speed = clamp(racer.speed + acceleration * dt, 0, Math.min(speedLimit, this.maxRaceSpeed ?? Infinity));
  }

  private travelVelocity(racer: Racer): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(racer.heading) * racer.speed, 0, Math.cos(racer.heading) * racer.speed)
      .add(racer.drift);
  }

  private updateElevation(racer: Racer, previous: number, lateral: number, dt: number, allowRamp: boolean): void {
    const course = this.course;
    const ramp = allowRamp && racer.speed > PHYSICS.ramp.minSpeed
      ? course.ramps.find(candidate => previous <= candidate.end && racer.s > candidate.end) : undefined;
    if (ramp) {
      const fraction = (ramp.end - previous) / (racer.s - previous);
      const takeoffLat = lerp(lateral, racer.lat, fraction);
      const lip = course.rampSurface(ramp, ramp.end, takeoffLat);
      if (lip > 0) {
        racer.air = racer.rampAir = true;
        racer.tuck = false;
        racer.braking = "none";
        racer.jumpTimer = PHYSICS.jump.animationSeconds;
        racer.y = course.groundHeight(ramp.end, takeoffLat);
        racer.vy = course.launchImpulse(ramp, takeoffLat, racer.speed);
        // Presentation clock only. Reserve the descent below the lip's road
        // elevation for landing preparation on the existing downhill ramps.
        racer.flightTime = 0;
        racer.takeoffLat = takeoffLat;
        const v = racer.vy - PHYSICS.gravity * PHYSICS.step / 2;
        racer.flightBudget = (v + Math.sqrt(v * v + 2 * PHYSICS.gravity * lip)) / PHYSICS.gravity;
        racer.connectedRamp = ramp;
        racer.stuntBudget = 0;
        if (ramp.advanced) {
          // The ramp supplies a departure deflection relative to the rider's incoming heading.
          racer.heading += ramp.advanced.direction;
          racer.stuntBudget = course.stuntAirtime(ramp, takeoffLat, racer.heading, racer.speed, racer.vy);
          if (racer.stuntBudget > 0) racer.flightBudget = racer.stuntBudget;
        }
        dt *= 1 - fraction;
      }
    }
    const ground = course.groundHeight(racer.s, racer.lat);
    if (racer.air) {
      racer.flightTime += dt;
      racer.vy -= PHYSICS.gravity * dt;
      racer.y += racer.vy * dt;
      if (racer.y > ground || racer.vy > 0) return;
      this.land(racer, -racer.vy);
    }
    racer.y = ground;
  }

  private land(racer: Racer, impact: number): void {
    const jump = PHYSICS.jump;
    racer.landingImpact = clamp(impact / jump.landingImpactSpeed, 0, 1);
    const loss = lerp(...jump.landingLoss, racer.landingImpact);
    racer.speed *= 1 - loss / racer.performance.landingControl;
    racer.air = racer.rampAir = false;
    racer.connectedRamp = undefined;
    racer.stuntBudget = 0;
    racer.vy = 0;
    racer.landTimer = jump.landSeconds;
    this.events.push({ type: "land", id: racer.id });
  }

  pushPhase(racer: Racer): number {
    if (racer.push <= 0) return -1;
    return (racer.kicks - racer.push / racer.pushPeriod) % 1;
  }

  private resolveRiderCollisions(dt: number): void {
    const c = PHYSICS.collision;
    const diameter = c.riderRadius * 2;
    // Iterate the small contact set so that separating one pair does not leave another pair overlapped.
    for (let pass = 0; pass < c.riderSolverPasses; pass++) {
      let corrected = false;
      for (let i = 0; i < this.racers.length; i++) {
        const a = this.racers[i];
        for (let j = i + 1; j < this.racers.length; j++) {
          const b = this.racers[j];
          if (a.gapFlight && b.gapFlight && a.gapFlight.gap === b.gapFlight.gap) {
            if (pass === 0) this.resolveFlightContact(a, b, this.stepStart[i].airPosition, this.stepStart[j].airPosition);
            continue;
          }
          if (a.finished || b.finished || a.crashed || b.crashed || a.gapFlight || b.gapFlight
            || this.stepStart[i].airPosition || this.stepStart[j].airPosition) {
            a.riderContacts.delete(b.id);
            continue;
          }
          const ds = a.s - b.s;
          const dl = a.lat - b.lat;
          const separation = Math.hypot(ds, dl);
          if (pass > 0 && separation >= diameter) continue;
          const startA = this.stepStart[i], startB = this.stepStart[j];
          if (separation > diameter && Math.hypot(startA.s - startB.s, startA.lat - startB.lat)
            > diameter + Math.hypot(ds - (startA.s - startB.s), dl - (startA.lat - startB.lat))) continue;
          const dy = this.movementHeight(a, a.s, a.lat, dt) - this.movementHeight(b, b.s, b.lat, dt);
          const normal = pass === 0 ? sweptRiderNormal(startA, startB, ds, dl, dy, diameter) : undefined;
          if (!normal && (separation >= diameter || Math.abs(dy) > c.airSeparation)) continue;
          const ns = normal?.s ?? (separation > 1e-8 ? ds / separation : 0);
          const nl = normal?.lat ?? (separation > 1e-8 ? dl / separation : 1);
          const overlap = diameter - (ds * ns + dl * nl);
          if (overlap <= 1e-7) continue;
          if (!a.riderContacts.has(b.id)) {
            a.riderContacts.add(b.id);
            const side = nl >= 0 ? 1 : -1;
            this.riderContact(a, side);
            this.riderContact(b, -side);
          }
          // Resolve only the inward component. A fence or obstacle can transfer correction to the other rider.
          const movedA = this.separateRider(a, ns, nl, overlap / 2, dt);
          const movedB = this.separateRider(b, -ns, -nl, overlap - movedA, dt);
          const remaining = overlap - movedA - movedB;
          const extra = remaining > 1e-7 ? this.separateRider(a, ns, nl, remaining, dt) : 0;
          corrected ||= movedA + movedB + extra > 1e-7;
        }
      }
      if (!corrected) break;
    }
    for (let i = 0; i < this.racers.length; i++) {
      const a = this.racers[i];
      for (let j = i + 1; j < this.racers.length; j++) {
        const b = this.racers[j];
        if (a.gapFlight || b.gapFlight) continue;
        if (Math.hypot(a.s - b.s, a.lat - b.lat) > diameter + c.riderRelease
          || Math.abs(a.y - b.y) > c.airSeparation + c.riderRelease) a.riderContacts.delete(b.id);
      }
    }
  }

  private resolveFlightContact(a: Racer, b: Racer, previousA?: THREE.Vector3, previousB?: THREE.Vector3): void {
    const first = a.gapFlight!, second = b.gapFlight!;
    const delta = first.position.clone().sub(second.position);
    const c = PHYSICS.collision;
    const diameter = c.riderRadius * 2;
    const distance = Math.hypot(delta.x, delta.z);
    const station = ({ x, y, z }: THREE.Vector3) => ({ s: z, lat: x, y });
    const swept = previousA && previousB
      ? sweptRiderNormal(station(previousA), station(previousB), delta.z, delta.x, delta.y, diameter) : undefined;
    const normal = swept ? new THREE.Vector3(swept.lat, 0, swept.s)
      : distance < diameter && Math.abs(delta.y) <= c.airSeparation
        ? new THREE.Vector3(delta.x, 0, delta.z).normalize() : undefined;
    if (!normal) {
      if (distance > diameter + c.riderRelease || Math.abs(delta.y) > c.airSeparation + c.riderRelease) a.riderContacts.delete(b.id);
      return;
    }
    if (normal.lengthSq() === 0) normal.copy(first.gap.takeoff.normal);
    const correction = Math.max(0, diameter - delta.dot(normal)) / 2;
    first.position.addScaledVector(normal, correction);
    second.position.addScaledVector(normal, -correction);
    this.updateFlightProgress(a, first);
    this.updateFlightProgress(b, second);
    if (a.riderContacts.has(b.id)) return;
    a.riderContacts.add(b.id);
    const side = normal.dot(first.gap.takeoff.normal) >= 0 ? 1 : -1;
    this.flightContact(a, first, side, normal);
    this.flightContact(b, second, -side, normal.clone().negate());
  }

  private flightContact(racer: Racer, flight: GapFlight, side: number, normal: THREE.Vector3): void {
    const speed = racer.speed;
    this.riderContact(racer, side);
    const ratio = racer.speed / Math.max(speed, 1e-6);
    flight.velocity.x *= ratio;
    flight.velocity.z *= ratio;
    flight.velocity.addScaledVector(normal, PHYSICS.collision.lateralBump / racer.performance.stability);
    racer.speed = Math.hypot(flight.velocity.x, flight.velocity.z);
  }

  private separateRider(racer: Racer, ds: number, dl: number, amount: number, dt: number): number {
    if (amount <= 1e-7) return 0;
    const course = this.course;
    const from = this.movementPoint(racer, racer.s, racer.lat, dt);
    const clear = (distance: number) => {
      const s = racer.s + ds * distance;
      const lat = racer.lat + dl * distance;
      // A correction may trim progress, but cannot push a rider across the finish line.
      if (s < 0 || s > course.length || (racer.s < course.finishS && s >= course.finishS)
        || course.gapAt(s)
        || Math.abs(lat) > course.fenceLimitAt(s, racer.heading, lat < 0 ? -1 : 1)) return false;
      const to = course.worldPosition(s, lat);
      if (course.sweepFence(racer.s, s, from, to.x - from.x, to.z - from.z, racer.heading, lat < 0 ? -1 : 1) <= 1) {
        return false;
      }
      to.y = this.movementHeight(racer, s, lat, dt);
      return course.obstacles.every(obstacle => !sweepObstacle(obstacle, from, to, 0, racer.heading)
        || (withinObstacle(obstacle, from, 0, racer.heading) && !withinObstacle(obstacle, to, 0, racer.heading)));
    };
    let distance = amount;
    if (!clear(amount)) {
      let blocked = amount;
      distance = 0;
      for (let i = 0; i < 10; i++) {
        const mid = (distance + blocked) / 2;
        if (clear(mid)) distance = mid;
        else blocked = mid;
      }
    }
    racer.s += ds * distance;
    racer.lat += dl * distance;
    return distance;
  }

  private movementHeight(racer: Racer, s: number, lat: number, dt = 0): number {
    return racer.air ? racer.y + (racer.vy - PHYSICS.gravity * dt) * dt : this.course.groundHeight(s, lat);
  }

  private movementPoint(racer: Racer, s: number, lat: number, dt = 0): THREE.Vector3 {
    const point = this.course.worldPosition(s, lat);
    point.y = this.movementHeight(racer, s, lat, dt);
    return point;
  }

  private checkHazards(
    racer: Racer, previous: number, lateral: number, previousHeading: number, from: THREE.Vector3, to: THREE.Vector3, dt: number,
  ): void {
    const c = PHYSICS.collision;
    const course = this.course;
    if (Math.abs(lateral) > course.fenceLimitAt(previous) + c.fallOutMargin) {
      racer.s = previous;
      racer.lat = lateral;
      this.recover(racer, true);
      return;
    }

    to.y = this.movementHeight(racer, racer.s, racer.lat, dt);
    for (const obstacle of racer.obstacleContacts) {
      if (!racer.deflection && !withinObstacle(obstacle, from, c.contactRelease, previousHeading)) racer.obstacleContacts.delete(obstacle);
    }

    let first: { obstacle: Obstacle; hit: ObstacleHit } | undefined;
    const nearby: Obstacle[] = [];
    for (const obstacle of course.obstacles) {
      if (previous < obstacle.s && racer.s >= obstacle.s) nearby.push(obstacle);
      const hit = sweepObstacle(obstacle, from, to, 0, previousHeading, racer.heading);
      if (hit && (!first || hit.fraction < first.hit.fraction)) first = { obstacle, hit };
    }
    const fenceFraction = Math.min(
      this.fenceImpact(previous, lateral, previousHeading, racer, from, to, -1),
      this.fenceImpact(previous, lateral, previousHeading, racer, from, to, 1),
    );
    if (first && first.hit.fraction <= fenceFraction) {
      this.resolveContact(racer, first.obstacle, first.hit, previous, previousHeading, from, to);
    } else if (fenceFraction !== Infinity) {
      this.resolveContact(racer, undefined, { fraction: fenceFraction },
        previous, previousHeading, from, to);
    }

    const deflection = racer.deflection;
    const fenceSide = racer.lat < 0 ? -1 : 1;
    const inward = !racer.fenceContact || fenceSide * Math.sin(racer.heading - this.roadHeading(racer.s)) <= 0;
    if (deflection && Math.abs(racer.lat - deflection.lat) < 0.01 && inward) {
      racer.deflection = undefined;
    }
    if (racer.fenceContact && !racer.deflection
      && Math.abs(racer.lat) < course.fenceLimitAt(racer.s, racer.heading, fenceSide) - c.contactRelease) racer.fenceContact = false;
    for (const obstacle of nearby) {
      const gap = Math.abs(racer.lat - obstacle.lat) - obstacle.halfWidth - c.riderHalfWidth;
      const pickup = PHYSICS.pickups;
      if (previous >= obstacle.s || racer.s < obstacle.s || gap <= 0 || gap >= pickup.nearMissWidth
        || racer.speed < pickup.nearMissMinSpeed || racer.nearMisses.has(obstacle)
        || to.y > obstacle.position.y + obstacle.height) continue;
      racer.nearMisses.add(obstacle);
      racer.nearMiss = pickup.nearMissSeconds;
      racer.boost = Math.max(racer.boost, racer.nearMiss);
      this.events.push({ type: "nearMiss", id: racer.id });
    }
  }

  private fenceImpact(
    previous: number, lateral: number, heading: number, racer: Racer, from: THREE.Vector3, to: THREE.Vector3, side: number,
  ): number {
    const course = this.course;
    const c = PHYSICS.collision;
    if (Math.max(side * lateral, side * racer.lat) <= 0) return Infinity;
    const reach = 2 * Math.hypot(c.fenceHalfLength, c.fenceHalfWidth);
    let narrowest = Math.min(course.fenceInnerEdge(previous), course.fenceInnerEdge(racer.s));
    for (let i = course.sampleIndex(Math.max(0, Math.min(previous, racer.s) - reach)) + 1;
      course.samples[i]?.s < Math.max(previous, racer.s) + reach; i++) {
      narrowest = Math.min(narrowest, course.fenceInnerEdge(course.samples[i].s));
    }
    if (Math.max(Math.abs(lateral), Math.abs(racer.lat)) + reach < narrowest) {
      return Infinity;
    }
    const outside = (fraction: number) => {
      const { s, lat } = fraction === 0 ? { s: previous, lat: lateral } : fraction === 1 ? racer
        : course.projectPosition(lerp(previous, racer.s, fraction), from.clone().lerp(to, fraction));
      return side * lat > course.fenceLimitAt(s, lerp(heading, racer.heading, fraction), side);
    };
    const mid = outside(0.5);
    if (!mid && !outside(1)) {
      // A grazing path can cross a fence vertex between two clear samples.
      return course.sweepFence(previous, racer.s, from, to.x - from.x, to.z - from.z,
        lerp(heading, racer.heading, 0.5), side);
    }
    if (outside(0)) return 0;
    let low = mid ? 0 : 0.5;
    let high = mid ? 0.5 : 1;
    for (let i = 0; i < 9; i++) {
      const t = (low + high) / 2;
      if (outside(t)) high = t;
      else low = t;
    }
    return low;
  }

  private roadHeading(s: number): number {
    const { normal } = this.course.sample(s);
    return Math.atan2(-normal.z, normal.x);
  }

  private deflectedPosition(racer: Racer, deflection: Deflection, movement: THREE.Vector3, dt: number): THREE.Vector3 {
    const c = PHYSICS.collision;
    const { normal } = this.course.sample(racer.s);
    const heading = Math.atan2(-normal.z, normal.x)
      - (racer.fenceContact ? Math.sign(racer.lat) * c.fenceExitAngle : 0);
    const turn = heading - racer.heading;
    const alignedHeading = racer.heading + damp(0, Math.atan2(Math.sin(turn), Math.cos(turn)), c.deflectionResponse, dt);

    if (racer.s > deflection.s + 0.01 && deflection.retreating) {
      return this.movementPoint(racer, Math.max(deflection.s, racer.s - c.deflectionSpeed * dt), racer.lat, dt);
    }
    const offset = deflection.lat - racer.lat;
    const lateralSpeed = clamp(offset * c.deflectionResponse, -c.deflectionSpeed, c.deflectionSpeed);
    deflection.lateralSpeed = damp(deflection.lateralSpeed, lateralSpeed, c.deflectionResponse, dt);
    const lateralStep = Math.min(Math.abs(offset), Math.abs(deflection.lateralSpeed) * dt) * Math.sign(offset);
    const forwardStep = deflection.retreating ? 0 : Math.max(0, movement.z * normal.x - movement.x * normal.z);
    const targetLat = racer.lat + lateralStep;
    const targetS = racer.s + forwardStep;
    const sideSign = targetLat < 0 ? -1 : 1;
    // Turning a broadside board can briefly extend its outer corner into the rail.
    // Keep moving inward and wait for that corner to clear before rotating farther.
    const canAlign = !racer.fenceContact || Math.abs(targetLat) <= this.course.fenceLimitAt(targetS, alignedHeading, sideSign);
    const target = this.movementPoint(racer, targetS, targetLat, dt);
    const start = this.movementPoint(racer, racer.s, racer.lat);
    const side = this.movementPoint(racer, racer.s, targetLat, dt);
    const blocked = (point: THREE.Vector3, heading: number) => this.course.obstacles.some(obstacle =>
      sweepObstacle(obstacle, start, point, 0, racer.heading, heading) !== null);
    const exitHeading = canAlign && !blocked(side, alignedHeading) ? alignedHeading : racer.heading;
    if (racer.fenceContact && Math.abs(targetLat) < Math.abs(racer.lat)
      && Math.abs(targetLat) > this.course.fenceLimitAt(targetS, racer.heading, sideSign)
      && !blocked(side, exitHeading)) {
      racer.heading = exitHeading;
      return side;
    }
    // Preserve the lateral step when the diagonal still points into the face.
    // Test both paths at the same height as the actual board, including bank and ramp lift.
    if (!blocked(target, exitHeading)) {
      racer.heading = exitHeading;
      return target;
    }
    if (!blocked(side, exitHeading)) {
      racer.heading = exitHeading;
      return side;
    }
    // Forward travel can consume the room for the original exit. Replan
    // from the safe pose so the rider can back out of a closed pocket.
    racer.deflection = this.planDeflection(racer);
    return start;
  }

  private planDeflection(racer: Racer): Deflection | undefined {
    const c = PHYSICS.collision;
    const course = this.course;
    const aheadS = racer.s + c.deflectionLookAhead;
    const currentLimit = racer.fenceContact ? course.narrowingFenceLimit(racer.s) : course.fenceLimitAt(racer.s);
    const limit = Math.min(currentLimit, course.fenceLimitAt(aheadS)) - c.contactRelease;
    const roadLimit = racer.fenceContact && course.sections.length
      ? Math.min(course.halfWidth(racer.s), course.halfWidth(aheadS)) - c.riderHalfWidth - c.contactRelease : limit;
    const nearby = course.obstacles.filter((obstacle) =>
      Math.abs(obstacle.s - racer.s) <= c.deflectionRetreat + c.deflectionLookAhead
        + obstacle.halfLength + c.riderHalfLength);
    const position = (s: number, lat: number) => this.movementPoint(racer, s, lat);
    const blocked = (from: THREE.Vector3, to: THREE.Vector3, clearance = 0, fromHeading = racer.heading, toHeading = fromHeading) =>
      nearby.some((obstacle) => sweepObstacle(obstacle, from, to, clearance, fromHeading, toHeading) !== null);
    const start = position(racer.s, racer.lat);
    // Try both sides at the contact point before looking back for a clear lateral path.
    for (let retreat = 0; retreat <= c.deflectionRetreat && retreat <= racer.s; retreat += c.deflectionLaneStep) {
      const s = racer.s - retreat;
      const from = position(s, racer.lat);
      if (retreat > 0 && blocked(start, from)) break;
      for (let offset = c.contactRelease; offset <= 2 * course.fenceLimitAt(s); offset += c.deflectionLaneStep) {
        for (const side of [-1, 1]) {
          const lat = racer.lat + side * offset;
          if (Math.abs(lat) > Math.min(roadLimit, limit, course.fenceLimitAt(s) - c.contactRelease)) continue;
          const lane = position(s, lat);
          if (blocked(from, lane)) continue;
          const ahead = position(aheadS, lat);
          if (blocked(lane, ahead, c.contactRelease / 2, racer.heading, this.roadHeading(aheadS))) continue;
          return { s, lat, lateralSpeed: 0, retreating: retreat > 0 };
        }
      }
    }
  }

  private resolveContact(
    racer: Racer, obstacle: Obstacle | undefined, hit: ObstacleHit | { fraction: number }, previous: number, previousHeading: number,
    from: THREE.Vector3, to: THREE.Vector3,
  ): void {
    const course = this.course;
    const continuing = Boolean(racer.deflection);
    // Keep clearance along the entry normal, including a glancing approach.
    const closing = "closing" in hit ? hit.closing : 0;
    const fraction = closing > 0 ? Math.max(0, hit.fraction - PHYSICS.collision.skin / closing) : hit.fraction;
    const atContact = from.clone().lerp(to, fraction);
    if ("separation" in hit && (hit.fraction === 0 || hit.fromAbove)) atContact.add(hit.separation);
    racer.s = lerp(previous, racer.s, fraction);
    racer.heading = lerp(previousHeading, racer.heading, fraction);
    this.projectPosition(racer, atContact);
    const leftLimit = course.fenceLimitAt(racer.s, racer.heading, -1);
    const rightLimit = course.fenceLimitAt(racer.s, racer.heading, 1);
    racer.lat = clamp(racer.lat, -leftLimit, rightLimit);
    if (obstacle && withinObstacle(obstacle, this.movementPoint(racer, racer.s, racer.lat), 0, racer.heading)) {
      const aligned = this.roadHeading(racer.s);
      const position = this.movementPoint(racer, racer.s, racer.lat);
      const side = racer.lat < 0 ? -1 : 1;
      // An overlapping board can be pinned between the rail and the obstacle.
      // Use the clear aligned pose when the minimum separation reaches the rail.
      if (Math.abs(racer.lat) <= course.fenceLimitAt(racer.s, aligned, side)
        && !withinObstacle(obstacle, position, 0, aligned)) racer.heading = aligned;
    }

    const firstContact = obstacle ? !racer.obstacleContacts.has(obstacle) : !racer.fenceContact;
    if (obstacle) {
      racer.obstacleContacts.add(obstacle);
      racer.nearMisses.add(obstacle);
    } else {
      racer.fenceContact = true;
    }
    if (firstContact) {
      racer.speed *= 1 - PHYSICS.collision.obstacleSpeedLoss;
      racer.obstacleDriveTime = PHYSICS.collision.obstacleDriveSeconds;
      racer.drift.set(0, 0, 0);
      this.events.push({ type: "bump", id: racer.id, source: obstacle ? "obstacle" : "boundary" });
    }
    if (!continuing || firstContact) racer.deflection = this.planDeflection(racer);
  }


  private projectPosition(racer: Racer, point: THREE.Vector3): void {
    const projected = this.course.projectPosition(racer.s, point);
    racer.s = projected.s;
    racer.lat = projected.lat;
  }

  private riderContact(racer: Racer, side: number): void {
    const c = PHYSICS.collision;
    racer.contactCooldown = c.cooldown;
    racer.impactLean = -side * c.bumpLean;
    racer.speed *= 1 - Math.min(1, c.riderLoss / racer.performance.stability);
    racer.drift.addScaledVector(this.course.sample(racer.s).normal, side * c.lateralBump / racer.performance.stability);
    this.events.push({ type: "bump", id: racer.id, source: "rider" });
  }

  private remount(racer: Racer): void {
    const c = PHYSICS.collision;
    const preferred = racer.recoveryOffRoad ? 0 : racer.lat;
    const limit = this.course.halfWidth(racer.s) - PHYSICS.ai.edgeMargin;
    const { normal } = this.course.sample(racer.s);
    const forward = new THREE.Vector3(-normal.z, 0, normal.x);
    let laneChoice: number | undefined;
    let nearestClear = Infinity;
    const laneCount = Math.floor(limit / PHYSICS.ai.laneStep);
    for (let i = -laneCount; i <= laneCount; i++) {
      const lane = i * PHYSICS.ai.laneStep;
      const distance = Math.abs(lane - preferred);
      if (distance >= nearestClear) continue;
      const from = this.course.worldPosition(racer.s, lane);
      const blocked = this.course.obstacles.some((obstacle) => {
        const reach = 2 * (obstacle.halfLength + c.riderHalfLength + c.remountClearance);
        if (Math.abs(obstacle.s - racer.s) > reach) return false;
        // Check the heading used on restart through the contacted obstacle's full depth.
        const clearance = racer.obstacleContacts.has(obstacle)
          ? Math.max(c.remountClearance, obstacle.s - racer.s + reach / 2) : c.remountClearance;
        const to = from.clone().addScaledVector(forward, clearance);
        to.y = this.course.groundHeight(racer.s + clearance, lane);
        return withinObstacle(obstacle, from, c.remountClearance) || sweepObstacle(obstacle, from, to) !== null;
      });
      if (blocked || this.racers.some((other) => other !== racer && !other.finished && (!other.crashed || other.remounting)
        && Math.abs(other.s - racer.s) < c.remountRiderGap && Math.abs(other.lat - lane) < c.riderRadius * 2)) continue;
      nearestClear = distance;
      laneChoice = lane;
    }
    if (laneChoice === undefined) {
      racer.recovery = c.remountSeconds;
      return;
    }
    racer.remounting = true;
    racer.lat = laneChoice;
    racer.y = this.course.groundHeight(racer.s, racer.lat);
    this.alignForStart(racer);
    racer.steer = 0;
    racer.fenceContact = false;
    racer.obstacleContacts.clear();
    racer.riderContacts.clear();
    racer.contactCooldown = 0;
    racer.obstacleDriveTime = 0;
  }

  private checkPickups(racer: Racer, dt: number): void {
    for (const pad of this.course.boosts) {
      if (racer.gapFlight) break;
      if (Math.abs(racer.s - pad.s) >= pad.halfLength || Math.abs(racer.lat - pad.lat) >= pad.halfWidth) continue;
      if (racer.pad !== pad) {
        racer.pad = pad;
        racer.boost = PHYSICS.pickups.boostSeconds;
        this.events.push({ type: "boost", id: racer.id });
      }
      break;
    }
    if (!racer.isPlayer) return;
    const settings = POWER_UPS.magnet;
    const target = racer.gapFlight ? this.pickupTarget.copy(racer.gapFlight.position)
      : this.course.worldPosition(racer.s, racer.lat, 0, this.pickupTarget);
    target.y = racer.y + COLLECTIBLES.pickupTargetHeight;
    const localRadius = Math.max(settings.pickupRadius, PHYSICS.pickups.coinRadius);
    const queryRadius = racer.magnet > 0 ? Math.max(localRadius, settings.attractionRadius) : localRadius;
    this.course.nearbyPickupCells(target, queryRadius, this.pickupCells);
    for (const cell of this.pickupCells) {
      for (const pickup of cell.magnets) {
        if (pickup.taken || (pickup.airborne && !racer.air)
          || pickup.position.distanceToSquared(target) >= settings.pickupRadius ** 2) continue;
        pickup.taken = true;
        if (racer.magnet > 0 && settings.repeat === "ignore") continue;
        racer.magnet = settings.duration + (settings.repeat === "extend" ? racer.magnet : 0);
        this.events.push({ type: "magnet", id: racer.id });
      }
    }
    if (racer.magnet > 0 && settings.attractionRadius > queryRadius) {
      this.course.nearbyPickupCells(target, settings.attractionRadius, this.pickupCells);
    }
    for (const cell of this.pickupCells) {
      for (const coin of cell.coins) {
        if (coin.taken || coin.attraction) continue;
        const distanceSquared = coin.position.distanceToSquared(target);
        if (distanceSquared <= PHYSICS.pickups.coinRadius ** 2 && (!coin.airborne || racer.air)) {
          this.claimCoin(racer, coin, coin.position, false);
        } else if (racer.magnet > 0 && distanceSquared < settings.attractionRadius ** 2) {
          const rightX = Math.cos(racer.heading);
          const rightZ = -Math.sin(racer.heading);
          coin.attraction = {
            origin: coin.position, position: coin.position.clone(), initialDistance: Math.max(0.001, Math.sqrt(distanceSquared)),
            progress: 0, side: (coin.position.x - target.x) * rightX + (coin.position.z - target.z) * rightZ < 0 ? -1 : 1,
            rightX, rightZ,
          };
          this.attractedCoins.push(coin);
        }
      }
    }
    const travel = settings.attractionSpeed * dt;
    for (let i = this.attractedCoins.length - 1; i >= 0; i--) {
      const coin = this.attractedCoins[i];
      const flight = coin.attraction!;
      const distance = flight.position.distanceTo(target);
      if (distance > travel) {
        flight.position.lerp(target, travel / distance);
        flight.progress = Math.max(flight.progress, 1 - (distance - travel) / flight.initialDistance);
        continue;
      }
      this.claimCoin(racer, coin, target.clone(), true);
      this.attractedCoins[i] = this.attractedCoins[this.attractedCoins.length - 1];
      this.attractedCoins.pop();
    }
  }

  private claimCoin(racer: Racer, coin: CoinPickup, position: THREE.Vector3, attracted: boolean): void {
    coin.taken = true;
    coin.attraction = undefined;
    this.coins++;
    this.events.push({ type: "coin", id: racer.id, position, attracted, airborne: coin.airborne });
  }

  private coast(racer: Racer, dt: number): void {
    racer.finishElapsed += dt;
    racer.jumpTimer = Math.max(0, racer.jumpTimer - dt);
    racer.landTimer = Math.max(0, racer.landTimer - dt);
    racer.steer = damp(racer.steer, 0, PHYSICS.steeringResponse, dt);
    racer.tuckAmount = damp(racer.tuckAmount, 0, PHYSICS.tuckResponse, dt);
    racer.boost = Math.max(0, racer.boost - dt);
    const previous = racer.s;
    const lateral = racer.lat;
    if (racer.coastRate > 0 && racer.speed > PHYSICS.finish.stopSpeed) {
      const speed = damp(racer.speed, 0, racer.coastRate, dt);
      const distance = (racer.speed - speed) / racer.coastRate;
      const previousHeading = racer.heading;
      const from = this.movementPoint(racer, previous, lateral);
      const movement = new THREE.Vector3(Math.sin(racer.heading) * distance, 0, Math.cos(racer.heading) * distance);
      const to = racer.deflection
        ? this.deflectedPosition(racer, racer.deflection, movement, dt) : from.clone().add(movement);
      racer.speed = speed;
      this.projectPosition(racer, to);
      this.checkHazards(racer, previous, lateral, previousHeading, from, to, dt);
    } else {
      racer.speed = 0;
    }
    this.updateElevation(racer, previous, lateral, dt, false);
  }
}

function sweptRiderNormal(
  a: RiderStation, b: RiderStation, endS: number, endLat: number, endY: number, diameter: number,
): { s: number; lat: number } | undefined {
  const s = a.s - b.s, lat = a.lat - b.lat, y = a.y - b.y;
  const ds = endS - s, dl = endLat - lat, dy = endY - y;
  const speedSquared = ds * ds + dl * dl;
  const offset = s * s + lat * lat - diameter * diameter;
  if (speedSquared < 1e-12 || (offset > 0 && s * ds + lat * dl >= 0)) return;
  const dot = s * ds + lat * dl;
  const discriminant = dot * dot - speedSquared * offset;
  if (discriminant < 0) return;
  const root = Math.sqrt(discriminant);
  let entry = Math.max(0, (-dot - root) / speedSquared);
  let exit = Math.min(1, (-dot + root) / speedSquared);
  const height = PHYSICS.collision.airSeparation;
  if (Math.abs(dy) < 1e-9) {
    if (Math.abs(y) > height) return;
  } else {
    const low = (-height - y) / dy, high = (height - y) / dy;
    entry = Math.max(entry, Math.min(low, high));
    exit = Math.min(exit, Math.max(low, high));
  }
  if (entry > exit) return;
  const hitS = s + ds * entry, hitLat = lat + dl * entry;
  const distance = Math.hypot(hitS, hitLat);
  if (distance > 1e-8) return { s: hitS / distance, lat: hitLat / distance };
}

function compareRacers(a: Racer, b: Racer): number {
  if (a.finished && b.finished) return a.finishTime - b.finishTime || a.grid - b.grid;
  if (a.finished !== b.finished) return a.finished ? -1 : 1;
  return b.s - a.s || a.grid - b.grid;
}

function makeRacer(entry: RacerEntry, grid: number, seed = 811, commonLaunch = false) {
  const profile = RIVAL_PROFILES[entry.personality];
  const performance = resolveBoardPerformance(entry);
  // Pads and near misses keep the stock board's speed allowance above its normal cap.
  const trackBoostHeadroom = Math.max(PHYSICS.speed.minimumTrackBoostHeadroom, PHYSICS.speed.maximum - SKATEBOARDS[entry.board].base.maxNormalSpeed);
  const standardLaunch = entry.isPlayer || commonLaunch;
  const pushPeriod = PHYSICS.launch.period * (standardLaunch ? 1 : profile.launchPeriod);
  const kicks = standardLaunch ? 3 : profile.kicks;
  return {
    id: entry.id, name: entry.name, isPlayer: entry.isPlayer, character: entry.character, grid, board: entry.board, performance, trackBoostHeadroom,
    s: entry.start[0], lat: entry.start[1], heading: 0, drift: new THREE.Vector3(), speed: 0, y: 0, vy: 0,
    air: false, rampAir: false, steer: 0, tuck: false, tuckAmount: 0, braking: "none" as Braking,
    crashed: false, fenceContact: false, riderContacts: new Set<RacerId>(), recovery: 0, remounting: false, recoveryOffRoad: false,
    contactCooldown: 0, impactLean: 0, obstacleDriveTime: 0,
    finished: false, finishLocked: false, finishTime: 0, finishElapsed: 0, coastRate: 0, place: grid + 1,
    boost: 0, speedBooster: 0, magnet: 0, nearMiss: 0, drafting: false, pad: null as RaceCourse["boosts"][number] | null,
    push: kicks * pushPeriod, kicks, pushPeriod, pushCooldown: kicks * pushPeriod + PHYSICS.riding.pushCooldown,
    landTimer: 0, jumpTimer: 0, landingImpact: 0,
    flightTime: 0, flightBudget: 0, takeoffLat: 0,
    connectedRamp: undefined as ConnectedRamp | undefined, stuntBudget: 0,
    nextGap: 0, gapFlight: undefined as GapFlight | undefined, gapStep: undefined as number | undefined,
    lineBias: entry.lineBias, profile, random: mulberry32(seed + grid), nextDecision: 0, mistakeUntil: 0,
    driving: entry.driving, nextPlan: 0, aimBias: 0, targetLane: 0, paceTarget: Infinity, steeringCommand: 0,
    obstacleContacts: new Set<Obstacle>(), nearMisses: new Set<Obstacle>(),
    deflection: undefined as Deflection | undefined,
  };
}

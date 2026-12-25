import * as THREE from "three";
import { clamp, damp, mulberry32 } from "../shared/math";
import type { Obstacle, RaceCourse } from "./course";
import type { InputState } from "./input";
import { RACE_ROSTER, type RacerId } from "../content/roster";
import { PHYSICS, RIVAL_PROFILES } from "../config/gameplay";

export type Racer = ReturnType<typeof makeRacer>;
type Braking = "none" | "foot" | "slide";
type Impact = "light" | "scrape" | "rider" | "direct";

export type RaceEvent =
  | { type: "boost" | "land" | "coin" | "crash" | "finish" | "nearMiss"; id: RacerId }
  | { type: "bump"; id: RacerId; impact: Impact };

export class RaceSim {
  readonly racers = RACE_ROSTER.map(makeRacer);
  time = 0;
  running = false;
  coins = 0;
  events: RaceEvent[] = [];
  private accumulated = 0;
  private jumpBuffer = 0;

  constructor(readonly course: RaceCourse) {
    this.reset();
  }

  reset(): void {
    this.time = this.accumulated = this.jumpBuffer = this.coins = 0;
    this.running = false;
    this.events.length = 0;
    for (const coin of this.course.coins) coin.taken = false;
    this.racers.forEach((racer, i) => {
      Object.assign(racer, makeRacer(RACE_ROSTER[i], i));
      racer.y = this.course.groundHeight(racer.s, racer.lat);
    });
    this.updatePlaces();
  }

  start(): void {
    this.running = true;
  }

  get player(): Racer {
    return this.racers[0];
  }

  placeOf(id: RacerId): number {
    return this.racers.find((racer) => racer.id === id)?.place ?? 0;
  }

  rank(): Racer[] {
    return [...this.racers].sort(compareRacers);
  }

  private updatePlaces(): void {
    for (const racer of this.racers) {
      if (racer.finished && racer.finishLocked) continue;
      racer.place = 1;
      for (const other of this.racers) {
        if (compareRacers(other, racer) < 0) racer.place++;
      }
    }
    for (const racer of this.racers) racer.finishLocked = racer.finished;
  }

  update(dt: number, input: InputState, autopilot: boolean): void {
    this.events.length = 0;
    if (!this.running) return;
    if (input.jump) this.jumpBuffer = PHYSICS.jump.buffer;
    this.accumulated += dt;
    const step = PHYSICS.step;
    while (this.accumulated + 1e-9 >= step) {
      this.accumulated -= step;
      this.time += step;
      for (const racer of this.racers) this.advance(racer, step, input, autopilot);
      this.resolveRiderCollisions();
      this.updatePlaces();
      this.jumpBuffer = Math.max(0, this.jumpBuffer - step);
    }
  }

  worldOf(racer: Racer): { position: THREE.Vector3; tangent: THREE.Vector3; normal: THREE.Vector3; yaw: number } {
    const sample = this.course.sample(racer.s);
    const position = sample.position.addScaledVector(sample.normal, racer.lat);
    position.y = racer.y;
    return { position, tangent: sample.tangent, normal: sample.normal, yaw: Math.atan2(sample.tangent.x, sample.tangent.z) };
  }

  recover(racer: Racer, offRoad = false): void {
    racer.crashed = true;
    racer.recoveryOffRoad = offRoad;
    racer.recovery = offRoad ? PHYSICS.collision.offRoadSeconds : PHYSICS.collision.recoverySeconds;
    racer.speed = racer.latVel = racer.vy = racer.boost = 0;
    racer.push = racer.tuckAmount = 0;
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
      if (racer.recovery <= 0) racer.crashed = racer.remounting = false;
      return;
    }

    racer.contactCooldown = Math.max(0, racer.contactCooldown - dt);
    racer.boost = Math.max(0, racer.boost - dt);
    racer.jumpTimer = Math.max(0, racer.jumpTimer - dt);
    racer.landTimer = Math.max(0, racer.landTimer - dt);
    racer.push = Math.max(0, racer.push - dt);
    racer.nearMiss = Math.max(0, racer.nearMiss - dt);

    if (racer.isPlayer && !autopilot) {
      this.drive(racer, dt, -input.steer, input.tuck, input.brake, this.jumpBuffer > 0);
    } else {
      this.driveAi(racer, dt);
    }

    const previous = racer.s;
    const lateral = racer.lat;
    this.integrate(racer, dt);
    this.checkHazards(racer, previous, lateral);
    if (racer.crashed) {
      // A fall before the line still requires a crossing after recovery.
      racer.s = Math.min(racer.s, this.course.finishS - 0.01);
      return;
    }
    this.checkPickups(racer);
    if (racer.s >= this.course.finishS && previous < this.course.finishS) {
      const fraction = (this.course.finishS - previous) / (racer.s - previous);
      racer.finished = true;
      racer.finishTime = this.time - dt * (1 - fraction);
      racer.coastRate = racer.speed / ((this.course.length - this.course.finishS) * PHYSICS.finish.coastFraction);
      racer.finishElapsed = dt * (1 - fraction);
      racer.tuck = racer.drafting = false;
      racer.braking = "none";
      this.events.push({ type: "finish", id: racer.id });
    }
  }

  private drive(racer: Racer, dt: number, steer: number, tuck: boolean, brake: boolean, jump: boolean): void {
    racer.steer = damp(racer.steer, steer, PHYSICS.steeringResponse, dt);
    racer.braking = "none";
    if (racer.push <= 0 && !racer.air) {
      if (brake) {
        racer.braking = Math.abs(racer.steer) >= PHYSICS.brake.slideSteer && racer.speed >= PHYSICS.brake.slideMinSpeed
          ? "slide" : "foot";
      } else if (jump && racer.jumpTimer <= 0) {
        racer.air = true;
        racer.vy = PHYSICS.jump.power;
        racer.jumpTimer = PHYSICS.jump.cooldown;
        if (racer.isPlayer) this.jumpBuffer = 0;
      }
    }
    racer.tuck = tuck && racer.braking === "none" && !racer.air && racer.push <= 0;
  }

  private driveAi(racer: Racer, dt: number): void {
    const a = PHYSICS.ai;
    const profile = racer.profile;
    if (this.time >= racer.nextDecision) {
      racer.mistakeUntil = racer.random() < profile.mistakeChance ? this.time + a.mistakeSeconds : 0;
      racer.willJump = racer.random() < profile.jumpChance;
      racer.nextDecision = this.time + THREE.MathUtils.lerp(...a.mistakeInterval, racer.random());
    }
    const turn = Math.abs(this.course.sample(racer.s).normal.dot(this.course.sample(racer.s + a.turnLookAhead).tangent));
    const mistake = this.time < racer.mistakeUntil;
    const target = this.chooseLane(racer, mistake);
    const steer = clamp((target - racer.lat) * a.steerGain - racer.latVel * a.steerDamping, -1, 1);
    const brake = !mistake && racer.speed > PHYSICS.speed.normal
      && (turn > profile.brakeTurn || (Math.abs(steer) > 0.8 && Math.abs(racer.lat) > this.course.definition.roadHalf - 1.4));
    const tuck = racer.speed > a.tuckMinSpeed && (mistake || (turn < profile.tuckTurn && Math.abs(steer) < 0.65));
    const jump = racer.willJump && this.course.obstacles.some((obstacle) => {
      const ahead = obstacle.s - racer.s;
      return obstacle.kind === "log" && ahead > 0 && ahead < racer.speed * a.jumpReachSeconds + obstacle.radius
        && Math.abs(obstacle.lat - racer.lat) < a.jumpWidth;
    });
    this.drive(racer, dt, steer, tuck, brake, jump);
  }

  private chooseLane(racer: Racer, mistake: boolean): number {
    const a = PHYSICS.ai;
    const limit = this.course.definition.roadHalf - a.edgeMargin;
    const preferred = Math.sin(racer.s * a.lineFrequency) * a.lineAmplitude + racer.lineBias;
    if (racer.push > 0) return racer.lat;
    const look = racer.speed * racer.profile.lookSeconds;
    let best = preferred;
    let bestCost = Infinity;
    for (let lane = -limit; lane <= limit; lane += a.laneStep) {
      let cost = Math.abs(lane - preferred) + Math.abs(lane - racer.lat) * 0.38;
      if (!mistake) {
        for (const obstacle of this.course.obstacles) {
          const ahead = obstacle.s - racer.s;
          if (ahead < -a.obstacleRange || ahead > look + a.obstacleRange) continue;
          const gap = obstacle.radius + PHYSICS.collision.riderRadius + racer.profile.clearance;
          if (Math.abs(lane - obstacle.lat) < gap) cost += a.obstacleWeight * (1 - Math.max(0, ahead) / (look + a.obstacleRange + 1));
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

  private integrate(racer: Racer, dt: number): void {
    const p = PHYSICS;
    const phase = this.pushPhase(racer);
    const grounded = !racer.air;
    racer.tuckAmount = damp(racer.tuckAmount, racer.tuck ? 1 : 0, p.tuckResponse, dt);
    racer.drafting = grounded && racer.braking === "none" && racer.speed >= p.draft.minSpeed && this.racers.some((other) => {
      const gap = other.s - racer.s;
      return other !== racer && !other.finished && !other.crashed && !other.air
        && gap >= p.draft.near && gap <= p.draft.far && Math.abs(other.lat - racer.lat) < p.draft.width;
    });

    const grade = this.course.roadHeight(racer.s - 0.5) - this.course.roadHeight(racer.s + 0.5)
      - this.course.rampGrade(racer.s, racer.lat);
    const target = THREE.MathUtils.lerp(p.speed.normal, p.speed.tuck, racer.tuckAmount)
      + (racer.drafting ? p.draft.speedBonus : 0);
    const aero = THREE.MathUtils.lerp(p.drag.upright, p.drag.tucked, racer.tuckAmount)
      * (racer.drafting ? p.draft.dragFactor : 1);
    const brake = racer.braking === "slide" ? p.brake.slide : racer.braking === "foot" ? p.brake.foot : 0;
    const governor = clamp((target - racer.speed) * p.acceleration.governor, -p.acceleration.drive, p.acceleration.drive);
    const kicking = phase >= p.launch.contactStart && phase <= p.launch.contactEnd;
    let drive = grounded ? governor : 0;
    if (phase >= 0) drive = p.launch.idleAcceleration + (kicking ? p.launch.acceleration : 0);
    if (brake > 0) drive = Math.min(drive, 0);
    const acceleration = drive + (grounded ? grade * p.acceleration.gravityAlongRoad - p.drag.rolling : 0)
      - aero * racer.speed ** 2 - (grounded ? Math.abs(racer.steer) * p.drag.steer : 0) - brake
      + (racer.boost > 0 ? p.acceleration.boost : 0);
    racer.speed = clamp(racer.speed + acceleration * dt, 0, p.speed.maximum);

    const grip = racer.air ? p.airGrip : racer.braking === "slide" ? p.slideGrip : p.groundGrip;
    const lateral = racer.air ? p.airLateralSpeed : p.groundLateralSpeed;
    const speedAuthority = clamp(racer.speed / p.turnSpeedReference, p.minimumSteering, 1);
    racer.latVel = damp(racer.latVel, racer.steer * lateral * speedAuthority, grip, dt);
    racer.lat += racer.latVel * dt;
    const previous = racer.s;
    racer.s += racer.speed * dt;
    this.updateElevation(racer, previous, dt, grounded);
  }

  private updateElevation(racer: Racer, previous: number, dt: number, allowRamp: boolean): void {
    const course = this.course;
    if (allowRamp && previous <= course.rampEnd && racer.s > course.rampEnd
      && course.onRamp(course.rampEnd, racer.lat) && racer.speed > PHYSICS.ramp.minSpeed) {
      const lip = course.rampLift(course.rampEnd, racer.lat);
      racer.air = true;
      racer.tuck = false;
      racer.rampAir = true;
      racer.y = course.groundHeight(course.rampEnd, racer.lat);
      racer.vy = Math.min(PHYSICS.ramp.maxImpulse, 2 * lip / (course.rampEnd - course.rampStart) * racer.speed * PHYSICS.ramp.slopeGain);
    }
    const ground = course.groundHeight(racer.s, racer.lat);
    if (racer.air) {
      racer.vy -= PHYSICS.gravity * dt;
      racer.y += racer.vy * dt;
      if (racer.y > ground || racer.vy > 0) return;
      racer.air = racer.rampAir = false;
      racer.vy = 0;
      racer.landTimer = PHYSICS.jump.landSeconds;
      this.events.push({ type: "land", id: racer.id });
    }
    racer.y = ground;
  }

  pushPhase(racer: Racer): number {
    if (racer.push <= 0) return -1;
    return (racer.kicks - racer.push / racer.pushPeriod) % 1;
  }

  private resolveRiderCollisions(): void {
    const c = PHYSICS.collision;
    for (let i = 0; i < this.racers.length; i++) {
      const a = this.racers[i];
      for (let j = i + 1; j < this.racers.length; j++) {
        const b = this.racers[j];
        if (a.finished || b.finished || a.crashed || b.crashed || Math.abs(a.y - b.y) > c.airSeparation) continue;
        const ds = a.s - b.s;
        const dl = a.lat - b.lat;
        const separation = Math.hypot(ds, dl);
        if (separation > c.riderRadius * 2 + c.riderRelease) a.riderContacts.delete(b.id);
        if (separation >= c.riderRadius * 2 || a.riderContacts.has(b.id)) continue;
        a.riderContacts.add(b.id);
        const side = dl >= 0 ? 1 : -1;
        this.contact(a, "rider", c.riderLoss, side);
        this.contact(b, "rider", c.riderLoss, -side);
      }
    }
  }

  private checkHazards(racer: Racer, previous: number, lateral: number): void {
    const c = PHYSICS.collision;
    const edge = Math.min(this.course.definition.roadHalf, this.course.definition.fenceOffset - c.edgeClearance);
    if (Math.abs(racer.lat) > edge + c.fallOutMargin || (Math.abs(racer.lat) > edge && Math.abs(racer.latVel) > c.edgeFallSpeed)) {
      this.recover(racer, true);
      return;
    }
    if (Math.abs(racer.lat) < edge - c.scrapeRelease) racer.scraping = false;
    if (Math.abs(racer.lat) > edge) {
      const inward = -Math.sign(racer.lat);
      if (!racer.scraping) {
        this.contact(racer, "scrape", THREE.MathUtils.lerp(...c.scrapeLoss, clamp(Math.abs(racer.latVel) / c.edgeFallSpeed, 0, 1)), inward);
        racer.scraping = true;
      }
      racer.lat = -inward * edge;
      if (racer.latVel * inward < 0) racer.latVel = 0;
    }

    const clearance = racer.y - this.course.groundHeight(racer.s, racer.lat);
    for (const obstacle of this.course.obstacles) {
      const radius = obstacle.radius + c.riderRadius * c.obstacleRadiusFactor;
      const dl = racer.lat - obstacle.lat;
      const ds = racer.s - obstacle.s;
      const reach = radius + PHYSICS.pickups.nearMissWidth;
      if (Math.abs(ds) > reach || clearance > obstacle.height + c.obstacleAirClearance) continue;
      if (Math.hypot(ds, dl) <= radius && !racer.obstaclesHit.has(obstacle)) {
        racer.obstaclesHit.add(obstacle);
        const angle = clamp(1 - Math.abs(dl) / radius, 0, 1);
        const impact = racer.speed * angle + Math.abs(racer.latVel) * (1 - angle);
        if (impact >= c.fallImpact && obstacle.kind !== "cone") {
          this.recover(racer);
          return;
        }
        const intensity = clamp(impact / c.impactScale, 0, 1);
        const side = Math.sign(dl) || Math.sign(lateral - obstacle.lat) || 1;
        if (obstacle.kind === "cone" || angle < c.directThreshold) {
          this.contact(racer, "light", THREE.MathUtils.lerp(...c.lightLoss, intensity), side);
        } else {
          this.contact(racer, "direct", THREE.MathUtils.lerp(...c.directLoss, intensity), side);
        }
      }
      if (previous < obstacle.s && ds >= 0 && Math.abs(dl) > radius && Math.abs(dl) < reach
        && !racer.obstaclesHit.has(obstacle) && racer.speed >= PHYSICS.pickups.nearMissMinSpeed
        && !racer.nearMisses.has(obstacle)) {
        racer.nearMisses.add(obstacle);
        racer.nearMiss = PHYSICS.pickups.nearMissSeconds;
        racer.boost = Math.max(racer.boost, racer.nearMiss);
        this.events.push({ type: "nearMiss", id: racer.id });
      }
    }
  }

  private contact(racer: Racer, impact: Impact, loss: number, side: number): void {
    if (racer.contactCooldown > 0) return;
    racer.contactCooldown = PHYSICS.collision.cooldown;
    racer.speed *= 1 - loss;
    racer.latVel += side * PHYSICS.collision.lateralBump;
    this.events.push({ type: "bump", id: racer.id, impact });
  }

  private remount(racer: Racer): void {
    racer.remounting = true;
    const preferred = racer.recoveryOffRoad ? 0 : racer.lat;
    racer.lat = 0;
    // Pick a clear lane at the current distance, including space for the first roll.
    const limit = this.course.definition.roadHalf - PHYSICS.ai.edgeMargin;
    let nearestClear = Infinity;
    for (let lane = -limit; lane <= limit; lane += PHYSICS.ai.laneStep) {
      const distance = Math.abs(lane - preferred);
      if (distance >= nearestClear) continue;
      const blocked = this.course.obstacles.some((obstacle) => Math.hypot(obstacle.s - racer.s, obstacle.lat - lane)
        < obstacle.radius + PHYSICS.collision.riderRadius + 0.65);
      if (!blocked) {
        nearestClear = distance;
        racer.lat = lane;
      }
    }
    racer.y = this.course.groundHeight(racer.s, racer.lat);
    racer.steer = 0;
    racer.contactCooldown = PHYSICS.collision.cooldown;
  }

  private checkPickups(racer: Racer): void {
    for (const pad of this.course.boosts) {
      if (Math.abs(racer.s - pad.s) >= pad.halfLength || Math.abs(racer.lat - pad.lat) >= pad.halfWidth) continue;
      if (racer.pad !== pad) {
        racer.pad = pad;
        racer.boost = PHYSICS.pickups.boostSeconds;
        this.events.push({ type: "boost", id: racer.id });
      }
      break;
    }
    if (!racer.isPlayer) return;
    for (const coin of this.course.coins) {
      if (coin.taken || Math.hypot(racer.s - coin.s, racer.lat - coin.lat) >= PHYSICS.pickups.coinRadius) continue;
      coin.taken = true;
      this.coins++;
      this.events.push({ type: "coin", id: racer.id });
    }
  }

  private coast(racer: Racer, dt: number): void {
    racer.finishElapsed += dt;
    racer.steer = damp(racer.steer, 0, PHYSICS.steeringResponse, dt);
    racer.tuckAmount = damp(racer.tuckAmount, 0, PHYSICS.tuckResponse, dt);
    racer.boost = Math.max(0, racer.boost - dt);
    const previous = racer.s;
    if (racer.coastRate > 0 && racer.speed > PHYSICS.finish.stopSpeed) {
      const speed = damp(racer.speed, 0, racer.coastRate, dt);
      racer.s = Math.min(this.course.length, racer.s + (racer.speed - speed) / racer.coastRate);
      racer.speed = speed;
    } else {
      racer.speed = 0;
    }
    this.updateElevation(racer, previous, dt, false);
  }
}

function compareRacers(a: Racer, b: Racer): number {
  if (a.finished && b.finished) return a.finishTime - b.finishTime || a.grid - b.grid;
  if (a.finished !== b.finished) return a.finished ? -1 : 1;
  return b.s - a.s || a.grid - b.grid;
}

function makeRacer(entry: (typeof RACE_ROSTER)[number], grid: number) {
  const profile = RIVAL_PROFILES[entry.personality];
  const pushPeriod = PHYSICS.launch.period * (entry.isPlayer ? 1 : profile.launchPeriod);
  const kicks = entry.isPlayer ? 3 : profile.kicks;
  return {
    id: entry.id, name: entry.name, isPlayer: entry.isPlayer, grid,
    s: entry.start[0], lat: entry.start[1], latVel: 0, speed: 0, y: 0, vy: 0,
    air: false, rampAir: false, steer: 0, tuck: false, tuckAmount: 0, braking: "none" as Braking,
    crashed: false, scraping: false, riderContacts: new Set<RacerId>(), recovery: 0, remounting: false, recoveryOffRoad: false, contactCooldown: 0,
    finished: false, finishLocked: false, finishTime: 0, finishElapsed: 0, coastRate: 0, place: grid + 1,
    boost: 0, nearMiss: 0, drafting: false, pad: null as RaceCourse["boosts"][number] | null,
    push: kicks * pushPeriod, kicks, pushPeriod, landTimer: 0, jumpTimer: 0,
    lineBias: entry.lineBias, profile, random: mulberry32(811 + grid), nextDecision: 0, mistakeUntil: 0, willJump: false,
    obstaclesHit: new Set<Obstacle>(), nearMisses: new Set<Obstacle>(),
  };
}

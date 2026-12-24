import * as THREE from "three";
import { clamp, damp } from "../shared/math";
import type { RaceCourse } from "./course";
import type { InputState } from "./input";
import { AI_SKILL_BY_RACER, RACE_ROSTER, type RacerId } from "../content/roster";
import { PHYSICS } from "../config/gameplay";

export type Racer = {
  id: RacerId;
  name: string;
  isPlayer: boolean;
  s: number;
  lat: number;
  latVel: number;
  speed: number;
  y: number;
  vy: number;
  air: boolean;
  steer: number;
  tuck: boolean;
  crashed: boolean;
  finished: boolean;
  finishTime: number;
  place: number;
  boost: number;
  push: number;
  landTimer: number;
  jumpTimer: number;
  skill: number;
  lineBias: number;
  wobble: number;
};

export type RaceEvent =
  | { type: "boost"; id: RacerId }
  | { type: "land"; id: RacerId }
  | { type: "bump"; id: RacerId }
  | { type: "coin"; id: RacerId }
  | { type: "crash"; id: RacerId }
  | { type: "finish"; id: RacerId };

export class RaceSim {
  readonly racers: Racer[];
  time = 0;
  running = false;
  coins = 0;
  events: RaceEvent[] = [];

  constructor(readonly course: RaceCourse) {
    this.racers = RACE_ROSTER.map(makeRacer);
    this.reset();
  }

  reset(): void {
    this.time = 0;
    this.running = false;
    this.coins = 0;
    this.events = [];
    for (const coin of this.course.coins) coin.taken = false;
    this.racers.forEach((racer, i) => {
      [racer.s, racer.lat] = RACE_ROSTER[i].start;
      racer.latVel = 0;
      racer.speed = 0;
      racer.y = this.course.groundHeight(racer.s, racer.lat);
      racer.vy = 0;
      racer.air = false;
      racer.steer = 0;
      racer.tuck = false;
      racer.crashed = false;
      racer.finished = false;
      racer.finishTime = 0;
      racer.place = i + 1;
      racer.boost = 0;
      racer.push = PHYSICS.launch.pushSeconds;
      racer.landTimer = 0;
      racer.jumpTimer = 0;
      racer.wobble = i * PHYSICS.ai.wobblePhase;
    });
  }

  start(): void {
    this.running = true;
  }

  get player(): Racer {
    return this.racers[0];
  }

  placeOf(id: RacerId): number {
    return this.rank().findIndex((racer) => racer.id === id) + 1;
  }

  rank(): Racer[] {
    return [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.crashed !== b.crashed) return a.crashed ? 1 : -1;
      return b.s - a.s;
    });
  }

  update(dt: number, input: InputState, autopilot: boolean): void {
    this.events = [];
    if (!this.running) return;
    this.time += dt;
    const player = this.player;
    for (const racer of this.racers) {
      if (racer.crashed || racer.finished) {
        if (racer.crashed) racer.speed = damp(racer.speed, 0, PHYSICS.drag.crashResponse, dt);
        continue;
      }
      if (racer.isPlayer) {
        if (autopilot) this.driveAi(racer, dt, player);
        else this.drivePlayer(racer, dt, input);
      } else {
        this.driveAi(racer, dt, player);
      }
      this.integrate(racer, dt);
    }
    this.resolveRiderCollisions();
    this.checkHazards();
    this.checkPickups();
    this.checkFinish();
  }

  worldOf(racer: Racer): { position: THREE.Vector3; tangent: THREE.Vector3; yaw: number } {
    const sample = this.course.sample(racer.s);
    const position = sample.position.clone().addScaledVector(sample.normal, racer.lat);
    position.y = racer.y;
    const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
    return { position, tangent: sample.tangent, yaw };
  }

  private drivePlayer(racer: Racer, dt: number, input: InputState): void {
    racer.steer = damp(racer.steer, input.steer, PHYSICS.steeringResponse, dt);
    racer.tuck = input.tuck && !racer.air;
    if (input.jump) this.tryJump(racer, PHYSICS.jump.player);
  }

  private driveAi(racer: Racer, dt: number, player: Racer): void {
    racer.wobble += dt;
    const ai = PHYSICS.ai;
    const look = racer.s + ai.lookAhead;
    let target = this.course.racingLine(look, racer.lineBias + Math.sin(racer.wobble * ai.wobbleFrequency) * ai.wobbleAmplitude);
    const gap = player.s - racer.s;
    const rubber = clamp(gap * ai.rubberGain, ai.rubberMin, ai.rubberMax);
    racer.skill = damp(racer.skill, (AI_SKILL_BY_RACER.get(racer.id) ?? racer.skill) + rubber, ai.skillResponse, dt);
    for (const other of this.racers) {
      if (other === racer || other.crashed || other.finished) continue;
      const ds = other.s - racer.s;
      if (ds < -ai.avoidBehind || ds > ai.avoidAhead) continue;
      if (Math.abs(other.lat - target) < ai.avoidWidth) target += target >= other.lat ? ai.avoidOffset : -ai.avoidOffset;
    }
    target = clamp(target, -(this.course.definition.roadHalf - ai.edgeMargin), this.course.definition.roadHalf - ai.edgeMargin);
    const err = target - racer.lat;
    racer.steer = damp(racer.steer, clamp(err * ai.steerGain, -1, 1), PHYSICS.steeringResponse, dt);
    const straight = Math.abs(this.course.sample(racer.s + ai.straightLookAhead).tangent.x - this.course.sample(racer.s).tangent.x) < ai.straightTolerance;
    racer.tuck = straight && !racer.air && racer.speed > ai.tuckMinSpeed;
    if (this.course.onRamp(racer.s + ai.rampLookAhead, racer.lat) && racer.s > this.course.rampEnd - ai.jumpBeforeRampEnd) this.tryJump(racer, PHYSICS.jump.rival);
  }

  private tryJump(racer: Racer, power: number): void {
    if (racer.air || racer.crashed || racer.jumpTimer > 0) return;
    racer.air = true;
    racer.vy = power;
    racer.jumpTimer = PHYSICS.jump.cooldown;
    racer.tuck = false;
  }

  private integrate(racer: Racer, dt: number): void {
    racer.jumpTimer = Math.max(0, racer.jumpTimer - dt);
    racer.landTimer = Math.max(0, racer.landTimer - dt);
    racer.boost = Math.max(0, racer.boost - dt);
    racer.push = Math.max(0, racer.push - dt);

    const slope = this.course.sample(Math.min(this.course.length, racer.s + PHYSICS.slope.lookAhead)).position.y
      - this.course.sample(racer.s).position.y;
    const downhill = clamp(-slope * PHYSICS.slope.gain, 0, PHYSICS.slope.max);
    let maxSpeed = racer.isPlayer ? PHYSICS.speed.player : PHYSICS.speed.rival * racer.skill;
    if (racer.tuck) maxSpeed += PHYSICS.speed.tuckBonus;
    if (racer.boost > 0) maxSpeed += PHYSICS.speed.boostBonus;
    if (racer.push > 0) maxSpeed = Math.max(maxSpeed, PHYSICS.speed.pushMinimum);
    const accel = (racer.tuck ? PHYSICS.acceleration.tuck : PHYSICS.acceleration.normal)
      + downhill * PHYSICS.acceleration.downhill + (racer.boost > 0 ? PHYSICS.acceleration.boost : 0);
    const drag = racer.air ? PHYSICS.drag.air : Math.abs(racer.steer) * PHYSICS.drag.steer;
    if (racer.speed < maxSpeed) racer.speed += accel * dt;
    else racer.speed -= PHYSICS.acceleration.overspeedBrake * dt;
    racer.speed = clamp(racer.speed - drag * dt, 0, maxSpeed + PHYSICS.speed.overspeedAllowance);

    const grip = racer.air ? PHYSICS.airGrip : PHYSICS.groundGrip;
    // Chase camera looks along +tangent. Course normal is up × tangent, which
    // points to screen-left, so the player’s screen-right steer must decrease lat.
    const latSteer = racer.isPlayer ? -racer.steer : racer.steer;
    racer.latVel = damp(racer.latVel, latSteer * (racer.air ? PHYSICS.airLateralSpeed : PHYSICS.groundLateralSpeed), grip, dt);
    racer.lat += racer.latVel * dt;
    racer.s += racer.speed * dt;

    const ground = this.course.groundHeight(racer.s, racer.lat);
    if (racer.air) {
      racer.vy -= PHYSICS.gravity * dt;
      racer.y += racer.vy * dt;
      if (racer.y <= ground && racer.vy <= 0) {
        racer.y = ground;
        racer.vy = 0;
        racer.air = false;
        racer.landTimer = PHYSICS.jump.landSeconds;
        this.events.push({ type: "land", id: racer.id });
      }
    } else {
      const prevGround = racer.y;
      racer.y = ground;
      const lip = this.course.rampEnd - PHYSICS.launch.beforeLip;
      if (racer.s > lip && racer.s < this.course.rampEnd + PHYSICS.launch.afterLip && prevGround > ground + PHYSICS.launch.drop && racer.speed > PHYSICS.launch.minSpeed) {
        racer.air = true;
        racer.vy = PHYSICS.launch.impulse + racer.speed * PHYSICS.launch.speedGain;
      }
    }
  }

  private resolveRiderCollisions(): void {
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i];
        const b = this.racers[j];
        if (a.crashed || b.crashed || a.finished || b.finished) continue;
        const ds = a.s - b.s;
        const dl = a.lat - b.lat;
        const dist = Math.hypot(ds, dl);
        const min = PHYSICS.collision.riderRadius * 2;
        if (dist >= min || dist < 1e-4) continue;
        const nx = ds / dist;
        const nl = dl / dist;
        const push = (min - dist) * 0.5;
        a.s += nx * push;
        b.s -= nx * push;
        a.lat += nl * push;
        b.lat -= nl * push;
        const closing = (a.speed - b.speed) * nx;
        if (closing > 0) {
          a.speed = Math.max(PHYSICS.collision.trailingMinSpeed, a.speed - closing * PHYSICS.collision.trailingLoss);
          b.speed = Math.min(b.speed + closing * PHYSICS.collision.leadingGain, PHYSICS.speed.collisionMaximum);
        }
        a.latVel += nl * PHYSICS.collision.lateralBump;
        b.latVel -= nl * PHYSICS.collision.lateralBump;
        if (a.isPlayer || b.isPlayer) this.events.push({ type: "bump", id: "hero" });
      }
    }
  }

  private checkHazards(): void {
    for (const racer of this.racers) {
      if (racer.crashed || racer.finished) continue;
      if (Math.abs(racer.lat) + PHYSICS.collision.riderRadius * PHYSICS.collision.edgeRadiusFactor > this.course.definition.roadHalf + PHYSICS.collision.roadTolerance) {
        this.crash(racer);
        continue;
      }
      if (Math.abs(racer.lat) > this.course.definition.fenceOffset - PHYSICS.collision.fenceClearance) {
        this.crash(racer);
        continue;
      }
      for (const obstacle of this.course.obstacles) {
        const ds = racer.s - obstacle.s;
        const dl = racer.lat - obstacle.lat;
        if (Math.hypot(ds, dl) > obstacle.radius + PHYSICS.collision.riderRadius * PHYSICS.collision.obstacleRadiusFactor) continue;
        const clearance = racer.y - this.course.groundHeight(racer.s, racer.lat);
        if (racer.air && clearance > obstacle.height + PHYSICS.collision.obstacleAirClearance) continue;
        this.crash(racer);
        break;
      }
    }
  }

  private checkPickups(): void {
    for (const racer of this.racers) {
      if (racer.crashed || racer.finished) continue;
      for (const boost of this.course.boosts) {
        if (Math.abs(racer.s - boost.s) < boost.halfLength && Math.abs(racer.lat - boost.lat) < boost.halfWidth) {
          if (racer.boost <= PHYSICS.pickups.boostEventThreshold) this.events.push({ type: "boost", id: racer.id });
          racer.boost = PHYSICS.pickups.boostSeconds;
          racer.speed += PHYSICS.pickups.boostSpeed;
        }
      }
      if (!racer.isPlayer) continue;
      for (const coin of this.course.coins) {
        if (coin.taken) continue;
        if (Math.hypot(racer.s - coin.s, racer.lat - coin.lat) < PHYSICS.pickups.coinRadius) {
          coin.taken = true;
          this.coins += 1;
          this.events.push({ type: "coin", id: racer.id });
        }
      }
    }
  }

  private checkFinish(): void {
    for (const racer of this.racers) {
      if (racer.finished || racer.crashed) continue;
      if (racer.s >= this.course.finishS) {
        racer.finished = true;
        racer.finishTime = this.time;
        racer.speed *= PHYSICS.speed.finishFactor;
        this.events.push({ type: "finish", id: racer.id });
      }
    }
    this.rank().forEach((racer, index) => {
      racer.place = index + 1;
    });
  }

  private crash(racer: Racer): void {
    if (racer.crashed) return;
    racer.crashed = true;
    racer.speed *= PHYSICS.speed.crashFactor;
    racer.air = false;
    this.events.push({ type: "crash", id: racer.id });
  }
}

function makeRacer(entry: (typeof RACE_ROSTER)[number]): Racer {
  const { id, name, isPlayer, start: [s, lat], skill, lineBias } = entry;
  return {
    id,
    name,
    isPlayer,
    s,
    lat,
    latVel: 0,
    speed: 0,
    y: 0,
    vy: 0,
    air: false,
    steer: 0,
    tuck: false,
    crashed: false,
    finished: false,
    finishTime: 0,
    place: 1,
    boost: 0,
    push: 0,
    landTimer: 0,
    jumpTimer: 0,
    skill,
    lineBias,
    wobble: 0,
  };
}

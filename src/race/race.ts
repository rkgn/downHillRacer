import * as THREE from "three";
import { clamp, damp } from "../shared/math";
import { FENCE_LAT, RaceCourse, RIDER_RADIUS, ROAD_HALF } from "./course";

export type RacerId = "hero" | "girl" | "frost" | "zip";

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

const GRAVITY = 24;

export class RaceSim {
  readonly racers: Racer[];
  time = 0;
  running = false;
  coins = 0;
  events: RaceEvent[] = [];

  constructor(readonly course: RaceCourse) {
    this.racers = [
      makeRacer("hero", "You", true, 6, 0, 1, 0),
      makeRacer("girl", "Mia", false, 8.5, -1.3, 0.96, -0.35),
      makeRacer("frost", "Frost", false, 8.2, 1.35, 0.985, 0.4),
      makeRacer("zip", "Zip", false, 7.4, 0.15, 0.94, 0.1),
    ];
    this.reset();
  }

  reset(): void {
    this.time = 0;
    this.running = false;
    this.coins = 0;
    this.events = [];
    for (const coin of this.course.coins) coin.taken = false;
    const starts: Array<[number, number]> = [
      [5, 0],
      [7.2, -1.45],
      [7.0, 1.45],
      [6.2, 0.2],
    ];
    this.racers.forEach((racer, i) => {
      racer.s = starts[i][0];
      racer.lat = starts[i][1];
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
      racer.push = 1.15;
      racer.landTimer = 0;
      racer.jumpTimer = 0;
      racer.wobble = i * 1.7;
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

  update(dt: number, input: { steer: number; jump: boolean; tuck: boolean }, autopilot: boolean): void {
    this.events = [];
    if (!this.running) return;
    this.time += dt;
    const player = this.player;
    for (const racer of this.racers) {
      if (racer.crashed || racer.finished) {
        if (racer.crashed) racer.speed = damp(racer.speed, 0, 4, dt);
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

  private drivePlayer(racer: Racer, dt: number, input: { steer: number; jump: boolean; tuck: boolean }): void {
    racer.steer = damp(racer.steer, input.steer, 10, dt);
    racer.tuck = input.tuck && !racer.air;
    if (input.jump) this.tryJump(racer, 5.4);
  }

  private driveAi(racer: Racer, dt: number, player: Racer): void {
    racer.wobble += dt;
    const look = racer.s + 6;
    let target = this.course.racingLine(look, racer.lineBias + Math.sin(racer.wobble * 0.7) * 0.12);
    const gap = player.s - racer.s;
    const rubber = clamp(gap * 0.018, -0.05, 0.08);
    racer.skill = damp(racer.skill, (racer.id === "frost" ? 0.985 : racer.id === "girl" ? 0.96 : 0.94) + rubber, 1.4, dt);
    for (const other of this.racers) {
      if (other === racer || other.crashed || other.finished) continue;
      const ds = other.s - racer.s;
      if (ds < -1 || ds > 8) continue;
      if (Math.abs(other.lat - target) < 1.05) target += target >= other.lat ? 1.15 : -1.15;
    }
    target = clamp(target, -(ROAD_HALF - 0.8), ROAD_HALF - 0.8);
    const err = target - racer.lat;
    racer.steer = damp(racer.steer, clamp(err * 1.45, -1, 1), 10, dt);
    const straight = Math.abs(this.course.sample(racer.s + 8).tangent.x - this.course.sample(racer.s).tangent.x) < 0.08;
    racer.tuck = straight && !racer.air && racer.speed > 12;
    if (this.course.onRamp(racer.s + 1.2, racer.lat) && racer.s > this.course.rampEnd - 2.2) this.tryJump(racer, 6.2);
    void dt;
  }

  private tryJump(racer: Racer, power: number): void {
    if (racer.air || racer.crashed || racer.jumpTimer > 0) return;
    racer.air = true;
    racer.vy = power;
    racer.jumpTimer = 0.35;
    racer.tuck = false;
  }

  private integrate(racer: Racer, dt: number): void {
    racer.jumpTimer = Math.max(0, racer.jumpTimer - dt);
    racer.landTimer = Math.max(0, racer.landTimer - dt);
    racer.boost = Math.max(0, racer.boost - dt);
    racer.push = Math.max(0, racer.push - dt);

    const slope = this.course.sample(Math.min(this.course.length, racer.s + 2)).position.y
      - this.course.sample(racer.s).position.y;
    const downhill = clamp(-slope * 0.55, 0, 1.4);
    let maxSpeed = racer.isPlayer ? 23.5 : 22.2 * racer.skill;
    if (racer.tuck) maxSpeed += 3.4;
    if (racer.boost > 0) maxSpeed += 5.5;
    if (racer.push > 0) maxSpeed = Math.max(maxSpeed, 10);
    const accel = (racer.tuck ? 7.2 : 5.4) + downhill * 3.2 + (racer.boost > 0 ? 8 : 0);
    const drag = racer.air ? 0.15 : Math.abs(racer.steer) * 1.6;
    if (racer.speed < maxSpeed) racer.speed += accel * dt;
    else racer.speed -= 3.2 * dt;
    racer.speed = clamp(racer.speed - drag * dt, 0, maxSpeed + 1.5);

    const grip = racer.air ? 2.2 : 7.5;
    // Chase camera looks along +tangent. Course normal is up × tangent, which
    // points to screen-left, so the player’s screen-right steer must decrease lat.
    const latSteer = racer.isPlayer ? -racer.steer : racer.steer;
    racer.latVel = damp(racer.latVel, latSteer * (racer.air ? 3.4 : 6.4), grip, dt);
    racer.lat += racer.latVel * dt;
    racer.s += racer.speed * dt;

    const ground = this.course.groundHeight(racer.s, racer.lat);
    if (racer.air) {
      racer.vy -= GRAVITY * dt;
      racer.y += racer.vy * dt;
      if (racer.y <= ground && racer.vy <= 0) {
        racer.y = ground;
        racer.vy = 0;
        racer.air = false;
        racer.landTimer = 0.38;
        this.events.push({ type: "land", id: racer.id });
      }
    } else {
      const prevGround = racer.y;
      racer.y = ground;
      const lip = this.course.rampEnd - 0.4;
      if (racer.s > lip && racer.s < this.course.rampEnd + 1.2 && prevGround > ground + 0.35 && racer.speed > 12) {
        racer.air = true;
        racer.vy = 3.2 + racer.speed * 0.12;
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
        const min = RIDER_RADIUS * 2;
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
          a.speed = Math.max(6, a.speed - closing * 0.35);
          b.speed = Math.min(b.speed + closing * 0.2, 28);
        }
        a.latVel += nl * 1.4;
        b.latVel -= nl * 1.4;
        if (a.isPlayer || b.isPlayer) this.events.push({ type: "bump", id: "hero" });
      }
    }
  }

  private checkHazards(): void {
    for (const racer of this.racers) {
      if (racer.crashed || racer.finished) continue;
      if (Math.abs(racer.lat) + RIDER_RADIUS * 0.35 > ROAD_HALF + 0.15) {
        this.crash(racer);
        continue;
      }
      if (Math.abs(racer.lat) > FENCE_LAT - 0.2) {
        this.crash(racer);
        continue;
      }
      for (const obstacle of this.course.obstacles) {
        const ds = racer.s - obstacle.s;
        const dl = racer.lat - obstacle.lat;
        if (Math.hypot(ds, dl) > obstacle.radius + RIDER_RADIUS * 0.82) continue;
        const clearance = racer.y - this.course.groundHeight(racer.s, racer.lat);
        if (racer.air && clearance > obstacle.height + 0.15) continue;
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
          if (racer.boost <= 0.05) this.events.push({ type: "boost", id: racer.id });
          racer.boost = 1.15;
          racer.speed += 1.6;
        }
      }
      if (!racer.isPlayer) continue;
      for (const coin of this.course.coins) {
        if (coin.taken) continue;
        if (Math.hypot(racer.s - coin.s, racer.lat - coin.lat) < 1.05) {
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
        racer.speed *= 0.4;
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
    racer.speed *= 0.2;
    racer.air = false;
    this.events.push({ type: "crash", id: racer.id });
  }
}

function makeRacer(
  id: RacerId,
  name: string,
  isPlayer: boolean,
  s: number,
  lat: number,
  skill: number,
  lineBias: number,
): Racer {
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

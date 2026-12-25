import * as THREE from "three";
import { clamp, damp, lerp, mulberry32 } from "../shared/math";
import { COIN_HEIGHT, type RaceCourse } from "./course";
import { sweepObstacle, withinObstacle, type Obstacle, type ObstacleHit } from "./obstacles";
import type { InputState } from "./input";
import { RACE_ROSTER, type RacerId } from "../content/roster";
import { SKATEBOARDS, type SkateboardId } from "../content/equipment";
import { PHYSICS, POWER_UPS, RIVAL_PROFILES } from "../config/gameplay";

export type Racer = ReturnType<typeof makeRacer>;
type Braking = "none" | "foot" | "slide";
type Deflection = { s: number; lat: number; lateralSpeed: number; retreating: boolean };
type RiderStation = Pick<Racer, "s" | "lat" | "y">;

export type RaceEvent =
  | { type: "boost" | "magnet" | "land" | "crash" | "finish" | "nearMiss"; id: RacerId }
  | { type: "coin"; id: RacerId; position: THREE.Vector3; attracted: boolean }
  | { type: "bump"; id: RacerId };

export class RaceSim {
  readonly racers = RACE_ROSTER.map((entry, i) => makeRacer(entry, i));
  time = 0;
  running = false;
  coins = 0;
  events: RaceEvent[] = [];
  private accumulated = 0;
  private readonly stepStart = this.racers.map(() => ({ s: 0, lat: 0, y: 0 }));

  constructor(
    readonly course: RaceCourse,
    private readonly playerBoard?: SkateboardId,
    readonly maxRaceSpeed?: number,
  ) {
    this.reset();
  }

  reset(): void {
    this.time = this.accumulated = this.coins = 0;
    this.running = false;
    this.events.length = 0;
    for (const coin of this.course.coins) {
      coin.taken = false;
      coin.attraction = undefined;
    }
    for (const magnet of this.course.magnets) magnet.taken = false;
    this.racers.forEach((racer, i) => {
      Object.assign(racer, makeRacer(RACE_ROSTER[i], i, racer.isPlayer ? this.playerBoard : undefined));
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
    const position = this.course.offsetPosition(sample, racer.lat);
    position.y = racer.y;
    const tangent = new THREE.Vector3(Math.sin(racer.heading), 0, Math.cos(racer.heading));
    const normal = new THREE.Vector3(tangent.z, 0, -tangent.x);
    // Pitch the camera with the grade along the rider's direction of travel.
    tangent.y = sample.tangent.y * tangent.dot(sample.tangent) / (1 - sample.tangent.y ** 2);
    const surface = this.course.sections.length ? this.course.surfaceSlopes(racer.s, racer.lat, racer.heading, sample) : undefined;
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
    racer.boost = Math.max(0, racer.boost - dt);
    racer.jumpTimer = Math.max(0, racer.jumpTimer - dt);
    racer.landTimer = Math.max(0, racer.landTimer - dt);
    racer.push = Math.max(0, racer.push - dt);
    racer.pushCooldown = Math.max(0, racer.pushCooldown - dt);
    racer.nearMiss = Math.max(0, racer.nearMiss - dt);

    const previous = racer.s;
    const lateral = racer.lat;
    const previousHeading = racer.heading;
    const steer = racer.isPlayer && !autopilot ? -input.steer : this.aiSteer(racer);
    racer.steer = damp(racer.steer, steer, PHYSICS.steeringResponse, dt);
    this.integrateSpeed(racer, dt, steer);
    const from = this.course.worldPosition(previous, lateral);
    from.y = racer.y;
    const movement = this.travelVelocity(racer).multiplyScalar(dt);
    const to = racer.deflection
      ? this.deflectedPosition(racer, racer.deflection, movement, dt) : from.clone().add(movement);
    this.projectPosition(racer, to);
    this.checkHazards(racer, previous, lateral, previousHeading, from, to, dt);
    if (racer.crashed) {
      // A fall before the line still requires a crossing after recovery.
      racer.s = Math.min(racer.s, this.course.finishS - 0.01);
      return;
    }
  }

  private completeStep(racer: Racer, start: RiderStation, dt: number): void {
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

  private aiSteer(racer: Racer): number {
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

  private chooseLane(racer: Racer, mistake: boolean, steerLook: number): number {
    const a = PHYSICS.ai;
    const limit = Math.max(0, Math.min(this.course.halfWidth(racer.s), this.course.halfWidth(racer.s + steerLook)) - a.edgeMargin);
    const preferred = Math.sin(racer.s * a.lineFrequency) * a.lineAmplitude + racer.lineBias;
    if (racer.push > 0) return this.course.sections.length ? clamp(racer.lat, -limit, limit) : racer.lat;
    const look = racer.speed * racer.profile.lookSeconds;
    let best = preferred;
    let bestCost = Infinity;
    for (let lane = -limit; lane <= limit; lane += a.laneStep) {
      let cost = Math.abs(lane - preferred) + Math.abs(lane - racer.lat) * 0.38;
      if (!mistake) {
        for (const obstacle of this.course.obstacles) {
          const ahead = obstacle.s - racer.s;
          if (ahead < -a.obstacleRange || ahead > look + a.obstacleRange) continue;
          const gap = obstacle.halfWidth + PHYSICS.collision.riderHalfWidth + racer.profile.clearance;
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

  private integrateSpeed(racer: Racer, dt: number, steer: number): void {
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
    const grade = (this.course.roadHeight(racer.s - 0.5, racer.lat) - this.course.roadHeight(racer.s + 0.5, racer.lat)
      - this.course.rampGrade(racer.s, racer.lat)) * alongRoad;
    const normalLimit = Math.min(p.speed.maximum, performance.maxNormalSpeed + (racer.drafting ? p.draft.speedBonus : 0));
    const target = Math.min(turnLimit, normalLimit);
    const aero = THREE.MathUtils.lerp(p.drag.upright, p.drag.tucked, racer.tuckAmount)
      * (racer.drafting ? p.draft.dragFactor : 1);
    const turningDrag = p.turning.drag * racer.speed * lateralLoad;
    const governor = clamp((target - racer.speed) * p.acceleration.governor, -p.acceleration.drive, p.acceleration.drive);
    const kicking = phase >= p.launch.contactStart && phase <= p.launch.contactEnd;
    let drive = grounded ? governor : 0;
    if (grounded && phase >= 0) drive = p.launch.idleAcceleration + (kicking ? p.launch.acceleration : 0);
    if (drive > 0) {
      const recovery = lerp(1, performance.recovery, racer.contactCooldown / p.collision.cooldown);
      drive *= performance.acceleration * recovery;
    }
    let acceleration = drive + (grounded ? grade * p.acceleration.gravityAlongRoad - p.drag.rolling : 0)
      - aero * racer.speed ** 2 - turningDrag
      + (racer.boost > 0 ? p.acceleration.boost : 0);
    const boardMax = performance.maxNormalSpeed;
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
      : racer.boost > 0 ? p.speed.maximum : Math.min(p.speed.maximum, Math.max(normalLimit, racer.speed));
    racer.speed = clamp(racer.speed + acceleration * dt, 0, Math.min(speedLimit, this.maxRaceSpeed ?? Infinity));
  }

  private travelVelocity(racer: Racer): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(racer.heading) * racer.speed, 0, Math.cos(racer.heading) * racer.speed)
      .add(racer.drift);
  }

  private updateElevation(racer: Racer, previous: number, lateral: number, dt: number, allowRamp: boolean): void {
    const course = this.course;
    if (allowRamp && previous <= course.rampEnd && racer.s > course.rampEnd && racer.speed > PHYSICS.ramp.minSpeed) {
      const fraction = (course.rampEnd - previous) / (racer.s - previous);
      const takeoffLat = lerp(lateral, racer.lat, fraction);
      const lip = course.rampLift(course.rampEnd, takeoffLat);
      if (lip > 0) {
        racer.air = racer.rampAir = true;
        racer.tuck = false;
        racer.braking = "none";
        racer.jumpTimer = PHYSICS.jump.animationSeconds;
        racer.y = course.groundHeight(course.rampEnd, takeoffLat);
        racer.vy = Math.min(PHYSICS.ramp.maxImpulse, 2 * lip / (course.rampEnd - course.rampStart) * racer.speed * PHYSICS.ramp.slopeGain);
        dt *= 1 - fraction;
      }
    }
    const ground = course.groundHeight(racer.s, racer.lat);
    if (racer.air) {
      racer.vy -= PHYSICS.gravity * dt;
      racer.y += racer.vy * dt;
      if (racer.y > ground || racer.vy > 0) return;
      const jump = PHYSICS.jump;
      const loss = lerp(...jump.landingLoss, clamp(-racer.vy / jump.landingImpactSpeed, 0, 1));
      racer.speed *= 1 - loss / racer.performance.landingControl;
      racer.air = racer.rampAir = false;
      racer.vy = 0;
      racer.landTimer = jump.landSeconds;
      this.events.push({ type: "land", id: racer.id });
    }
    racer.y = ground;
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
          if (a.finished || b.finished || a.crashed || b.crashed) {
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
          const movedA = this.separateRider(a, ns, nl, overlap / 2);
          const movedB = this.separateRider(b, -ns, -nl, overlap - movedA);
          const remaining = overlap - movedA - movedB;
          const extra = remaining > 1e-7 ? this.separateRider(a, ns, nl, remaining) : 0;
          corrected ||= movedA + movedB + extra > 1e-7;
        }
      }
      if (!corrected) break;
    }
    for (let i = 0; i < this.racers.length; i++) {
      const a = this.racers[i];
      for (let j = i + 1; j < this.racers.length; j++) {
        const b = this.racers[j];
        if (Math.hypot(a.s - b.s, a.lat - b.lat) > diameter + c.riderRelease
          || Math.abs(a.y - b.y) > c.airSeparation + c.riderRelease) a.riderContacts.delete(b.id);
      }
    }
  }

  private separateRider(racer: Racer, ds: number, dl: number, amount: number): number {
    if (amount <= 1e-7) return 0;
    const course = this.course;
    const reach = Math.abs(ds * amount) + 2;
    const obstacles = course.obstacles.filter(obstacle => Math.abs(obstacle.s - racer.s) < reach);
    const from = obstacles.length ? course.worldPosition(racer.s, racer.lat) : undefined;
    if (from) from.y = this.movementHeight(racer, racer.s, racer.lat);
    const clear = (distance: number) => {
      const s = racer.s + ds * distance;
      const lat = racer.lat + dl * distance;
      // A correction may trim progress, but cannot push a rider across the finish line.
      if (s < 0 || s > course.length || (racer.s < course.finishS && s >= course.finishS)
        || Math.abs(lat) > course.fenceLimitAt(s, racer.heading, lat < 0 ? -1 : 1)) return false;
      if (!from) return true;
      const to = course.worldPosition(s, lat);
      to.y = this.movementHeight(racer, s, lat);
      return obstacles.every(obstacle => !sweepObstacle(obstacle, from, to)
        || (withinObstacle(obstacle, from, 0) && !withinObstacle(obstacle, to, 0)));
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
      if (!racer.deflection && !withinObstacle(obstacle, from, c.contactRelease)) racer.obstacleContacts.delete(obstacle);
    }

    let first: { obstacle: Obstacle; hit: ObstacleHit } | undefined;
    const nearby: Obstacle[] = [];
    for (const obstacle of course.obstacles) {
      // This broad phase also keeps obstacles on other sections of the spline out of the sweep.
      const reach = 2 * (obstacle.halfLength + c.riderHalfLength + PHYSICS.pickups.nearMissWidth + c.riderHalfWidth);
      if (obstacle.s < Math.min(previous, racer.s) - reach || obstacle.s > Math.max(previous, racer.s) + reach) continue;
      nearby.push(obstacle);
      const hit = sweepObstacle(obstacle, from, to);
      if (hit && (!first || hit.fraction < first.hit.fraction)) first = { obstacle, hit };
    }
    const fenceSide = racer.lat < 0 ? -1 : 1;
    const fenceFraction = this.fenceImpact(previous, lateral, previousHeading, racer, from, to, fenceSide);
    if (first && first.hit.fraction <= fenceFraction) {
      this.resolveContact(racer, first.obstacle, first.hit, previous, previousHeading, from, to);
    } else if (fenceFraction !== Infinity) {
      this.resolveContact(racer, undefined, { fraction: fenceFraction },
        previous, previousHeading, from, to);
    }

    const deflection = racer.deflection;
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
    const reach = c.riderHalfLength + c.riderHalfWidth + c.skin;
    if (Math.max(Math.abs(lateral), Math.abs(racer.lat)) + reach < Math.min(course.fenceInnerEdge(previous), course.fenceInnerEdge(racer.s))) {
      return Infinity;
    }
    const outside = (fraction: number) => {
      const { s, lat } = fraction === 0 ? { s: previous, lat: lateral } : fraction === 1 ? racer
        : course.projectPosition(lerp(previous, racer.s, fraction), from.clone().lerp(to, fraction));
      return side * lat > course.fenceLimitAt(s, lerp(heading, racer.heading, fraction), side);
    };
    const mid = outside(0.5);
    if (!mid && !outside(1)) return Infinity;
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
    if (!racer.fenceContact || Math.abs(targetLat) <= this.course.fenceLimitAt(targetS, alignedHeading, sideSign)) {
      racer.heading = alignedHeading;
    }
    const target = this.movementPoint(racer, targetS, targetLat, dt);
    if (forwardStep === 0) return target;
    const start = this.movementPoint(racer, racer.s, racer.lat);
    const side = this.movementPoint(racer, racer.s, targetLat, dt);
    // Preserve the lateral step when the diagonal still points into the face.
    // Test both paths at the same height as the actual board, including bank and ramp lift.
    for (const obstacle of this.course.obstacles) {
      if (Math.abs(obstacle.s - racer.s) > obstacle.halfLength + c.riderHalfLength + 1) continue;
      if (sweepObstacle(obstacle, start, target) && !sweepObstacle(obstacle, start, side)) return side;
    }
    return target;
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
    const blocked = (from: THREE.Vector3, to: THREE.Vector3, clearance = 0) =>
      nearby.some((obstacle) => sweepObstacle(obstacle, from, to, clearance) !== null);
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
          if (blocked(lane, ahead, c.contactRelease / 2)) continue;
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
    const closing = "normal" in hit ? -hit.normal.dot(to.clone().sub(from)) : 0;
    const fraction = closing > 0 ? Math.max(0, hit.fraction - PHYSICS.collision.skin / closing) : hit.fraction;
    const atContact = from.clone().lerp(to, fraction);
    if (hit.fraction === 0 && "separation" in hit) atContact.add(hit.separation);
    racer.s = lerp(previous, racer.s, fraction);
    racer.heading = lerp(previousHeading, racer.heading, fraction);
    this.projectPosition(racer, atContact);
    const leftLimit = course.fenceLimitAt(racer.s, racer.heading, -1);
    const rightLimit = course.fenceLimitAt(racer.s, racer.heading, 1);
    racer.lat = clamp(racer.lat, -leftLimit, rightLimit);

    const firstContact = obstacle ? !racer.obstacleContacts.has(obstacle) : !racer.fenceContact;
    if (obstacle) {
      racer.obstacleContacts.add(obstacle);
      racer.nearMisses.add(obstacle);
    } else {
      racer.fenceContact = true;
    }
    if (firstContact) {
      racer.speed *= 1 - PHYSICS.collision.obstacleSpeedLoss;
      racer.drift.set(0, 0, 0);
      this.events.push({ type: "bump", id: racer.id });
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
    racer.drift.addScaledVector(this.course.sample(racer.s).normal, side * c.lateralBump);
    this.events.push({ type: "bump", id: racer.id });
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
  }

  private checkPickups(racer: Racer, dt: number): void {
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
    const magnetSettings = POWER_UPS.magnet;
    for (const pickup of this.course.magnets) {
      if (pickup.taken || racer.air
        || Math.hypot(racer.s - pickup.s, racer.lat - pickup.lat) >= magnetSettings.pickupRadius) continue;
      pickup.taken = true;
      if (racer.magnet > 0 && magnetSettings.repeat === "ignore") continue;
      racer.magnet = magnetSettings.duration + (magnetSettings.repeat === "extend" ? racer.magnet : 0);
      this.events.push({ type: "magnet", id: racer.id });
    }
    const target = racer.magnet > 0 || this.course.coins.some((coin) => coin.attraction && !coin.taken)
      ? this.course.worldPosition(racer.s, racer.lat) : undefined;
    if (target) target.y = racer.y + COIN_HEIGHT;
    for (const coin of this.course.coins) {
      if (coin.taken) continue;
      if (target && racer.magnet > 0 && !coin.attraction
        && Math.hypot(racer.s - coin.s, racer.lat - coin.lat) < magnetSettings.attractionRadius) {
        const position = this.course.worldPosition(coin.s, coin.lat, COIN_HEIGHT);
        const distance = position.distanceTo(target);
        if (distance < magnetSettings.attractionRadius) {
          coin.attraction = {
            origin: position.clone(), position, initialDistance: distance,
            progress: 0, side: coin.lat < racer.lat ? -1 : 1,
          };
        }
      }
      const flight = coin.attraction;
      if (flight && target) {
        const distance = flight.position.distanceTo(target);
        const travel = magnetSettings.attractionSpeed * dt;
        if (distance > travel) {
          flight.position.lerp(target, travel / distance);
          flight.progress = Math.max(flight.progress, 1 - (distance - travel) / flight.initialDistance);
          continue;
        }
      } else if (Math.hypot(racer.s - coin.s, racer.lat - coin.lat) >= PHYSICS.pickups.coinRadius) continue;
      coin.taken = true;
      coin.attraction = undefined;
      this.coins++;
      this.events.push({
        type: "coin", id: racer.id, attracted: !!flight,
        position: flight && target ? target : this.course.worldPosition(coin.s, coin.lat, COIN_HEIGHT),
      });
    }
  }

  private coast(racer: Racer, dt: number): void {
    racer.finishElapsed += dt;
    racer.jumpTimer = Math.max(0, racer.jumpTimer - dt);
    racer.landTimer = Math.max(0, racer.landTimer - dt);
    racer.steer = damp(racer.steer, 0, PHYSICS.steeringResponse, dt);
    racer.tuckAmount = damp(racer.tuckAmount, 0, PHYSICS.tuckResponse, dt);
    racer.boost = Math.max(0, racer.boost - dt);
    const previous = racer.s;
    if (racer.coastRate > 0 && racer.speed > PHYSICS.finish.stopSpeed) {
      const speed = damp(racer.speed, 0, racer.coastRate, dt);
      const distance = (racer.speed - speed) / racer.coastRate;
      const point = this.course.worldPosition(racer.s, racer.lat);
      point.x += Math.sin(racer.heading) * distance;
      point.z += Math.cos(racer.heading) * distance;
      this.projectPosition(racer, point);
      racer.lat = clamp(racer.lat, -this.course.fenceLimitAt(racer.s, racer.heading, -1), this.course.fenceLimitAt(racer.s, racer.heading));
      racer.speed = speed;
    } else {
      racer.speed = 0;
    }
    this.updateElevation(racer, previous, racer.lat, dt, false);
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

function makeRacer(entry: (typeof RACE_ROSTER)[number], grid: number, board = entry.board) {
  const profile = RIVAL_PROFILES[entry.personality];
  const { maxNormalSpeed, acceleration, handling, stability, recovery, landingControl } = SKATEBOARDS[board];
  const { min, max } = PHYSICS.boardMultiplier;
  const performance = {
    maxNormalSpeed: clamp(maxNormalSpeed, PHYSICS.speed.minimumBoardSpeed, PHYSICS.speed.maximum),
    acceleration: clamp(acceleration, min, max),
    handling: clamp(handling, min, max),
    stability: clamp(stability, min, max),
    recovery: clamp(recovery, min, max),
    landingControl: clamp(landingControl, min, max),
  };
  const pushPeriod = PHYSICS.launch.period * (entry.isPlayer ? 1 : profile.launchPeriod);
  const kicks = entry.isPlayer ? 3 : profile.kicks;
  return {
    id: entry.id, name: entry.name, isPlayer: entry.isPlayer, grid, board, performance,
    s: entry.start[0], lat: entry.start[1], heading: 0, drift: new THREE.Vector3(), speed: 0, y: 0, vy: 0,
    air: false, rampAir: false, steer: 0, tuck: false, tuckAmount: 0, braking: "none" as Braking,
    crashed: false, fenceContact: false, riderContacts: new Set<RacerId>(), recovery: 0, remounting: false, recoveryOffRoad: false,
    contactCooldown: 0, impactLean: 0,
    finished: false, finishLocked: false, finishTime: 0, finishElapsed: 0, coastRate: 0, place: grid + 1,
    boost: 0, speedBooster: 0, magnet: 0, nearMiss: 0, drafting: false, pad: null as RaceCourse["boosts"][number] | null,
    push: kicks * pushPeriod, kicks, pushPeriod, pushCooldown: kicks * pushPeriod + PHYSICS.riding.pushCooldown,
    landTimer: 0, jumpTimer: 0,
    lineBias: entry.lineBias, profile, random: mulberry32(811 + grid), nextDecision: 0, mistakeUntil: 0,
    obstacleContacts: new Set<Obstacle>(), nearMisses: new Set<Obstacle>(),
    deflection: undefined as Deflection | undefined,
  };
}

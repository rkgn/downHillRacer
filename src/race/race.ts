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
type Impact = "light" | "scrape" | "rider" | "direct";

export type RaceEvent =
  | { type: "boost" | "magnet" | "land" | "crash" | "finish" | "nearMiss"; id: RacerId }
  | { type: "coin"; id: RacerId; position: THREE.Vector3; attracted: boolean }
  | { type: "bump"; id: RacerId; impact: Impact };

export class RaceSim {
  readonly racers = RACE_ROSTER.map((entry, i) => makeRacer(entry, i));
  time = 0;
  running = false;
  coins = 0;
  events: RaceEvent[] = [];
  private accumulated = 0;

  constructor(readonly course: RaceCourse, private readonly playerBoard?: SkateboardId) {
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
      && player.speedBooster === 0 && player.speed < player.performance.maxNormalSpeed;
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
      for (const racer of this.racers) this.advance(racer, step, input, autopilot);
      this.resolveRiderCollisions();
      const player = this.player;
      player.speedBooster = player.speedBooster > step + 1e-9 ? player.speedBooster - step : 0;
      player.magnet = player.magnet > step + 1e-9 ? player.magnet - step : 0;
      this.updatePlaces();
    }
  }

  worldOf(racer: Racer): { position: THREE.Vector3; tangent: THREE.Vector3; normal: THREE.Vector3; yaw: number } {
    const sample = this.course.sample(racer.s);
    const position = sample.position.addScaledVector(sample.normal, racer.lat);
    position.y = racer.y;
    const tangent = new THREE.Vector3(Math.sin(racer.heading), 0, Math.cos(racer.heading));
    const normal = new THREE.Vector3(tangent.z, 0, -tangent.x);
    // Pitch the camera with the grade along the rider's direction of travel.
    tangent.y = sample.tangent.y * tangent.dot(sample.tangent) / (1 - sample.tangent.y ** 2);
    tangent.normalize();
    return { position, tangent, normal, yaw: racer.heading };
  }

  alignForStart(racer: Racer): void {
    const { tangent } = this.course.sample(racer.s);
    racer.heading = Math.atan2(tangent.x, tangent.z);
    racer.drift.set(0, 0, 0);
  }

  recover(racer: Racer, offRoad = false): void {
    racer.crashed = true;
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
    const steer = racer.isPlayer && !autopilot ? -input.steer : this.aiSteer(racer);
    racer.steer = damp(racer.steer, steer, PHYSICS.steeringResponse, dt);
    this.integrateSpeed(racer, dt, steer);
    const from = this.course.worldPosition(previous, lateral);
    from.y = racer.y;
    const movement = this.travelVelocity(racer).multiplyScalar(dt);
    const to = from.clone().add(movement);
    this.projectPosition(racer, to);
    this.checkHazards(racer, previous, lateral, from, to, dt);
    if (racer.crashed) {
      // A fall before the line still requires a crossing after recovery.
      racer.s = Math.min(racer.s, this.course.finishS - 0.01);
      return;
    }
    this.updateElevation(racer, previous, lateral, dt, !racer.air);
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
    const lateral = this.chooseLane(racer, mistake);
    const look = Math.max(a.minSteerLook, racer.speed * a.steerLookSeconds);
    const target = this.course.worldPosition(racer.s + look, lateral);
    const position = this.course.worldPosition(racer.s, racer.lat);
    const error = Math.atan2(target.x - position.x, target.z - position.z) - racer.heading;
    return clamp(Math.atan2(Math.sin(error), Math.cos(error)) * a.headingGain, -1, 1);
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
    const grade = (this.course.roadHeight(racer.s - 0.5) - this.course.roadHeight(racer.s + 0.5)
      - this.course.rampGrade(racer.s, racer.lat)) * alongRoad;
    const normalLimit = Math.min(p.speed.maximum, performance.maxNormalSpeed + (racer.drafting ? p.draft.speedBonus : 0));
    const barrierContact = racer.scraping || [...racer.obstacleContacts].some((obstacle) => obstacle.kind === "barrier");
    const barrierLimit = barrierContact ? performance.maxNormalSpeed * p.collision.barrierSpeedFraction : Infinity;
    const target = Math.min(turnLimit, normalLimit, barrierLimit);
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
    if (boosterDriving && grounded && !barrierContact && racer.contactCooldown === 0 && racer.landTimer === 0
      && racer.speed < turnLimit) {
      const boostedTarget = Math.min(boardMax, turnLimit);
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
    const contactCeiling = Math.max(barrierLimit, racer.speed - p.collision.barrierDeceleration * dt);
    racer.speed = clamp(racer.speed + acceleration * dt, 0, Math.min(speedLimit, contactCeiling));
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

  private checkHazards(
    racer: Racer, previous: number, lateral: number, from: THREE.Vector3, to: THREE.Vector3, dt: number,
  ): void {
    const c = PHYSICS.collision;
    const course = this.course;
    if (Math.abs(lateral) > course.fenceLimit + c.fallOutMargin) {
      racer.s = previous;
      racer.lat = lateral;
      this.recover(racer, true);
      return;
    }

    to.y = racer.air ? racer.y + (racer.vy - PHYSICS.gravity * dt) * dt : course.groundHeight(racer.s, racer.lat);
    for (const obstacle of racer.obstacleContacts) {
      if (!withinObstacle(obstacle, from, c.contactRelease)) racer.obstacleContacts.delete(obstacle);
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
    if (first) this.resolveObstacle(racer, first.obstacle, first.hit, previous, lateral, from, to, dt, nearby);
    if (racer.crashed) return;

    if (Math.abs(racer.lat) < course.fenceLimit - c.contactRelease) racer.scraping = false;
    if (Math.abs(racer.lat) > course.fenceLimit) {
      const side = Math.sign(racer.lat);
      const { normal } = course.sample(racer.s);
      const velocity = this.travelVelocity(racer);
      const impact = Math.max(0, velocity.dot(normal) * side);
      racer.lat = side * course.fenceLimit;
      if (!racer.scraping) {
        const direct = impact >= c.fenceDirectMinSpeed && impact >= c.directThreshold * velocity.length();
        const [minLoss, maxLoss] = direct ? c.directLoss : c.scrapeLoss;
        const loss = lerp(minLoss, maxLoss, clamp(impact / c.fenceImpactScale, 0, 1));
        this.contact(racer, direct ? "direct" : "scrape", loss, -side);
        racer.drift.addScaledVector(normal, -side * impact * (1 + c.fenceRedirect));
        racer.scraping = true;
      }
    }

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

  private resolveObstacle(
    racer: Racer, obstacle: Obstacle, hit: ObstacleHit, previous: number, lateral: number,
    from: THREE.Vector3, to: THREE.Vector3, dt: number, nearby: readonly Obstacle[],
  ): void {
    const c = PHYSICS.collision;
    const movement = to.clone().sub(from);
    const normalSpeed = Math.max(0, -movement.dot(hit.normal) / dt);
    const angle = movement.lengthSq() > 0 ? normalSpeed * dt / movement.length() : 0;
    const barrierFront = Math.abs(hit.normal.dot(obstacle.forward)) >= c.directThreshold;
    const direct = angle >= c.directThreshold && (obstacle.kind !== "barrier" || barrierFront);
    racer.s = lerp(previous, racer.s, hit.fraction);
    racer.lat = lerp(lateral, racer.lat, hit.fraction);
    const atContact = from.clone().lerp(to, hit.fraction).add(hit.separation);
    this.projectPosition(racer, atContact);
    const firstContact = !racer.obstacleContacts.has(obstacle);
    racer.obstacleContacts.add(obstacle);
    racer.nearMisses.add(obstacle);

    if (firstContact && direct && normalSpeed >= c.fallImpact[obstacle.kind]) {
      racer.y = racer.air ? atContact.y : this.course.groundHeight(racer.s, racer.lat);
      this.recover(racer);
      return;
    }

    const sample = this.course.sample(racer.s);
    const normalSide = hit.normal.dot(sample.normal);
    const forward = new THREE.Vector3(Math.sin(racer.heading), 0, Math.cos(racer.heading));
    const velocity = this.travelVelocity(racer);
    velocity.addScaledVector(hit.normal, -Math.min(0, velocity.dot(hit.normal)));
    racer.speed = Math.max(0, velocity.dot(forward));
    racer.drift.copy(velocity).addScaledVector(forward, -racer.speed);

    let remaining = 1 - hit.fraction;
    if (firstContact) {
      const impact = obstacle.kind === "cone" ? "light"
        : direct ? "direct" : obstacle.kind === "barrier" ? "scrape" : "light";
      const [minLoss, maxLoss] = impact === "direct" ? c.directLoss : impact === "scrape" ? c.scrapeLoss : c.lightLoss;
      const loss = lerp(minLoss, maxLoss, clamp(normalSpeed / c.impactScale, 0, 1));
      const side = Math.sign(normalSide) || Math.sign(racer.lat - obstacle.lat) || Math.sign(racer.steer) || (racer.lat > 0 ? -1 : 1);
      const appliedLoss = this.contact(racer, impact, loss, side);
      racer.drift.addScaledVector(sample.normal, side * c.lateralBump);
      remaining *= 1 - appliedLoss;
    }
    // Spend the remainder of the step sliding along the face when that path stays clear.
    const side = hit.separation.normalize();
    movement.y = 0;
    movement.addScaledVector(side, -Math.min(0, movement.dot(side)));
    const slideEnd = atContact.clone().addScaledVector(movement, remaining);
    if (!nearby.some((other) => sweepObstacle(other, atContact, slideEnd))) this.projectPosition(racer, slideEnd);
  }

  private projectPosition(racer: Racer, point: THREE.Vector3): void {
    // Race progress and pickups use road coordinates. The destination comes from world-space motion.
    const course = this.course;
    const interval = 0.1;
    for (let i = 0; i < 3; i++) {
      const sample = course.sample(racer.s);
      const offset = point.clone().sub(sample.position);
      racer.lat = offset.dot(sample.normal);
      const forward = -offset.x * sample.normal.z + offset.z * sample.normal.x;
      if (Math.abs(forward) < 1e-6 || i === 2) break;
      const before = Math.max(0, racer.s - interval);
      const after = Math.min(course.length, racer.s + interval);
      const alongRoad = course.worldPosition(after, racer.lat).sub(course.worldPosition(before, racer.lat));
      const length = -alongRoad.x * sample.normal.z + alongRoad.z * sample.normal.x;
      if (length <= 1e-9) break;
      const next = clamp(racer.s + forward * (after - before) / length, 0, course.length);
      if (next === racer.s) break;
      racer.s = next;
    }
  }

  private contact(racer: Racer, impact: Impact, loss: number, side: number): number {
    const c = PHYSICS.collision;
    const appliedLoss = impact === "direct" ? loss : Math.min(1, loss / racer.performance.stability);
    racer.contactCooldown = c.cooldown;
    racer.impactLean = -side * (impact === "direct" ? c.directLean : c.bumpLean);
    racer.speed *= 1 - appliedLoss;
    if (impact === "rider") racer.drift.addScaledVector(this.course.sample(racer.s).normal, side * c.lateralBump);
    this.events.push({ type: "bump", id: racer.id, impact });
    return appliedLoss;
  }

  private remount(racer: Racer): void {
    const c = PHYSICS.collision;
    const preferred = racer.recoveryOffRoad ? 0 : racer.lat;
    const limit = this.course.definition.roadHalf - PHYSICS.ai.edgeMargin;
    let laneChoice: number | undefined;
    let nearestClear = Infinity;
    const laneCount = Math.floor(limit / PHYSICS.ai.laneStep);
    for (let i = -laneCount; i <= laneCount; i++) {
      const lane = i * PHYSICS.ai.laneStep;
      const distance = Math.abs(lane - preferred);
      if (distance >= nearestClear) continue;
      const from = this.course.worldPosition(racer.s, lane);
      const to = this.course.worldPosition(racer.s + c.remountClearance, lane);
      const blocked = this.course.obstacles.some((obstacle) => {
        const reach = 2 * (obstacle.halfLength + c.riderHalfLength + c.remountClearance);
        return Math.abs(obstacle.s - racer.s) <= reach
          && (withinObstacle(obstacle, from, c.remountClearance) || sweepObstacle(obstacle, from, to) !== null);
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
    racer.scraping = false;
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
      racer.lat = clamp(racer.lat, -this.course.fenceLimit, this.course.fenceLimit);
      racer.speed = speed;
    } else {
      racer.speed = 0;
    }
    this.updateElevation(racer, previous, racer.lat, dt, false);
  }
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
    crashed: false, scraping: false, riderContacts: new Set<RacerId>(), recovery: 0, remounting: false, recoveryOffRoad: false,
    contactCooldown: 0, impactLean: 0,
    finished: false, finishLocked: false, finishTime: 0, finishElapsed: 0, coastRate: 0, place: grid + 1,
    boost: 0, speedBooster: 0, magnet: 0, nearMiss: 0, drafting: false, pad: null as RaceCourse["boosts"][number] | null,
    push: kicks * pushPeriod, kicks, pushPeriod, pushCooldown: kicks * pushPeriod + PHYSICS.riding.pushCooldown,
    landTimer: 0, jumpTimer: 0,
    lineBias: entry.lineBias, profile, random: mulberry32(811 + grid), nextDecision: 0, mistakeUntil: 0,
    obstacleContacts: new Set<Obstacle>(), nearMisses: new Set<Obstacle>(),
  };
}

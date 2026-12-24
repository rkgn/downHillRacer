import * as THREE from "three";
import { clamp, mulberry32 } from "../shared/math";

import type { CourseDefinition, ObstacleKind } from "../content/levels";
import { PHYSICS } from "../config/gameplay";

export type Obstacle = {
  kind: ObstacleKind;
  s: number;
  lat: number;
  radius: number;
  height: number;
};

export type BoostPad = { s: number; lat: number; halfWidth: number; halfLength: number };
export type CoinPickup = { s: number; lat: number; taken: boolean };

export type TrackSample = {
  s: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
};

export class RaceCourse {
  readonly curve: THREE.CatmullRomCurve3;
  readonly length: number;
  readonly samples: TrackSample[] = [];
  readonly obstacles: Obstacle[] = [];
  readonly boosts: BoostPad[] = [];
  readonly coins: CoinPickup[] = [];
  readonly rampStart: number;
  readonly rampEnd: number;
  readonly rampHeight: number;
  readonly finishS: number;

  constructor(readonly definition: CourseDefinition) {
    const { spline, bends, sampleStep, finishInset, ramp } = definition;
    const [[primaryFrequency, primaryAmplitude], [secondaryFrequency, secondaryAmplitude]] = bends;
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= spline.segments; i++) {
      const t = i / spline.segments;
      const z = i * spline.stride;
      const x = Math.sin(i * primaryFrequency) * primaryAmplitude + Math.sin(i * secondaryFrequency) * secondaryAmplitude;
      const y = spline.elevation - t * spline.descent;
      points.push(new THREE.Vector3(x, y, z));
    }
    this.curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", spline.tension);
    this.length = this.curve.getLength();
    this.finishS = this.length - finishInset;
    this.rampStart = this.length * ramp.fraction;
    this.rampEnd = this.rampStart + ramp.length;
    this.rampHeight = ramp.height;

    const count = Math.ceil(this.length / sampleStep);
    for (let i = 0; i <= count; i++) {
      const s = Math.min(this.length, i * sampleStep);
      this.samples.push(this.sampleAt(s));
    }

    this.placeFeatures();
  }

  sampleAt(s: number): TrackSample {
    const u = clamp(s / this.length, 0, 1);
    const position = this.curve.getPointAt(u);
    const tangent = this.curve.getTangentAt(u).normalize();
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tangent);
    if (normal.lengthSq() < 1e-6) normal.set(1, 0, 0);
    normal.normalize();
    return { s, position, tangent, normal };
  }

  sample(s: number): TrackSample {
    const clamped = clamp(s, 0, this.length);
    const f = clamped / this.definition.sampleStep;
    const i = Math.min(this.samples.length - 2, Math.max(0, Math.floor(f)));
    const a = this.samples[i];
    const b = this.samples[i + 1];
    const t = clamp(f - i, 0, 1);
    const position = a.position.clone().lerp(b.position, t);
    const tangent = a.tangent.clone().lerp(b.tangent, t).normalize();
    const normal = a.normal.clone().lerp(b.normal, t).normalize();
    return { s: clamped, position, tangent, normal };
  }

  worldPosition(s: number, lat: number, height = 0): THREE.Vector3 {
    const sample = this.sample(s);
    return sample.position
      .clone()
      .addScaledVector(sample.normal, lat)
      .add(new THREE.Vector3(0, height, 0));
  }

  groundHeight(s: number, lat: number): number {
    const road = this.sample(s).position.y + 0.07;
    return road + this.rampLift(s, lat);
  }

  rampLift(s: number, lat: number): number {
    if (s < this.rampStart || s > this.rampEnd) return 0;
    if (Math.abs(lat) > this.definition.ramp.halfWidth) return 0;
    const t = (s - this.rampStart) / (this.rampEnd - this.rampStart);
    const edge = 1 - Math.max(0, (Math.abs(lat) - this.definition.ramp.flatHalfWidth) / this.definition.ramp.edgeWidth);
    return this.rampHeight * t * t * edge;
  }

  onRamp(s: number, lat: number): boolean {
    return s >= this.rampStart && s <= this.rampEnd && Math.abs(lat) <= this.definition.ramp.aiHalfWidth;
  }

  racingLine(s: number, bias: number): number {
    const line = PHYSICS.ai.racingLine;
    const preferredLimit = this.definition.roadHalf - line.preferredMargin;
    const preferred = clamp(Math.sin(s * line.frequency) * line.amplitude + bias, -preferredLimit, preferredLimit);
    const blocked: Array<[number, number]> = [];
    for (const obstacle of this.obstacles) {
      const ds = obstacle.s - s;
      if (ds < -line.obstacleBehind || ds > line.obstacleAhead) continue;
      const gap = obstacle.radius + PHYSICS.collision.riderRadius + line.obstacleClearance;
      blocked.push([obstacle.lat - gap, obstacle.lat + gap]);
    }
    if (blocked.length === 0) return preferred;
    blocked.sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [];
    for (const span of blocked) {
      const last = merged[merged.length - 1];
      if (!last || span[0] > last[1] + line.mergeGap) merged.push([span[0], span[1]]);
      else last[1] = Math.max(last[1], span[1]);
    }
    const clear = (lat: number) => merged.every((span) => lat < span[0] || lat > span[1]);
    if (clear(preferred)) return preferred;
    let best = preferred;
    let bestDist = Infinity;
    for (const span of merged) {
      for (const candidate of [span[0] - line.candidateOffset, span[1] + line.candidateOffset]) {
        const lat = clamp(candidate, -(this.definition.roadHalf - PHYSICS.ai.edgeMargin), this.definition.roadHalf - PHYSICS.ai.edgeMargin);
        if (!clear(lat)) continue;
        const dist = Math.abs(lat - preferred);
        if (dist < bestDist) {
          best = lat;
          bestDist = dist;
        }
      }
    }
    return best;
  }

  private placeFeatures(): void {
    const { obstacles, boosts, boostHalfWidth, boostHalfLength, coins } = this.definition;
    for (const [kind, fraction, lat, radius, height] of obstacles) {
      this.obstacles.push({ kind, s: this.length * fraction, lat, radius, height });
    }
    for (const [fraction, lat] of boosts) {
      this.boosts.push({ s: this.length * fraction, lat, halfWidth: boostHalfWidth, halfLength: boostHalfLength });
    }
    const rng = mulberry32(coins.seed);
    for (let i = 0; i < coins.count; i++) {
      const s = this.length * (coins.first + i * coins.spacing);
      this.coins.push({ s, lat: (rng() - 0.5) * coins.spread, taken: false });
    }
  }
}

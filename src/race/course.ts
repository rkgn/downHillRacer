import * as THREE from "three";
import { clamp, mulberry32 } from "../shared/math";
import { PHYSICS } from "../config/gameplay";
import { FENCE_POST_WIDTH } from "../config/rendering";
import type { CourseDefinition } from "../content/levels";
import { makeObstacle, type Obstacle } from "./obstacles";

export type BoostPad = { s: number; lat: number; halfWidth: number; halfLength: number };
type Pickup = { s: number; lat: number; taken: boolean };
export type CoinAttraction = {
  origin: THREE.Vector3;
  position: THREE.Vector3;
  initialDistance: number;
  progress: number;
  side: number;
};
export type CoinPickup = Pickup & { attraction?: CoinAttraction };
export const COIN_HEIGHT = 0.7;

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
  readonly magnets: Pickup[];
  readonly rampStart: number;
  readonly rampEnd: number;
  readonly rampHeight: number;
  readonly finishS: number;
  readonly fenceLimit: number;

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
    this.magnets = (definition.magnets ?? []).map(([fraction, lat]) => ({ s: fraction * this.length, lat, taken: false }));
    this.finishS = this.length - finishInset;
    this.rampStart = this.length * ramp.fraction;
    this.rampEnd = this.rampStart + ramp.length;
    this.rampHeight = ramp.height;
    this.fenceLimit = definition.fenceOffset - FENCE_POST_WIDTH / 2 - PHYSICS.collision.riderHalfWidth;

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
    const t = (clamped - a.s) / (b.s - a.s);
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

  roadHeight(s: number): number {
    const distance = clamp(s, 0, this.length);
    const i = Math.min(this.samples.length - 2, Math.floor(distance / this.definition.sampleStep));
    const a = this.samples[i];
    const b = this.samples[i + 1];
    return THREE.MathUtils.lerp(a.position.y, b.position.y, (distance - a.s) / (b.s - a.s));
  }

  groundHeight(s: number, lat: number): number {
    const road = this.roadHeight(s) + 0.07;
    return road + this.rampLift(s, lat);
  }

  rampLift(s: number, lat: number): number {
    if (s < this.rampStart || s > this.rampEnd) return 0;
    if (Math.abs(lat) > this.definition.ramp.halfWidth) return 0;
    const t = (s - this.rampStart) / (this.rampEnd - this.rampStart);
    const edge = 1 - Math.max(0, (Math.abs(lat) - this.definition.ramp.flatHalfWidth) / this.definition.ramp.edgeWidth);
    return this.rampHeight * t * t * edge;
  }

  rampGrade(s: number, lat: number): number {
    if (s <= this.rampStart || s > this.rampEnd) return 0;
    return 2 * this.rampLift(s, lat) / (s - this.rampStart);
  }

  private placeFeatures(): void {
    const { obstacles, boosts, boostHalfWidth, boostHalfLength, coins } = this.definition;
    for (const [kind, fraction, lat] of obstacles) {
      const s = this.length * fraction;
      const { position, normal } = this.sample(s);
      this.obstacles.push(makeObstacle(kind, s, lat, position.addScaledVector(normal, lat), normal));
    }
    for (const [fraction, lat] of boosts) {
      this.boosts.push({ s: this.length * fraction, lat, halfWidth: boostHalfWidth, halfLength: boostHalfLength });
    }
    const rng = mulberry32(coins.seed);
    for (let i = 0; i < coins.count; i++) {
      const s = this.length * (coins.first + i * coins.spacing);
      this.coins.push({ s, lat: (rng() - 0.5) * coins.spread, taken: false });
    }
    const trail = this.definition.magnetCoinTrail;
    if (!trail || trail.spacingMetres <= 0 || trail.lateralOffsets.length === 0) return;
    for (const magnet of this.magnets) {
      const end = Math.min(this.finishS, magnet.s + trail.lengthMetres);
      const first = magnet.s + trail.firstMetres;
      for (let i = 0; first + i * trail.spacingMetres < end; i++) {
        const s = first + i * trail.spacingMetres;
        const lat = magnet.lat + trail.lateralOffsets[i % trail.lateralOffsets.length];
        this.coins.push({ s, lat, taken: false });
      }
    }
  }
}

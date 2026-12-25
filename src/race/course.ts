import * as THREE from "three";
import { clamp, mulberry32 } from "../shared/math";
import { PHYSICS } from "../config/gameplay";
import { ALPINE_ART, FENCE_POST_WIDTH } from "../config/rendering";
import type { CourseDefinition } from "../content/levels";
import { makeObstacle, type Obstacle } from "./obstacles";
import { compileRoad, type TrackSample } from "./road";
import { compileEnvironmentZones, environmentBlendAt } from "../content/environments";
export type { TrackSample } from "./road";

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

export class RaceCourse {
  private readonly curve?: THREE.CatmullRomCurve3;
  readonly sections: ReturnType<typeof compileRoad>;
  readonly length: number;
  readonly environments?: ReturnType<typeof compileEnvironmentZones>;
  readonly samples: TrackSample[] = [];
  readonly obstacles: Obstacle[] = [];
  readonly boosts: BoostPad[] = [];
  readonly coins: CoinPickup[] = [];
  readonly magnets: Pickup[];
  readonly rampStart: number;
  readonly rampEnd: number;
  readonly rampHeight: number;
  readonly finishS: number;
  private readonly baselineHalfWidth: number;
  private readonly fenceClearance: number;

  constructor(readonly definition: CourseDefinition) {
    const { sampleStep, finishInset, ramp } = definition;
    if (!Number.isFinite(sampleStep) || sampleStep <= 0) throw new Error("Invalid road sample step");
    this.sections = definition.road ? compileRoad(definition.road) : [];
    if (definition.road) {
      this.baselineHalfWidth = definition.road.initial.halfWidth;
      this.fenceClearance = definition.fenceClearance;
      this.length = this.sections[this.sections.length - 1].end;
    } else {
      const { spline, bends, roadHalf, fenceOffset } = definition;
      this.baselineHalfWidth = roadHalf;
      this.fenceClearance = fenceOffset - roadHalf;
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
    }
    if (definition.environments) this.environments = compileEnvironmentZones(definition.environments, this.length);
    this.magnets = (definition.magnets ?? []).map(([fraction, lat]) => ({ s: fraction * this.length, lat, taken: false }));
    this.finishS = this.length - finishInset;
    this.rampStart = ramp ? this.length * ramp.fraction : Infinity;
    this.rampEnd = this.rampStart + (ramp?.length ?? 0);
    this.rampHeight = ramp?.height ?? 0;

    const count = Math.ceil(this.length / sampleStep);
    const stations = Array.from({ length: count + 1 }, (_, i) => Math.min(this.length, i * sampleStep));
    stations.push(...this.sections.map(section => section.end));
    for (const { start, end, to } of this.environments?.transitions ?? []) stations.push(start, to.start, end);
    for (const s of [...new Set(stations)].sort((a, b) => a - b)) this.samples.push(this.sampleAt(s));

    this.placeFeatures();
  }

  sectionAt(s: number) {
    return this.sections.find(section => s < section.end) ?? this.sections[this.sections.length - 1];
  }

  environmentAt(s: number) {
    if (this.environments) return environmentBlendAt(this.environments, s);
  }

  private sampleAt(s: number): TrackSample {
    if (!this.curve) return this.sectionAt(s)!.sampleAt(s);
    const u = clamp(s / this.length, 0, 1);
    const position = this.curve.getPointAt(u);
    const tangent = this.curve.getTangentAt(u).normalize();
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tangent);
    if (normal.lengthSq() < 1e-6) normal.set(1, 0, 0);
    normal.normalize();
    return { s, position, tangent, normal, halfWidth: this.baselineHalfWidth, crossfall: 0 };
  }

  sampleIndex(s: number): number {
    if (this.curve && !this.environments) return Math.min(this.samples.length - 2, Math.floor(s / this.definition.sampleStep));
    let low = 0;
    let high = this.samples.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >>> 1;
      if (this.samples[mid].s <= s) low = mid;
      else high = mid;
    }
    return low;
  }

  sample(s: number): TrackSample {
    const clamped = clamp(s, 0, this.length);
    const i = this.sampleIndex(clamped);
    const a = this.samples[i];
    const b = this.samples[i + 1];
    const t = (clamped - a.s) / (b.s - a.s);
    const position = a.position.clone().lerp(b.position, t);
    const tangent = a.tangent.clone().lerp(b.tangent, t).normalize();
    const normal = a.normal.clone().lerp(b.normal, t).normalize();
    return {
      s: clamped, position, tangent, normal,
      halfWidth: THREE.MathUtils.lerp(a.halfWidth, b.halfWidth, t),
      crossfall: THREE.MathUtils.lerp(a.crossfall, b.crossfall, t),
    };
  }

  worldPosition(s: number, lat: number, height = 0): THREE.Vector3 {
    return this.offsetPosition(this.sample(s), lat, height);
  }

  offsetPosition(sample: TrackSample, lat: number, height = 0, target = new THREE.Vector3()): THREE.Vector3 {
    target.copy(sample.position).addScaledVector(sample.normal, lat);
    target.y += lat * sample.crossfall + height;
    return target;
  }

  halfWidth(s: number): number {
    if (this.curve) return this.baselineHalfWidth;
    const distance = clamp(s, 0, this.length);
    const i = this.sampleIndex(distance);
    const a = this.samples[i];
    const b = this.samples[i + 1];
    return THREE.MathUtils.lerp(a.halfWidth, b.halfWidth, (distance - a.s) / (b.s - a.s));
  }

  fenceOffset(s: number): number {
    return this.halfWidth(s) + this.fenceClearance;
  }

  fenceInnerEdge(s: number): number {
    return this.fenceOffset(s) - FENCE_POST_WIDTH / 2;
  }

  fenceLimitAt(s: number, heading?: number, side = 1): number {
    const edge = this.fenceInnerEdge(s);
    const { riderHalfLength, riderHalfWidth, skin } = PHYSICS.collision;
    if (heading === undefined) return edge - riderHalfWidth;

    // In plan view the far corner of a turning board reaches the fence before its centre does.
    // Use the local barrier direction, which can differ from the centreline on a taper.
    const before = Math.max(0, s - riderHalfLength);
    const after = Math.min(this.length, s + riderHalfLength);
    const direction = this.worldPosition(after, side * this.fenceInnerEdge(after))
      .sub(this.worldPosition(before, side * this.fenceInnerEdge(before)));
    const fenceHeading = Math.atan2(direction.x, direction.z);
    const { normal } = this.sample(s);
    const alignment = Math.cos(fenceHeading - Math.atan2(-normal.z, normal.x));
    const angle = heading - fenceHeading;
    const reach = Math.abs(Math.sin(angle)) * riderHalfLength + Math.abs(Math.cos(angle)) * riderHalfWidth;
    return alignment > 0 ? Math.max(0, edge - reach / alignment - skin) : 0;
  }

  narrowingFenceLimit(s: number): number {
    const limit = this.fenceLimitAt(s);
    if (this.curve) return limit;
    const half = this.halfWidth(s);
    let width = half;
    for (let i = this.sampleIndex(s) + 1; i < this.samples.length && this.samples[i].halfWidth < width; i++) {
      width = this.samples[i].halfWidth;
    }
    return limit - (half - width);
  }

  get fenceLimit(): number {
    return this.fenceLimitAt(0);
  }

  roadHeight(s: number, lat = 0): number {
    const distance = clamp(s, 0, this.length);
    const i = this.sampleIndex(distance);
    const a = this.samples[i];
    const b = this.samples[i + 1];
    return THREE.MathUtils.lerp(a.position.y + lat * a.crossfall, b.position.y + lat * b.crossfall, (distance - a.s) / (b.s - a.s));
  }

  groundHeight(s: number, lat: number): number {
    const road = this.roadHeight(s, lat) + 0.07;
    return road + this.rampLift(s, lat);
  }

  surfaceSlopes(s: number, lat: number, heading: number, sample = this.sample(s)) {
    const before = this.worldPosition(s - 0.37, lat);
    const after = this.worldPosition(s + 0.37, lat);
    const along = (after.y - before.y) / Math.hypot(after.x - before.x, after.z - before.z) + this.rampGrade(s, lat);
    const rampSide = this.rampLift(s, lat) > 0 ? (this.rampLift(s, lat + 0.01) - this.rampLift(s, lat - 0.01)) / 0.02 : 0;
    const crossfall = sample.crossfall + rampSide;
    const yaw = heading - Math.atan2(-sample.normal.z, sample.normal.x);
    return {
      forward: along * Math.cos(yaw) + crossfall * Math.sin(yaw),
      side: crossfall * Math.cos(yaw) - along * Math.sin(yaw),
    };
  }

  surfaceRotation(s: number, lat: number, heading: number): THREE.Quaternion {
    const slopes = this.surfaceSlopes(s, lat, heading);
    const forward = new THREE.Vector3(Math.sin(heading), slopes.forward, Math.cos(heading)).normalize();
    const right = new THREE.Vector3(Math.cos(heading), slopes.side, -Math.sin(heading));
    const up = new THREE.Vector3().crossVectors(forward, right).normalize();
    right.crossVectors(up, forward);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, forward));
  }

  // Local inverse of the plan-view ribbon, seeded with the caller's station.
  projectPosition(s: number, point: THREE.Vector3): { s: number; lat: number } {
    const interval = 0.1;
    let lat = 0;
    for (let i = 0; i < 3; i++) {
      const sample = this.sample(s);
      const offset = point.clone().sub(sample.position);
      lat = offset.dot(sample.normal);
      const forward = -offset.x * sample.normal.z + offset.z * sample.normal.x;
      if (Math.abs(forward) < 1e-6 || i === 2) break;
      const before = Math.max(0, s - interval);
      const after = Math.min(this.length, s + interval);
      const along = this.worldPosition(after, lat).sub(this.worldPosition(before, lat));
      const span = -along.x * sample.normal.z + along.z * sample.normal.x;
      if (span <= 1e-9) break;
      const next = clamp(s + forward * (after - before) / span, 0, this.length);
      if (next === s) break;
      s = next;
    }
    return { s, lat };
  }

  rampLift(s: number, lat: number): number {
    const ramp = this.definition.ramp;
    if (!ramp || s < this.rampStart || s > this.rampEnd || Math.abs(lat) > ramp.halfWidth) return 0;
    const t = (s - this.rampStart) / (this.rampEnd - this.rampStart);
    const edge = 1 - Math.max(0, (Math.abs(lat) - ramp.flatHalfWidth) / ramp.edgeWidth);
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
      const sample = this.sample(s);
      const yaw = Math.atan2(-sample.normal.z, sample.normal.x);
      const rotation = this.sections.length ? this.surfaceRotation(s, lat, yaw) : undefined;
      const height = this.sections.length ? ALPINE_ART.road.height : 0;
      this.obstacles.push(makeObstacle(kind, s, lat, this.offsetPosition(sample, lat, height), sample.normal, rotation));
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

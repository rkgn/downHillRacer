import * as THREE from "three";
import { clamp, mulberry32 } from "../shared/math";

export const ROAD_HALF = 4.15;
export const FENCE_LAT = 4.55;
export const RIDER_RADIUS = 0.48;

export type ObstacleKind = "barrier" | "cone" | "log" | "hay" | "rock";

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
  readonly rampHeight = 1.85;
  readonly finishS: number;

  constructor() {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      const z = i * 46;
      const x = Math.sin(i * 0.62) * 26 + Math.sin(i * 1.35) * 11;
      const y = 52 - t * 46;
      points.push(new THREE.Vector3(x, y, z));
    }
    this.curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.35);
    this.length = this.curve.getLength();
    this.finishS = this.length - 8;
    this.rampStart = this.length * 0.40;
    this.rampEnd = this.rampStart + 11;

    const step = 2;
    const count = Math.ceil(this.length / step);
    for (let i = 0; i <= count; i++) {
      const s = Math.min(this.length, i * step);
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
    const f = clamped / 2;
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
    if (Math.abs(lat) > 2.7) return 0;
    const t = (s - this.rampStart) / (this.rampEnd - this.rampStart);
    const edge = 1 - Math.max(0, (Math.abs(lat) - 2.15) / 0.55);
    return this.rampHeight * t * t * edge;
  }

  onRamp(s: number, lat: number): boolean {
    return s >= this.rampStart && s <= this.rampEnd && Math.abs(lat) <= 2.55;
  }

  racingLine(s: number, bias: number): number {
    const preferred = clamp(Math.sin(s * 0.018) * 0.45 + bias, -(ROAD_HALF - 0.85), ROAD_HALF - 0.85);
    const blocked: Array<[number, number]> = [];
    for (const obstacle of this.obstacles) {
      const ds = obstacle.s - s;
      if (ds < -1.2 || ds > 42) continue;
      const gap = obstacle.radius + RIDER_RADIUS + 0.85;
      blocked.push([obstacle.lat - gap, obstacle.lat + gap]);
    }
    if (blocked.length === 0) return preferred;
    blocked.sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [];
    for (const span of blocked) {
      const last = merged[merged.length - 1];
      if (!last || span[0] > last[1] + 0.15) merged.push([span[0], span[1]]);
      else last[1] = Math.max(last[1], span[1]);
    }
    const clear = (lat: number) => merged.every((span) => lat < span[0] || lat > span[1]);
    if (clear(preferred)) return preferred;
    let best = preferred;
    let bestDist = Infinity;
    for (const span of merged) {
      for (const candidate of [span[0] - 0.2, span[1] + 0.2]) {
        const lat = clamp(candidate, -(ROAD_HALF - 0.8), ROAD_HALF - 0.8);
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
    const L = this.length;
    const add = (kind: ObstacleKind, frac: number, lat: number, radius: number, height: number) => {
      this.obstacles.push({ kind, s: L * frac, lat, radius, height });
    };
    add("cone", 0.10, -2.15, 0.42, 0.7);
    add("cone", 0.108, -1.15, 0.42, 0.7);
    add("hay", 0.145, 0.05, 0.82, 0.9);
    add("hay", 0.17, 2.05, 0.8, 0.9);
    add("barrier", 0.24, -1.85, 1.05, 1.05);
    add("log", 0.31, 1.9, 0.95, 0.55);
    add("rock", 0.35, -2.45, 0.65, 0.8);
    add("hay", 0.50, -2.05, 0.8, 0.9);
    add("cone", 0.56, 1.9, 0.42, 0.7);
    add("cone", 0.568, 2.55, 0.42, 0.7);
    add("barrier", 0.60, 0.0, 1.05, 1.05);
    add("barrier", 0.63, 1.85, 1.05, 1.05);
    add("log", 0.70, -1.9, 0.95, 0.55);
    add("hay", 0.735, 0.1, 0.82, 0.9);
    add("hay", 0.76, 2.05, 0.8, 0.9);
    add("barrier", 0.83, -1.7, 1.05, 1.05);
    add("cone", 0.88, 2.15, 0.42, 0.7);
    add("rock", 0.91, -2.4, 0.65, 0.8);

    const boost = (frac: number, lat: number) => {
      this.boosts.push({ s: L * frac, lat, halfWidth: 1.15, halfLength: 2.4 });
    };
    boost(0.14, 1.6);
    boost(0.28, -1.7);
    boost(0.47, 0.2);
    boost(0.60, -1.5);
    boost(0.79, 0.4);
    boost(0.93, 1.2);

    const rng = mulberry32(19);
    for (let i = 0; i < 14; i++) {
      const s = L * (0.08 + i * 0.06);
      this.coins.push({ s, lat: (rng() - 0.5) * 3.2, taken: false });
    }
  }
}

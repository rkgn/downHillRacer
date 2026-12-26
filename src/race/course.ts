import * as THREE from "three";
import { clamp, mulberry32 } from "../shared/math";
import { COLLECTIBLES, PHYSICS, POWER_UPS } from "../config/gameplay";
import { ALPINE_ART, FENCE_POST_WIDTH } from "../config/rendering";
import type { AdvancedRampDefinition, CourseDefinition, RampDefinition } from "../content/levels";
import { makeObstacle, withinObstacle, type Obstacle } from "./obstacles";
import { compileRoad, type TrackSample } from "./road";
import { compileStages, JUMP_TRICKS, referenceFlight, type Gap } from "./stages";
import { compileEnvironmentZones, environmentBlendAt } from "../content/environments";
export type { TrackSample } from "./road";

export type BoostPad = { s: number; lat: number; halfWidth: number; halfLength: number };
export type ConnectedRamp = Readonly<{ start: number; end: number; shape: RampDefinition; advanced?: AdvancedRampDefinition }>;
type Pickup = { s: number; lat: number; position: THREE.Vector3; airborne: boolean; taken: boolean };
export type CoinAttraction = {
  origin: THREE.Vector3;
  position: THREE.Vector3;
  initialDistance: number;
  progress: number;
  side: number;
  rightX: number;
  rightZ: number;
};
export type CoinPickup = Pickup & { attraction?: CoinAttraction };
export type PickupCell = { coins: CoinPickup[]; magnets: Pickup[] };

export class RaceCourse {
  private readonly curve?: THREE.CatmullRomCurve3;
  readonly sections: ReturnType<typeof compileRoad>;
  readonly layout?: ReturnType<typeof compileStages>;
  readonly gaps: readonly Gap[];
  readonly length: number;
  readonly environments?: ReturnType<typeof compileEnvironmentZones>;
  readonly samples: TrackSample[] = [];
  readonly fenceRows: { s: number; left: THREE.Vector3; right: THREE.Vector3; kit: boolean }[] = [];
  readonly guardrailStarts: number[] = [];
  readonly obstacles: Obstacle[] = [];
  readonly boosts: BoostPad[] = [];
  readonly coins: CoinPickup[] = [];
  readonly magnets: Pickup[] = [];
  private readonly pickupGrid = new Map<number, Map<number, PickupCell>>();
  readonly rampStart: number;
  readonly rampEnd: number;
  readonly rampHeight: number;
  readonly ramps: readonly ConnectedRamp[];
  readonly finishS: number;
  private readonly baselineHalfWidth: number;
  private readonly fenceClearance: number;

  constructor(readonly definition: CourseDefinition) {
    const { sampleStep, finishInset, ramp } = definition;
    if (!Number.isFinite(sampleStep) || sampleStep <= 0) throw new Error("Invalid road sample step");
    this.layout = definition.stages && compileStages(definition.stages);
    this.gaps = this.layout?.gaps ?? [];
    this.sections = this.layout?.sections ?? (definition.road ? compileRoad(definition.road) : []);
    if (definition.road || definition.stages) {
      this.baselineHalfWidth = (definition.road ?? definition.stages).initial.halfWidth;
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
    const zones = this.layout?.environments ?? definition.environments;
    if (zones) this.environments = compileEnvironmentZones(zones, this.length);
    this.finishS = this.length - finishInset;
    this.rampStart = ramp ? this.length * ramp.fraction : Infinity;
    this.rampEnd = this.rampStart + (ramp?.length ?? 0);
    this.rampHeight = ramp?.height ?? 0;
    const advanced = (definition.advancedRamps ?? []).map(shape => {
      const start = shape.fraction * this.length;
      return { start, end: start + shape.length, shape, advanced: shape };
    });
    this.ramps = [...(ramp ? [{ start: this.rampStart, end: this.rampEnd, shape: ramp }] : []), ...advanced]
      .sort((a, b) => a.start - b.start);
    if (this.layout && (!(this.finishS > this.layout.spans.at(-1)!.start && this.finishS < this.length)
      || (ramp && this.gaps.some(gap => this.rampEnd >= gap.checkpoint && this.rampStart <= gap.end + gap.definition.landing.length)))) {
      throw new Error("Finish or connected ramp overlaps a stage connection");
    }
    if (this.gaps.some(gap => this.finishS <= gap.end + gap.definition.landing.length)) {
      throw new Error("Finish must follow the final landing zone");
    }

    const count = Math.ceil(this.length / sampleStep);
    const stations = Array.from({ length: count + 1 }, (_, i) => Math.min(this.length, i * sampleStep));
    stations.push(...this.sections.flatMap(section => section.stations));
    for (const { start, end, to } of this.environments?.transitions ?? []) stations.push(start, to.start, end);
    for (const s of [...new Set(stations)].sort((a, b) => a - b)) this.samples.push(this.sampleAt(s));
    this.validateAdvancedRamps();
    this.buildFenceRows();

    this.placeFeatures();
    for (const gap of this.gaps) this.placeGapPickups(gap);
    for (const coin of this.coins) this.pickupCell(coin.position).coins.push(coin);
    for (const magnet of this.magnets) this.pickupCell(magnet.position).magnets.push(magnet);
  }

  nearbyPickupCells(position: THREE.Vector3, radius: number, cells: PickupCell[]): void {
    cells.length = 0;
    const size = COLLECTIBLES.cellSize;
    const minZ = Math.floor((position.z - radius) / size);
    const maxZ = Math.floor((position.z + radius) / size);
    for (let x = Math.floor((position.x - radius) / size); x <= Math.floor((position.x + radius) / size); x++) {
      const row = this.pickupGrid.get(x);
      if (!row) continue;
      for (let z = minZ; z <= maxZ; z++) {
        const cell = row.get(z);
        if (cell) cells.push(cell);
      }
    }
  }

  private pickupCell(position: THREE.Vector3): PickupCell {
    const size = COLLECTIBLES.cellSize;
    const x = Math.floor(position.x / size);
    const z = Math.floor(position.z / size);
    const row = this.pickupGrid.get(x) ?? new Map<number, PickupCell>();
    this.pickupGrid.set(x, row);
    const cell = row.get(z) ?? { coins: [], magnets: [] };
    row.set(z, cell);
    return cell;
  }

  sectionAt(s: number) {
    return this.sections.find(section => s < section.end) ?? this.sections[this.sections.length - 1];
  }

  gapAt(s: number): Gap | undefined {
    return this.gaps.find(gap => s > gap.start && s < gap.end);
  }

  sameRoadStation(anchor: number, target: number): number {
    for (const gap of this.gaps) {
      if (anchor <= gap.start && target > gap.start) return gap.start;
      if (anchor >= gap.end && target < gap.end) target = gap.end;
    }
    return clamp(target, 0, this.length);
  }

  environmentAt(s: number) {
    if (this.environments) return environmentBlendAt(this.environments, s);
  }

  private sampleAt(s: number): TrackSample {
    const gap = this.gaps.find(g => s >= g.start && s < g.end);
    if (gap) {
      const { takeoff, destination } = gap;
      const t = (s - gap.start) / (gap.end - gap.start);
      // A reference frame for progress, environment blending and clearance only.
      return { ...takeoff, s, position: takeoff.position.clone().lerp(destination.position, t),
        halfWidth: THREE.MathUtils.lerp(takeoff.halfWidth, destination.halfWidth, t) };
    }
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

  worldPosition(s: number, lat: number, height = 0, target?: THREE.Vector3): THREE.Vector3 {
    return this.offsetPosition(this.sample(s), lat, height, target);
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

  boundaryAt(s: number, side: number) {
    const boundary = this.sectionAt(s)?.boundary;
    return typeof boundary === "string" ? boundary : boundary?.[side < 0 ? 0 : 1] ?? "timber";
  }

  /** Conservative bounds for each span of the paved road and shared fence faces. */
  clearanceSpans(margin: number): THREE.Box3[] {
    const stations = [...new Set([...this.samples.map(row => row.s), ...this.fenceRows.map(row => row.s)])]
      .sort((a, b) => a - b);
    const sectionBounds = (s: number) => {
      const sample = this.sample(s);
      const box = new THREE.Box3();
      for (const side of [-1, 1]) {
        const outward = sample.normal.clone().multiplyScalar(side);
        const edge = this.offsetPosition(sample, sample.halfWidth * side);
        box.expandByPoint(edge.addScaledVector(outward, margin));
        box.expandByPoint(this.fencePoint(s, side).addScaledVector(outward, margin));
      }
      return box;
    };
    const spans: THREE.Box3[] = [];
    let previous = sectionBounds(stations[0]);
    let previousS = stations[0];
    for (const s of stations.slice(1)) {
      const next = sectionBounds(s);
      const gap = this.gapAt((previousS + s) / 2);
      const span = previous.union(next);
      if (gap) {
        // Clear the full flight corridor and cut a visible ravine beneath it.
        span.expandByScalar(margin + gap.definition.landing.halfWidth);
        span.min.y = Math.min(span.min.y, gap.destination.position.y - 4);
      }
      spans.push(span);
      previous = next;
      previousS = s;
    }
    return spans;
  }

  private buildFenceRows(): void {
    // Match the actual longitudinal cuts in imported rails, including the Alpine kit.
    const kits: { start: number; end: number; spans: number }[] = [];
    for (const { start, end, asset } of this.sections) {
      if (asset?.anchor !== "fence") continue;
      kits.push({ start, end, spans: Math.ceil((end - start) / asset.tileLength) * (asset.faceSegments ?? 1) });
    }
    if (this.curve) {
      const { railLength, railRanges } = ALPINE_ART.fence;
      for (let i = 0; i * railLength < this.length; i++) {
        const start = i * railLength, end = start + railLength;
        if (!railRanges.some(([a, b]) => start >= a * this.length && end <= b * this.length)) continue;
        this.guardrailStarts.push(start);
        kits.push({ start, end, spans: ALPINE_ART.fence.faceSegments });
      }
    }
    const rows = this.samples.filter(({ s }) => !kits.some(k => s >= k.start && s < k.end))
      .map(({ s }) => ({ s, kit: false }));
    for (const { start, end, spans } of kits) {
      for (let j = 0; j < spans; j++) rows.push({ s: start + (end - start) * j / spans, kit: true });
      if (!this.sections.length && !kits.some(k => Math.abs(k.start - end) < 1e-7)) rows.push({ s: end, kit: false });
    }
    for (const { s, kit } of rows.sort((a, b) => a.s - b.s)) {
      const last = this.fenceRows.at(-1);
      if (last && s - last.s < 1e-7) {
        last.kit ||= kit;
        continue;
      }
      const edge = this.fenceInnerEdge(s);
      this.fenceRows.push({ s, kit, left: this.worldPosition(s, -edge), right: this.worldPosition(s, edge) });
    }
  }

  fenceIndex(s: number): number {
    let low = 0, high = this.fenceRows.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >>> 1;
      if (this.fenceRows[mid].s <= s) low = mid;
      else high = mid;
    }
    return low;
  }

  fencePoint(s: number, side: number): THREE.Vector3 {
    const i = this.fenceIndex(s);
    const a = this.fenceRows[i], b = this.fenceRows[i + 1];
    const key = side < 0 ? "left" : "right";
    return a[key].clone().lerp(b[key], clamp((s - a.s) / (b.s - a.s), 0, 1));
  }

  // Closest point in plan view for the rider's near-rail pose. On a taper
  // the direction to the face differs from the centreline normal.
  fenceVector(s: number, lat: number, origin: THREE.Vector3, range: number): THREE.Vector3 | undefined {
    if (this.fenceInnerEdge(s) - Math.abs(lat) > range * 2) return;
    const key = lat < 0 ? "left" : "right";
    const last = this.fenceIndex(s + range * 2);
    let best = range ** 2;
    let result: THREE.Vector3 | undefined;
    for (let i = this.fenceIndex(s - range * 2); i <= last; i++) {
      if (this.gapAt((this.fenceRows[i].s + this.fenceRows[i + 1].s) / 2)) continue;
      const a = this.fenceRows[i][key], b = this.fenceRows[i + 1][key];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = clamp(((origin.x - a.x) * dx + (origin.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const x = a.x + t * dx - origin.x, z = a.z + t * dz - origin.z;
      const distance = x * x + z * z;
      if (distance < best) {
        best = distance;
        (result ??= new THREE.Vector3()).set(x, 0, z);
      }
    }
    return result;
  }

  fenceLimitAt(s: number, heading?: number, side = 1): number {
    const edge = this.fenceInnerEdge(s);
    const { fenceHalfWidth, skin } = PHYSICS.collision;
    if (heading === undefined) return edge - fenceHalfWidth;
    const { position, normal } = this.sample(s);
    const hit = this.sweepFence(s, s, position, normal.x * side, normal.z * side, heading, side, edge + 1);
    return Math.max(0, Math.min(edge - fenceHalfWidth, hit - skin));
  }

  // Sweep an oriented footprint against each finite face. The same operation
  // finds a lateral limit from the centreline or the first hit during a step.
  sweepFence(start: number, end: number, origin: THREE.Vector3, dx: number, dz: number,
    heading: number, side: number, maxTime = 1): number {
    const { fenceHalfWidth: width, fenceHalfLength: length } = PHYSICS.collision;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const key = side < 0 ? "left" : "right";
    const reach = 2 * Math.hypot(width, length);
    const first = this.fenceIndex(Math.min(start, end) - reach);
    const last = this.fenceIndex(Math.max(start, end) + reach);
    let earliest = Infinity;
    let enter: number, exit: number;
    const overlap = (a: number, b: number, radius: number, speed: number) => {
      const low = Math.min(a, b) - radius, high = Math.max(a, b) + radius;
      if (Math.abs(speed) < 1e-10) return low <= 0 && high >= 0;
      enter = Math.max(enter, (speed > 0 ? low : high) / speed);
      exit = Math.min(exit, (speed > 0 ? high : low) / speed);
      return enter <= exit;
    };
    for (let i = first; i <= last; i++) {
      if (this.gapAt((this.fenceRows[i].s + this.fenceRows[i + 1].s) / 2)) continue;
      const a = this.fenceRows[i][key], b = this.fenceRows[i + 1][key];
      const ax = a.x - origin.x, az = a.z - origin.z, bx = b.x - origin.x, bz = b.z - origin.z;
      enter = 0;
      exit = Math.min(earliest, maxTime);
      if (!overlap(ax * fx + az * fz, bx * fx + bz * fz, length, dx * fx + dz * fz)
        || !overlap(ax * fz - az * fx, bx * fz - bz * fx, width, dx * fz - dz * fx)) continue;
      const nx = bz - az, nz = ax - bx;
      const distance = ax * nx + az * nz;
      const radius = length * Math.abs(fx * nx + fz * nz) + width * Math.abs(fz * nx - fx * nz);
      if (overlap(distance, distance, radius, dx * nx + dz * nz)) earliest = enter;
    }
    return earliest;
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
    const before = this.worldPosition(this.sameRoadStation(s, s - 0.37), lat);
    const after = this.worldPosition(this.sameRoadStation(s, s + 0.37), lat);
    const length = Math.hypot(after.x - before.x, after.z - before.z);
    const along = (length > 1e-8 ? (after.y - before.y) / length : sample.tangent.y) + this.rampGrade(s, lat);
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
    const ramp = this.ramps.find(candidate => s >= candidate.start && s <= candidate.end);
    return ramp ? this.rampSurface(ramp, s, lat) : 0;
  }

  rampCenter(ramp: ConnectedRamp, s: number): number {
    return ramp.advanced ? ramp.advanced.lateral + (s - ramp.start) * Math.tan(ramp.advanced.direction) : 0;
  }

  rampSurface(ramp: ConnectedRamp, s: number, lat: number): number {
    const { shape, advanced } = ramp;
    const x = lat - this.rampCenter(ramp, s);
    if (Math.abs(x) > shape.halfWidth + 1e-9) return 0;
    const t = (s - ramp.start) / shape.length;
    const lip = shape.height + x * Math.tan(advanced?.tilt ?? 0);
    const tangent = advanced ? shape.length * Math.tan(advanced.launchAngle) : 2 * lip;
    const edge = Math.max(0, 1 - Math.max(0, (Math.abs(x) - shape.flatHalfWidth) / shape.edgeWidth));
    return t ** 2 * (lip * (3 - 2 * t) + tangent * (t - 1)) * edge;
  }

  rampGrade(s: number, lat: number): number {
    const ramp = this.ramps.find(candidate => s > candidate.start && s <= candidate.end);
    if (!ramp) return 0;
    if (!ramp.advanced) return 2 * this.rampSurface(ramp, s, lat) / (s - ramp.start);
    const before = Math.max(ramp.start, s - 0.01);
    const after = Math.min(ramp.end, s + 0.01);
    return (this.rampSurface(ramp, after, lat) - this.rampSurface(ramp, before, lat)) / (after - before);
  }

  rampImpulse(lip: number, speed: number): number {
    return Math.min(PHYSICS.ramp.maxImpulse, 2 * lip / (this.rampEnd - this.rampStart) * speed * PHYSICS.ramp.slopeGain);
  }

  launchImpulse(ramp: ConnectedRamp, lat: number, speed: number): number {
    if (!ramp.advanced) return this.rampImpulse(this.rampSurface(ramp, ramp.end, lat), speed);
    const x = lat - this.rampCenter(ramp, ramp.end);
    const grade = Math.tan(ramp.advanced.launchAngle);
    const edge = Math.max(0, 1 - Math.max(0, (Math.abs(x) - ramp.shape.flatHalfWidth) / ramp.shape.edgeWidth));
    if (Math.abs(x) > ramp.shape.halfWidth) return 0;
    return Math.min(PHYSICS.ramp.maxImpulse, grade * edge * speed * PHYSICS.ramp.slopeGain);
  }

  stuntAirtime(ramp: ConnectedRamp, lat: number, heading: number, speed: number, impulse: number): number {
    const landing = ramp.advanced!.landing;
    const origin = this.worldPosition(ramp.end, lat);
    const y = this.groundHeight(ramp.end, lat);
    const dx = Math.sin(heading) * speed, dz = Math.cos(heading) * speed;
    const point = origin.clone();
    for (let t = 0.04; t <= 3; t += 0.04) {
      point.set(origin.x + dx * t, y + impulse * t - PHYSICS.gravity * t * (t + PHYSICS.step) / 2, origin.z + dz * t);
      const at = this.projectPosition(ramp.end + speed * t, point);
      if (at.s > ramp.end + landing.length) break;
      if (point.y <= this.groundHeight(at.s, at.lat)) {
        const clearance = PHYSICS.collision.riderHalfWidth;
        return at.s > ramp.end && Math.abs(at.lat) <= landing.halfWidth - clearance ? t - 0.04 : 0;
      }
    }
    return 0;
  }

  private validateAdvancedRamps(): void {
    const ids = new Set<string>();
    for (const [index, ramp] of this.ramps.entries()) {
      const a = ramp.advanced;
      if (!a) continue;
      const landingEnd = ramp.end + a.landing.length;
      const lowestLip = a.height - Math.abs(Math.tan(a.tilt)) * a.halfWidth;
      if (!a.id.trim() || ids.has(a.id) || a.tricks.some(trick => !JUMP_TRICKS.includes(trick))
        || ![a.lateral, a.tilt, a.direction, a.minAirtime, a.height, a.length, a.halfWidth, a.launchAngle,
          a.landing.length, a.landing.halfWidth, a.flatHalfWidth, a.edgeWidth].every(Number.isFinite)
        || !(ramp.start > 0 && landingEnd < this.finishS && a.length > 0 && a.flatHalfWidth > 0
          && Math.abs(a.tilt) < 0.5 && Math.abs(a.direction) < 0.35 && a.launchAngle > 0 && a.launchAngle < Math.PI / 4
          && Math.abs(a.halfWidth - a.flatHalfWidth - a.edgeWidth) < 1e-6 && a.edgeWidth > 0
          && a.landing.length > 0 && a.landing.halfWidth > 0 && a.minAirtime >= 0
          && a.length * Math.tan(a.launchAngle) <= 3 * lowestLip)
        || this.ramps.some(other => other !== ramp && ramp.start < other.end && landingEnd > other.start)
        || this.gaps.some(gap => ramp.start < gap.end + gap.definition.landing.length && landingEnd > gap.checkpoint)
        || [this.sample(ramp.start), ...this.samples.filter(row => row.s > ramp.start && row.s < landingEnd), this.sample(landingEnd)]
          .some(row => row.s <= ramp.end
            ? Math.abs(this.rampCenter(ramp, row.s)) + a.halfWidth >= row.halfWidth
            : a.landing.halfWidth > row.halfWidth)) {
        throw new Error(`Invalid advanced ramp ${a.id} at index ${index}`);
      }
      ids.add(a.id);
    }
  }

  private placeFeatures(): void {
    const { obstacles, boosts, boostHalfWidth, boostHalfLength, coins } = this.definition;
    for (const [kind, fraction, lat] of obstacles) {
      const s = this.length * fraction;
      if (this.gaps.some(gap => s >= gap.checkpoint - 2 && s <= gap.end + gap.definition.landing.length + 2)) continue;
      if (this.ramps.some(ramp => ramp.advanced && s >= ramp.start - 3 && s <= ramp.end + ramp.advanced.landing.length)) continue;
      const sample = this.sample(s);
      const yaw = Math.atan2(-sample.normal.z, sample.normal.x);
      const rotation = this.sections.length ? this.surfaceRotation(s, lat, yaw) : undefined;
      const height = this.sections.length ? ALPINE_ART.road.height : 0;
      this.obstacles.push(makeObstacle(kind, s, lat, this.offsetPosition(sample, lat, height), sample.normal, rotation));
    }
    for (const [fraction, lat] of boosts) {
      if (this.gaps.some(gap => fraction * this.length >= gap.checkpoint && fraction * this.length <= gap.end)) continue;
      this.boosts.push({ s: this.length * fraction, lat, halfWidth: boostHalfWidth, halfLength: boostHalfLength });
    }
    for (const [fraction, lat] of this.definition.magnets ?? []) {
      this.placeGroundPickup(this.magnets, fraction * this.length, lat, POWER_UPS.magnet.height);
    }
    if (coins) {
      const rng = mulberry32(coins.seed);
      for (let i = 0; i < coins.count; i++) {
        const s = this.length * (coins.first + i * coins.spacing);
        this.placeGroundPickup(this.coins, s, (rng() - 0.5) * coins.spread, COLLECTIBLES.coinHeight);
      }
    }
    for (const trail of this.definition.groundCoinTrails ?? []) {
      if (!Number.isFinite(trail.spacing) || trail.spacing <= 0
        || !(0 <= trail.start && trail.start < trail.end && trail.end <= 1)
        || (trail.stagger !== undefined && !(trail.stagger >= 0 && Number.isFinite(trail.stagger)))
        || (trail.curve && !(trail.curve.wavelength > 0))) throw new Error("Invalid ground coin trail");
      const start = trail.start * this.length;
      const end = Math.min(this.finishS, trail.end * this.length);
      trail.offsets.forEach((offset, row) => {
        const stagger = row * (trail.stagger ?? 0);
        for (let s = start + stagger; s < end; s += trail.spacing) {
          const swing = trail.curve
            ? Math.sin((s - start) * Math.PI * 2 / trail.curve.wavelength) * trail.curve.amplitude : 0;
          const lat = clamp(offset + swing, -1, 1) * this.pickupHalfWidth(s);
          this.placeGroundPickup(this.coins, s, lat, COLLECTIBLES.coinHeight);
        }
      });
    }
    const trail = this.definition.magnetCoinTrail;
    if (trail && trail.spacingMetres > 0 && trail.lateralOffsets.length) {
      for (const magnet of this.magnets) {
        const end = Math.min(this.finishS, magnet.s + trail.lengthMetres);
        const first = magnet.s + trail.firstMetres;
        for (let i = 0; first + i * trail.spacingMetres < end; i++) {
          const s = first + i * trail.spacingMetres;
          const lat = magnet.lat + trail.lateralOffsets[i % trail.lateralOffsets.length];
          this.placeGroundPickup(this.coins, s, lat, COLLECTIBLES.coinHeight);
        }
      }
    }
    for (const ramp of this.ramps) {
      const trail = ramp.advanced ? ramp.advanced.trails : this.definition.rampCoinTrails;
      if (trail) this.placeRampPickups(ramp, trail);
    }
  }

  private pickupHalfWidth(s: number): number {
    const { coinRadius, edgeClearance } = COLLECTIBLES;
    return Math.min(this.halfWidth(s - coinRadius), this.halfWidth(s), this.halfWidth(s + coinRadius),
      this.fenceInnerEdge(s - coinRadius), this.fenceInnerEdge(s), this.fenceInnerEdge(s + coinRadius))
      - coinRadius - edgeClearance;
  }

  private placeGroundPickup(list: Pickup[], s: number, lat: number, height: number): void {
    if (!(s >= 0 && s < this.finishS && Math.abs(lat) <= this.pickupHalfWidth(s)) || this.gapAt(s)) return;
    const position = this.worldPosition(s, lat);
    position.y = this.groundHeight(s, lat) + height;
    this.placePickup(list, s, lat, position, false);
  }

  private placePickup(list: Pickup[], s: number, lat: number, position: THREE.Vector3, airborne: boolean): void {
    const margin = COLLECTIBLES.coinRadius + COLLECTIBLES.obstacleClearance;
    if (this.obstacles.some(obstacle => withinObstacle(obstacle, position, margin))) return;
    list.push({ s, lat, position, airborne, taken: false });
  }

  private placeRampPickups(ramp: ConnectedRamp, trail: NonNullable<CourseDefinition["rampCoinTrails"]>): void {
    if (!(trail.speed > PHYSICS.ramp.minSpeed && trail.speed <= PHYSICS.speed.maximum
      && trail.start > 0 && trail.interval > 0 && Number.isSafeInteger(trail.count) && trail.count > 0)) {
      throw new Error("Invalid ramp coin trail");
    }
    const sample = this.sample(ramp.end);
    const direction = new THREE.Vector3(-sample.normal.z, 0, sample.normal.x);
    if (ramp.advanced) direction.applyAxisAngle(new THREE.Vector3(0, 1, 0), ramp.advanced.direction);
    const place = (list: Pickup[], offset: number, time: number) => {
      if (!(time > 0 && Number.isFinite(time))) return;
      const takeoff = this.rampCenter(ramp, ramp.end) + offset;
      const impulse = this.launchImpulse(ramp, takeoff, trail.speed);
      if (impulse <= 0) return;
      const distance = trail.speed * time;
      const position = this.offsetPosition(sample, takeoff).addScaledVector(direction, distance);
      const { s, lat } = this.projectPosition(ramp.end + distance, position);
      // Reference flight follows the neutral heading at a constant approach speed.
      // Include the fixed-step gravity correction used by the live semi-implicit integration.
      const y = this.groundHeight(ramp.end, takeoff) + impulse * time
        - PHYSICS.gravity * time * (time + PHYSICS.step) / 2;
      if (s <= ramp.end || s >= this.finishS || Math.abs(lat) > this.pickupHalfWidth(s)
        || y < this.groundHeight(s, lat) + COLLECTIBLES.rampLandingClearance) return;
      position.y = y + COLLECTIBLES.pickupTargetHeight;
      this.placePickup(list, s, lat, position, true);
    };
    for (const offset of trail.offsets) {
      for (let i = 0; i < trail.count; i++) place(this.coins, offset, trail.start + i * trail.interval);
    }
    if (trail.magnet) place(this.magnets, trail.magnet.offset, trail.magnet.time);
  }

  private placeGapPickups(gap: Gap): void {
    const p = gap.definition.pickups;
    if (!p) return;
    const ref = referenceFlight(gap, p.referenceSpeed);
    if (!(p.referenceSpeed >= gap.definition.speed[0] && p.referenceSpeed <= gap.definition.speed[1]
      && p.offsets.length >= 1 && p.offsets.length <= 3 && p.offsets.includes(0) && new Set(p.offsets).size === p.offsets.length
      && Number.isSafeInteger(p.count) && p.count > 0 && p.first > 0 && p.spacing > 0
      && (p.first + (p.count - 1) * p.spacing) / p.referenceSpeed < ref.duration
      && p.offsets.every(offset => Math.abs(offset) < gap.takeoff.halfWidth && referenceFlight(gap, p.referenceSpeed, offset).viable))) {
      throw new Error(`Unreachable airborne coin trail: ${gap.definition.from}`);
    }
    const place = (list: Pickup[], offset: number, distance: number) => {
      if (!(distance > 0 && distance / p.referenceSpeed < ref.duration)) throw new Error("Invalid airborne pickup distance");
      const position = referenceFlight(gap, p.referenceSpeed, offset).at(distance / p.referenceSpeed);
      position.y += COLLECTIBLES.pickupTargetHeight;
      this.placePickup(list, Math.min(gap.end, gap.start + distance), offset, position, true);
    };
    for (const offset of p.offsets) {
      for (let i = 0; i < p.count; i++) place(this.coins, offset, p.first + i * p.spacing);
    }
    if (p.airMagnet !== undefined) place(this.magnets, 0, p.airMagnet);
    if (p.approachMagnet !== undefined) {
      if (!(p.approachMagnet > 0 && p.approachMagnet < gap.definition.checkpoint.back)) throw new Error("Invalid takeoff magnet distance");
      this.placeGroundPickup(this.magnets, gap.start - p.approachMagnet, 0, POWER_UPS.magnet.height);
    }
  }
}

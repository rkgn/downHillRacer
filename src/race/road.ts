import * as THREE from "three";
import { clamp, lerp } from "../shared/math";

export type RoadSurfaceId = "alpine-asphalt" | "highway-asphalt";
export type RoadProfile = Readonly<{ halfWidth: number; grade: number; bank: number }>;
type Point = readonly [lateral: number, forward: number];
export type RoadAsset = Readonly<{
  url: string;
  sourceLength: number;
  // For fence assets this is the absolute X of the road-facing surface.
  sourceHalfWidth: number;
  tileLength: number;
  yaw?: number;
  baseY?: number;
  anchor: "deck" | "fence";
  replacesDeck?: boolean;
}>;

export type RoadSectionDefinition = Readonly<{
  id: string;
  name?: string;
  length: number;
  // Local cubic Bézier controls, with an implicit origin and entry heading.
  controls?: readonly [handle: number, exitHandle: Point, exit: Point];
  profile: readonly (RoadProfile & Readonly<{ at: number }>)[];
  surface: RoadSurfaceId;
  asset?: RoadAsset;
}>;

export type SectionedRoad = Readonly<{
  origin: readonly [number, number, number];
  initial: RoadProfile;
  sections: readonly RoadSectionDefinition[];
}>;

export type TrackSample = {
  s: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  halfWidth: number;
  crossfall: number;
};

export function compileRoad(road: SectionedRoad) {
  const origin = new THREE.Vector3(...road.origin);
  const ids = new Set<string>();
  let heading = 0;
  let start = 0;
  let entry = road.initial;
  if (!road.sections.length) throw new Error("A sectioned road requires at least one section");
  validateProfile(entry);
  return road.sections.map((section) => {
    const { id, length, profile, controls, asset } = section;
    if (!id.trim() || ids.has(id) || !Number.isFinite(length) || length <= 0) throw new Error(`Invalid road section: ${id}`);
    ids.add(id);
    if (asset && (![asset.sourceLength, asset.sourceHalfWidth, asset.tileLength].every(n => Number.isFinite(n) && n > 0)
      || (asset.replacesDeck && asset.anchor !== "deck"))) throw new Error(`Invalid road asset dimensions or anchor: ${id}`);
    const base = origin.clone();
    const yaw = heading;
    const [handle, exitHandle, exit] = controls ?? [1, [0, 2], [0, 3]];
    if (![handle, ...exitHandle, ...exit].every(Number.isFinite)
      || !(handle > 0 && exitHandle[1] >= handle && exit[1] > exitHandle[1])) {
      throw new Error(`Road controls must progress forward: ${id}`);
    }
    const curve = new THREE.CubicBezierCurve(
      new THREE.Vector2(), new THREE.Vector2(0, handle), new THREE.Vector2(...exitHandle), new THREE.Vector2(...exit),
    );
    curve.arcLengthDivisions = Math.max(200, Math.ceil(length));
    const scale = length / curve.getLength();
    const knots = [{ ...entry, at: 0, y: base.y }];
    for (const knot of profile) {
      validateProfile(knot);
      const previous = knots[knots.length - 1];
      if (!(knot.at > previous.at && knot.at <= 1)) throw new Error(`Invalid profile distance: ${id}`);
      const y = previous.y + (knot.at - previous.at) * length * (previous.grade + knot.grade) / 2;
      knots.push({ ...knot, y });
    }
    const last = knots[knots.length - 1];
    if (last.at !== 1) throw new Error(`Road profile must end at 1: ${id}`);
    const sectionStart = start;
    start += length;

    const sampleAt = (s: number): TrackSample => {
      const u = clamp((s - sectionStart) / length, 0, 1);
      const index = knots.findIndex((knot, i) => i > 0 && knot.at >= u);
      const a = knots[index - 1];
      const b = knots[index];
      const t = (u - a.at) / (b.at - a.at);
      const blend = t * t * (3 - 2 * t);
      const y = a.y + (b.at - a.at) * length * (a.grade * t + (b.grade - a.grade) * t ** 3 * (1 - t / 2));
      const plan = curve.getPointAt(u).multiplyScalar(scale);
      const p = curve.getUtoTmapping(u);
      const direction = curve.v1.clone().multiplyScalar((1 - p) ** 2)
        .addScaledVector(curve.v2.clone().sub(curve.v1), 2 * (1 - p) * p)
        .addScaledVector(curve.v3.clone().sub(curve.v2), p ** 2);
      const angle = yaw + Math.atan2(direction.x, direction.y);
      const position = new THREE.Vector3(
        base.x + plan.x * Math.cos(yaw) + plan.y * Math.sin(yaw), y,
        base.z - plan.x * Math.sin(yaw) + plan.y * Math.cos(yaw),
      );
      return {
        s, position,
        tangent: new THREE.Vector3(Math.sin(angle), lerp(a.grade, b.grade, blend), Math.cos(angle)).normalize(),
        normal: new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)),
        halfWidth: lerp(a.halfWidth, b.halfWidth, blend),
        crossfall: Math.tan(lerp(a.bank, b.bank, blend) * Math.PI / 180),
      };
    };
    origin.copy(sampleAt(start).position);
    heading += Math.atan2(exit[0] - exitHandle[0], exit[1] - exitHandle[1]);
    entry = last;
    return { id, name: section.name ?? id, start: sectionStart, end: start, surface: section.surface, asset, sampleAt };
  });
}

function validateProfile({ halfWidth, grade, bank }: RoadProfile) {
  if (!(Number.isFinite(halfWidth) && halfWidth > 0 && Math.abs(grade) < 1 && Math.abs(bank) < 45)) {
    throw new Error("Invalid road width, grade or bank");
  }
}

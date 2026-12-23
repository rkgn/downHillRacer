import * as THREE from "three";
import type { CourseDef, CoursePoint } from "./courses";
import { clamp, lerp } from "./math";

export type Frame = {
  s: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  width: number;
  curv: number;
};

export class Track {
  readonly frames: Frame[] = [];
  readonly length: number;
  readonly curve: THREE.CatmullRomCurve3;

  constructor(points: CoursePoint[]) {
    const vectors = points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.curve = new THREE.CatmullRomCurve3(vectors, false, "catmullrom", 0.15);
    const length = this.curve.getLength();
    this.length = length;
    const count = Math.max(80, Math.ceil(length / 1.25));
    const upHint = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      const pos = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, upHint);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
      const width = sampleWidth(points, u);
      this.frames.push({
        s: u * length,
        pos,
        tangent,
        right,
        up,
        width,
        curv: 0,
      });
    }
    for (let i = 1; i < this.frames.length - 1; i++) {
      const a = this.frames[i - 1].tangent;
      const b = this.frames[i + 1].tangent;
      this.frames[i].curv = a.x * b.z - a.z * b.x;
    }
  }

  frameAt(s: number): Frame {
    const t = clamp(s / this.length, 0, 1) * (this.frames.length - 1);
    const i = Math.min(this.frames.length - 2, Math.floor(t));
    const f = t - i;
    const a = this.frames[i];
    const b = this.frames[i + 1];
    return {
      s: lerp(a.s, b.s, f),
      pos: a.pos.clone().lerp(b.pos, f),
      tangent: a.tangent.clone().lerp(b.tangent, f).normalize(),
      right: a.right.clone().lerp(b.right, f).normalize(),
      up: a.up.clone().lerp(b.up, f).normalize(),
      width: lerp(a.width, b.width, f),
      curv: lerp(a.curv, b.curv, f),
    };
  }

  point(s: number, lat: number, height: number, out = new THREE.Vector3()): THREE.Vector3 {
    const fr = this.frameAt(s);
    return out.copy(fr.pos).addScaledVector(fr.right, lat).addScaledVector(fr.up, height);
  }
}

function sampleWidth(points: CoursePoint[], u: number): number {
  const t = u * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(t));
  return lerp(points[i].width, points[i + 1].width, t - i);
}

export function inGap(course: CourseDef, track: Track, s: number): boolean {
  for (const gap of course.gaps) {
    const start = gap.at * track.length;
    if (s >= start && s <= start + gap.length) return true;
  }
  if (course.shortcut) {
    const start = course.shortcut.at * track.length;
    if (s >= start && s <= start + course.shortcut.length) return true;
  }
  return false;
}

export function onRamp(course: CourseDef, track: Track, s: number, lat: number): boolean {
  for (const ramp of course.ramps) {
    const start = ramp.at * track.length;
    if (s >= start && s <= start + ramp.length && Math.abs(lat - ramp.lat) < 2.3) return true;
  }
  return false;
}

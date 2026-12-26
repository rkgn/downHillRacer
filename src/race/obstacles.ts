import * as THREE from "three";
import { PHYSICS } from "../config/gameplay";
import { OBSTACLE_GEOMETRY } from "../config/rendering";
import type { ObstacleKind } from "../content/levels";

const geometry = OBSTACLE_GEOMETRY;
const rockExtent = geometry.rock.radius * (1 + Math.sqrt(5)) / (2 * Math.sqrt(3));
const bounds: Record<ObstacleKind, readonly [halfWidth: number, halfLength: number, height: number]> = {
  cone: [geometry.cone.radius, geometry.cone.radius, geometry.cone.height],
  hay: [geometry.hay.length / 2, geometry.hay.radius, geometry.hay.centerY + geometry.hay.radius],
  log: [geometry.log.length / 2, geometry.log.bottomRadius, geometry.log.centerY + geometry.log.bottomRadius],
  rock: [rockExtent, rockExtent, geometry.rock.centerY + rockExtent],
  barrier: [geometry.barrier.stripe[0] / 2, geometry.barrier.stripe[2] / 2,
    geometry.barrier.bodyY + geometry.barrier.body[1] / 2],
};

type Plane = { normal: THREE.Vector3; limit: number; top?: boolean };

export type Obstacle = {
  kind: ObstacleKind;
  s: number;
  lat: number;
  position: THREE.Vector3;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  rotation: THREE.Quaternion;
  halfWidth: number;
  halfLength: number;
  height: number;
  planes: readonly Plane[];
};

export type ObstacleHit = {
  fraction: number;
  normal: THREE.Vector3;
  separation: THREE.Vector3;
  closing: number;
  fromAbove: boolean;
};

export function makeObstacle(
  kind: ObstacleKind, s: number, lat: number, position: THREE.Vector3, right: THREE.Vector3,
  rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-right.z, right.x)),
): Obstacle {
  const [halfWidth, halfLength, height] = bounds[kind];
  const width = halfWidth + PHYSICS.collision.riderHalfWidth;
  const length = halfLength + PHYSICS.collision.riderHalfLength;
  const { cornerBevel, cornerSlope } = PHYSICS.collision;
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation);
  const across = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation);
  const planes: Plane[] = [];
  for (const sign of [-1, 1]) {
    planes.push({ normal: across.clone().multiplyScalar(sign), limit: width });
    planes.push({ normal: forward.clone().multiplyScalar(sign), limit: length });
    for (const end of [-1, 1]) {
      // Bevel the expanded corners so a board clipping an end can glance off.
      planes.push({
        normal: across.clone().multiplyScalar(sign).addScaledVector(forward, end * cornerSlope).normalize(),
        limit: (width + length * cornerSlope - cornerBevel) / Math.hypot(1, cornerSlope),
      });
    }
  }
  planes.push({ normal: new THREE.Vector3(0, 1, 0).applyQuaternion(rotation), limit: height, top: true });
  return { kind, s, lat, position, forward, right: across, rotation, halfWidth, halfLength, height, planes };
}

function footprintAt(obstacle: Obstacle, heading?: number) {
  if (heading === undefined) return undefined;
  const aligned = Math.atan2(obstacle.forward.x, obstacle.forward.z);
  if (Math.abs(Math.sin(heading - aligned)) < 1e-8) return undefined;
  const { riderHalfWidth, riderHalfLength } = PHYSICS.collision;
  const sin = Math.sin(heading), cos = Math.cos(heading);
  const alignedSin = Math.sin(aligned), alignedCos = Math.cos(aligned);
  return ({ x, z }: THREE.Vector3) =>
    riderHalfWidth * (Math.abs(x * cos - z * sin) - Math.abs(x * alignedCos - z * alignedSin))
    + riderHalfLength * (Math.abs(x * sin + z * cos) - Math.abs(x * alignedSin + z * alignedCos));
}

export function withinObstacle(obstacle: Obstacle, point: THREE.Vector3, margin: number, heading?: number): boolean {
  const offset = point.clone().sub(obstacle.position);
  const footprint = footprintAt(obstacle, heading);
  return obstacle.planes.every(({ normal, limit, top }) =>
    offset.dot(normal) <= limit + margin + (top ? 0 : footprint?.(normal) ?? 0));
}

export function sweepObstacle(
  obstacle: Obstacle, from: THREE.Vector3, to: THREE.Vector3, clearance = 0, fromHeading?: number, toHeading = fromHeading,
): ObstacleHit | null {
  const start = from.clone().sub(obstacle.position);
  const delta = to.clone().sub(from);
  // Test the world sweep against loose slabs in obstacle space. Station
  // distance can overstate separation on the inside of a tight bend.
  const { riderHalfWidth, riderHalfLength } = PHYSICS.collision;
  const rotationReach = Math.hypot(riderHalfWidth, riderHalfLength);
  const across = start.dot(obstacle.right), forward = start.dot(obstacle.forward);
  const acrossEnd = across + delta.dot(obstacle.right), forwardEnd = forward + delta.dot(obstacle.forward);
  const width = obstacle.halfWidth + riderHalfWidth + rotationReach + clearance;
  const length = obstacle.halfLength + riderHalfLength + rotationReach + clearance;
  if (Math.min(across, acrossEnd) > width || Math.max(across, acrossEnd) < -width
    || Math.min(forward, forwardEnd) > length || Math.max(forward, forwardEnd) < -length) return null;
  const firstFootprint = footprintAt(obstacle, fromHeading);
  const lastFootprint = toHeading === fromHeading ? firstFootprint : footprintAt(obstacle, toHeading);
  const extra = (plane: Plane, footprint: ReturnType<typeof footprintAt>) =>
    plane.top ? 0 : clearance + (footprint?.(plane.normal) ?? 0);
  let enter = 0;
  let exit = 1;
  let enteringPlane: Plane | undefined;
  let closing = 0;
  for (const plane of obstacle.planes) {
    // Sweep both translation and the change in board reach over this fixed step.
    const initial = extra(plane, firstFootprint);
    const distance = start.dot(plane.normal) - plane.limit - initial;
    const velocity = delta.dot(plane.normal) - (extra(plane, lastFootprint) - initial);
    if (Math.abs(velocity) < 1e-9) {
      if (distance > 0) return null;
      continue;
    }
    const crossing = -distance / velocity;
    if (velocity > 0) exit = Math.min(exit, crossing);
    else if (crossing >= enter) {
      enter = crossing;
      enteringPlane = plane;
      closing = -velocity;
    }
    if (enter > exit) return null;
  }
  // A rider already inside the footprint, or landing on top, leaves through the nearest side.
  const point = start.addScaledVector(delta, enter);
  let nearestSide = obstacle.planes[0];
  let depth = Infinity;
  const sideDepth = (plane: Plane) => plane.limit + THREE.MathUtils.lerp(
    extra(plane, firstFootprint), extra(plane, lastFootprint), enter,
  ) - point.dot(plane.normal);
  for (const plane of obstacle.planes) {
    if (plane.top) continue;
    const distance = sideDepth(plane);
    if (distance >= depth) continue;
    depth = distance;
    nearestSide = plane;
  }
  const side = enteringPlane && !enteringPlane.top ? enteringPlane : nearestSide;
  const { skin } = PHYSICS.collision;
  return {
    fraction: enter,
    normal: enteringPlane?.normal ?? side.normal,
    separation: side.normal.clone().multiplyScalar(Math.max(0, sideDepth(side)) + skin),
    closing,
    fromAbove: enteringPlane?.top === true,
  };
}

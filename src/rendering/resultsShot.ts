import * as THREE from "three";
import { CAMERA } from "../config/rendering";
import { RESULTS } from "../config/results";
import type { RaceCourse } from "../race/course";
import type { RiderView } from "./rider";

export type ResultsFrame = { width: number; height: number; top: number; opening: number };

/** Frames the equipped rider on the finish straight using the existing race scene. */
export class ResultsShot {
  readonly camera = new THREE.PerspectiveCamera(45, 1, CAMERA.perspective.near, CAMERA.perspective.far);
  readonly station: number;
  private readonly distance: number;
  private elapsed = 0;
  private frame?: ResultsFrame;

  constructor(course: RaceCourse, readonly rider: RiderView, private readonly place: number, private readonly reducedMotion: boolean) {
    const shot = RESULTS.shot;
    this.station = Math.min(course.finishS + shot.afterFinish, (course.finishS + course.length) / 2);
    const road = course.sample(this.station);
    const yaw = Math.atan2(road.tangent.x, road.tangent.z);
    const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    rider.root.position.copy(road.position);
    rider.root.position.y = course.groundHeight(this.station, 0);
    rider.root.rotation.y = yaw + shot.riderTurn;
    rider.resetPose();
    const surface = course.surfaceSlopes(this.station, 0, rider.root.rotation.y, road);
    rider.setSteerVisual(0, false, null, false, 0, surface, 0);
    rider.play(place <= 2 ? "Celebrate" : "Idle", 0);
    rider.setFace(place <= 3 ? "Excited" : "Disappointed");

    const target = rider.root.position.clone();
    target.y += shot.lookHeight;
    this.camera.position.copy(rider.root.position).addScaledVector(right, shot.side).addScaledVector(forward, shot.ahead);
    const cameraGround = course.projectPosition(this.station, this.camera.position);
    this.camera.position.y = Math.max(this.camera.position.y, course.groundHeight(cameraGround.s, cameraGround.lat)) + shot.height;
    this.camera.lookAt(target);
    this.distance = this.camera.position.distanceTo(target);
    if (reducedMotion) rider.update(0.5, 0, undefined, { place, elapsed: 0.5 });
  }

  update(dt: number, frame: ResultsFrame): void {
    const duration = RESULTS.motion.cameraSeconds;
    const moving = !this.reducedMotion && this.elapsed < duration;
    if (!this.reducedMotion) {
      this.elapsed += dt;
      this.rider.update(dt, 0, undefined, { place: this.place, elapsed: this.elapsed });
    }
    if (this.frame === frame && !moving) return;
    this.frame = frame;
    const { width, height, top, opening } = frame;
    const shot = RESULTS.shot;
    const reveal = this.reducedMotion ? 1 : THREE.MathUtils.smoothstep(this.elapsed, 0, duration);
    const viewHeight = Math.max(shot.fitHeight * height / opening, shot.fitWidth * height / width)
      * THREE.MathUtils.lerp(shot.revealScale, 1, reveal);
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(viewHeight / (2 * this.distance)));
    this.camera.setViewOffset(width, height, 0, height / 2 - (top + opening / 2), width, height);
  }
}

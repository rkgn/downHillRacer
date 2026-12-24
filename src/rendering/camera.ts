import { CAMERA, RENDERING } from "../config/rendering";
import * as THREE from "three";
import type { Racer } from "../race/race";
import { clamp, damp } from "../shared/math";

type CameraPose = {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
};

export class RaceCamera {
  readonly camera = new THREE.PerspectiveCamera(
    CAMERA.perspective.fov, CAMERA.perspective.aspect, CAMERA.perspective.near, CAMERA.perspective.far,
  );
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private shake = 0;

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  setShake(amount: number): void {
    this.shake = amount;
  }

  snap(pose: CameraPose): void {
    this.camPos.copy(pose.position).addScaledVector(pose.tangent, -CAMERA.snap.back);
    this.camPos.y += CAMERA.snap.height;
    this.camLook.copy(pose.position).addScaledVector(pose.tangent, CAMERA.snap.lookAhead);
    this.camLook.y += CAMERA.snap.lookHeight;
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  track(pose: CameraPose, roadNormal: THREE.Vector3, player: Pick<Racer, "speed" | "air" | "boost">, dt: number): void {
    const chase = CAMERA.chase;
    const back = chase.back + clamp(player.speed, 0, chase.backSpeedLimit) * chase.backSpeedGain;
    const desired = pose.position.clone().addScaledVector(pose.tangent, -back).addScaledVector(roadNormal, chase.sideOffset);
    desired.y += chase.height + (player.air ? chase.airHeight : 0);
    const look = pose.position.clone().addScaledVector(pose.tangent, chase.lookAhead);
    look.y += chase.lookHeight;
    this.camPos.lerp(desired, 1 - Math.exp(-chase.positionResponse * dt));
    this.camLook.lerp(look, 1 - Math.exp(-chase.lookResponse * dt));
    this.shake = Math.max(0, this.shake - dt);
    const shakeAmt = this.shake * CAMERA.shake.scale;
    this.camera.position.copy(this.camPos);
    this.camera.position.x += (Math.random() - 0.5) * shakeAmt;
    this.camera.position.y += (Math.random() - 0.5) * shakeAmt;
    this.camera.lookAt(this.camLook);
    const targetFov = chase.fov + clamp(player.speed / RENDERING.maxVisualSpeed, 0, 1) * chase.fovGain + (player.boost > 0 ? chase.boostFov : 0);
    this.camera.fov = damp(this.camera.fov, targetFov, chase.fovResponse, dt);
    this.camera.updateProjectionMatrix();
  }

  focus(root: THREE.Object3D, view: "side" | "rear"): void {
    const target = root.position.clone();
    target.y += CAMERA.focus.targetHeight;
    const yaw = root.rotation.y;
    const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const [lateral, longitudinal, height] = view === "side" ? CAMERA.focus.side : CAMERA.focus.rear;
    this.camera.position.copy(target).addScaledVector(side, lateral).addScaledVector(forward, longitudinal).add(new THREE.Vector3(0, height, 0));
    this.camera.lookAt(target);
    this.camera.fov = CAMERA.focus.fov;
    this.camera.updateProjectionMatrix();
  }
}

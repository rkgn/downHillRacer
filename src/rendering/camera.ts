import { CAMERA, RENDERING } from "../config/rendering";
import * as THREE from "three";
import type { Racer } from "../race/race";
import { clamp, damp } from "../shared/math";

type CameraPose = {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  bank: number;
};

export class RaceCamera {
  readonly camera = new THREE.PerspectiveCamera(
    CAMERA.perspective.fov, CAMERA.perspective.aspect, CAMERA.perspective.near, CAMERA.perspective.far,
  );
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private shake = 0;
  private phase = 0;
  private finishBlend = 0;
  private airBlend = 0;
  private readonly chaseTangent = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  setShake(amount: number): void {
    this.shake = amount;
  }

  snap(pose: CameraPose): void {
    this.finishBlend = 0;
    this.airBlend = 0;
    this.camera.fov = CAMERA.perspective.fov;
    this.camera.updateProjectionMatrix();
    this.camPos.copy(pose.position).addScaledVector(pose.tangent, -CAMERA.snap.back);
    this.camPos.y += CAMERA.snap.height;
    this.camLook.copy(pose.position).addScaledVector(pose.tangent, CAMERA.snap.lookAhead);
    this.camLook.y += CAMERA.snap.lookHeight;
    this.camera.position.copy(this.camPos);
    this.camera.up.copy(this.worldUp).applyAxisAngle(pose.tangent, pose.bank * 0.25);
    this.camera.lookAt(this.camLook);
  }

  track(pose: CameraPose, travelRight: THREE.Vector3, player: Pick<Racer, "speed" | "air" | "boost" | "finished">, dt: number): void {
    const chase = CAMERA.chase;
    const finish = CAMERA.finish;
    this.finishBlend = damp(this.finishBlend, player.finished ? 1 : 0, finish.blendResponse, dt);
    this.airBlend = damp(this.airBlend, player.air ? 1 : 0, chase.airResponse, dt);
    const blend = this.finishBlend;
    const tangent = this.chaseTangent.copy(pose.tangent);
    tangent.y *= 1 - this.airBlend * (1 - chase.airTangentScale);
    tangent.normalize();
    const back = chase.back + clamp(player.speed, 0, chase.backSpeedLimit) * chase.backSpeedGain;
    const desired = this.desired.copy(pose.position)
      .addScaledVector(tangent, -THREE.MathUtils.lerp(back, finish.back, blend))
      .addScaledVector(travelRight, THREE.MathUtils.lerp(chase.sideOffset, finish.side, blend));
    desired.y += THREE.MathUtils.lerp(chase.height + this.airBlend * chase.airHeight, finish.height, blend);
    const look = this.look.copy(pose.position).addScaledVector(tangent, chase.lookAhead * (1 - blend));
    look.y += THREE.MathUtils.lerp(chase.lookHeight - this.airBlend * chase.airLookLower, finish.lookHeight, blend);
    this.camPos.lerp(desired, 1 - Math.exp(-chase.positionResponse * dt));
    this.camLook.lerp(look, 1 - Math.exp(-chase.lookResponse * dt));
    this.shake = Math.max(0, this.shake - dt);
    const shakeAmt = this.shake * CAMERA.shake.scale;
    this.camera.position.copy(this.camPos);
    this.phase += CAMERA.shake.frequency * dt;
    this.camera.position.addScaledVector(travelRight, Math.sin(this.phase) * shakeAmt);
    this.camera.position.y += Math.sin(this.phase * 0.7) * shakeAmt * 0.4;
    this.desired.copy(this.worldUp).applyAxisAngle(pose.tangent, pose.bank * 0.25);
    this.camera.up.lerp(this.desired, 1 - Math.exp(-chase.lookResponse * dt)).normalize();
    this.camera.lookAt(this.camLook);
    const racingFov = chase.fov + clamp(player.speed / RENDERING.maxVisualSpeed, 0, 1) * chase.fovGain + (player.boost > 0 ? chase.boostFov : 0);
    const targetFov = THREE.MathUtils.lerp(racingFov, finish.fov, blend);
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

import * as THREE from "three";
import type { Racer } from "../race/race";
import { clamp, damp } from "../shared/math";

type CameraPose = {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
};

export class RaceCamera {
  readonly camera = new THREE.PerspectiveCamera(58, 9 / 16, 0.1, 980);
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
    this.camPos.copy(pose.position).addScaledVector(pose.tangent, -6.4);
    this.camPos.y += 3.15;
    this.camLook.copy(pose.position).addScaledVector(pose.tangent, 8);
    this.camLook.y += 1.1;
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  track(pose: CameraPose, roadNormal: THREE.Vector3, player: Pick<Racer, "speed" | "air" | "boost">, dt: number): void {
    const back = 3.85 + clamp(player.speed, 0, 26) * 0.025;
    const desired = pose.position.clone().addScaledVector(pose.tangent, -back).addScaledVector(roadNormal, -0.55);
    desired.y += 2.15 + (player.air ? 0.55 : 0);
    const look = pose.position.clone().addScaledVector(pose.tangent, 8.5);
    look.y += 1.15;
    this.camPos.lerp(desired, 1 - Math.exp(-6 * dt));
    this.camLook.lerp(look, 1 - Math.exp(-7 * dt));
    this.shake = Math.max(0, this.shake - dt);
    const shakeAmt = this.shake * 0.18;
    this.camera.position.copy(this.camPos);
    this.camera.position.x += (Math.random() - 0.5) * shakeAmt;
    this.camera.position.y += (Math.random() - 0.5) * shakeAmt;
    this.camera.lookAt(this.camLook);
    const targetFov = 56 + clamp(player.speed / 28, 0, 1) * 12 + (player.boost > 0 ? 3 : 0);
    this.camera.fov = damp(this.camera.fov, targetFov, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  focus(root: THREE.Object3D, view: "side" | "rear"): void {
    const target = root.position.clone();
    target.y += 0.42;
    const yaw = root.rotation.y;
    const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    if (view === "side") this.camera.position.copy(target).addScaledVector(side, -3.1).addScaledVector(forward, 0.15).add(new THREE.Vector3(0, 0.35, 0));
    else this.camera.position.copy(target).addScaledVector(side, -2.1).addScaledVector(forward, -2.3).add(new THREE.Vector3(0, 0.7, 0));
    this.camera.lookAt(target);
    this.camera.fov = 42;
    this.camera.updateProjectionMatrix();
  }
}

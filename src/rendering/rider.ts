import * as THREE from "three";
import { PHYSICS } from "../config/gameplay";
import { RENDERING, TRICKS } from "../config/rendering";
import { clamp, damp, lerp } from "../shared/math";
import { cloneScene, enableShadows, findMesh, loadGltf } from "./assets";
import { RIDER_CLIPS, selectRiderClip, trickPose, type FaceName, type RiderClip, type RideState } from "./riderAnimation";

export type { RiderClip } from "./riderAnimation";

const WHEEL_NAMES = ["Wheel_FL", "Wheel_FR", "Wheel_BL", "Wheel_BR"] as const;
const FOOT_BONES = ["FootL", "FootR", "ToeL", "ToeR"] as const;
const AIR_POSES = ["Jump", "Air", "Land"] as const;

type GroundFoot = { blend: number; stride: number; lift: number };

type BoardRig = {
  root: THREE.Group;
  deck: THREE.Object3D;
  wheels: THREE.Object3D[];
};

export class RiderView {
  readonly root = new THREE.Group();
  private readonly aerialAssembly = new THREE.Group();
  readonly boardRoot = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private readonly boardMaterials: THREE.Material[] = [];
  private actions = new Map<string, THREE.AnimationAction>();
  private readonly fadeFrom = new Map<THREE.AnimationAction, number>();
  private fadeDuration = 0;
  private fadeElapsed = 0;
  private current: THREE.AnimationAction | null = null;
  private currentName: RiderClip | "" = "";
  private head: THREE.Mesh | null = null;
  private wheels: THREE.Object3D[] = [];
  private rider: THREE.Object3D | null = null;
  private deck: THREE.Object3D | null = null;
  private readonly rollingBoard = new THREE.Group();
  private trick: ReturnType<typeof trickPose>;
  private deckHalfWidth = 0;
  private readonly arms = new Map<"L" | "R", {
    upper: THREE.Object3D; elbow: THREE.Object3D; wrist: THREE.Object3D; finger: THREE.Object3D;
  }>();
  private spine?: THREE.Object3D;
  private readonly poseBases = new Map<THREE.Object3D, THREE.Quaternion>();
  private fence?: THREE.Vector3;
  private readonly braceBones: THREE.Object3D[] = [];
  private blinkTimer = 1.4;
  private face: FaceName = "Determined";
  private planted = false;
  private readonly anchors = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  private readonly legs = new Map<"L" | "R", { thigh: THREE.Object3D; shin: THREE.Object3D; foot: THREE.Object3D }>();
  private readonly ankle = new THREE.Vector3();
  private readonly footTarget = new THREE.Vector3();
  private readonly contactVertex = new THREE.Vector3();
  private readonly soles = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  private readonly wheelContact = new THREE.Vector3();
  private readonly toBoard = new THREE.Matrix4();
  private readonly shoeToBoard = new THREE.Matrix4();
  private readonly footRotation = new THREE.Quaternion();
  private readonly parentRotation = new THREE.Quaternion();
  private readonly hipPosition = new THREE.Vector3();
  private readonly kneePosition = new THREE.Vector3();
  private readonly anklePosition = new THREE.Vector3();
  private readonly legGoal = new THREE.Vector3();
  private readonly legDirection = new THREE.Vector3();
  private readonly legPole = new THREE.Vector3();
  private readonly bonePosition = new THREE.Vector3();
  private readonly childDirection = new THREE.Vector3();
  private readonly targetDirection = new THREE.Vector3();
  private readonly swing = new THREE.Quaternion();
  private readonly boneRotation = new THREE.Quaternion();
  private readonly boneParentRotation = new THREE.Quaternion();
  private gesturingBone: THREE.Object3D | undefined;
  private readonly gestureBase = new THREE.Quaternion();
  private readonly gestureAxis = new THREE.Vector3();
  private neck: THREE.Object3D | undefined;
  private chest: THREE.Object3D | undefined;
  private blinkRemaining = 0;
  private groundFoot: GroundFoot = { blend: 0, stride: 0, lift: 0 };
  private bodyLean = 0;
  private celebrationBlend = 0;
  private rampCompression = 0;
  private readonly mountOffset = new THREE.Vector3();
  private deckTopLocal = 0.157;
  private readonly deckCenterLocal = new THREE.Vector3();
  private shoeMeshes: { mesh: THREE.SkinnedMesh; left: number[]; right: number[] }[] = [];

  constructor(
    readonly id: string,
    private readonly tint: number | null,
  ) {}

  async load(modelUrl: string, boardUrl: string): Promise<void> {
    const [riderGltf, boardGltf] = await Promise.all([loadGltf(modelUrl), loadGltf(boardUrl)]);
    const rider = cloneScene(riderGltf.scene);
    enableShadows(rider, true, false);
    // Skate clips already face sideways (toes toward -X, feet along the board).
    // An extra quarter-turn lined the stance up with the nose and put the feet
    // off the narrow deck.
    rider.rotation.set(0, 0, 0);
    rider.position.set(0, 0, 0);

    const board = this.buildBoard(boardGltf.scene);
    this.deck = board.deck;
    this.rider = rider;
    this.rollingBoard.name = "Skateboard";
    this.rollingBoard.add(...board.root.children.slice());
    board.root.add(this.rollingBoard, rider);
    this.boardRoot.add(board.root);
    this.aerialAssembly.name = "AerialAssembly";
    this.aerialAssembly.add(this.boardRoot);
    this.root.add(this.aerialAssembly);

    this.mixer = new THREE.AnimationMixer(rider);
    for (const clip of riderGltf.animations) {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.actions.set(clip.name, action);
    }
    this.head = findHead(rider);
    this.neck = rider.getObjectByName("Neck");
    this.chest = rider.getObjectByName("Chest");
    this.spine = rider.getObjectByName("Spine");
    rider.traverse(node => {
      if (/^(Chest|Neck|Head|UpperArm.|Forearm.|Hand.|(Index|Middle|Little)3.)$/.test(node.name)) this.braceBones.push(node);
    });
    this.play("Cruise", 0);
    this.mixer.update(0);
    for (const side of ["L", "R"] as const) {
      const thigh = rider.getObjectByName(`Thigh${side}`);
      const shin = rider.getObjectByName(`Shin${side}`);
      const foot = rider.getObjectByName(`Foot${side}`);
      if (thigh && shin && foot) this.legs.set(side, { thigh, shin, foot });
      const upper = rider.getObjectByName(`UpperArm${side}`);
      const elbow = rider.getObjectByName(`Forearm${side}`);
      const wrist = rider.getObjectByName(`Hand${side}`);
      const finger = rider.getObjectByName(`Middle2${side}`);
      if (upper && elbow && wrist && finger) this.arms.set(side, { upper, elbow, wrist, finger });
    }
    this.collectShoeVerts();
    this.plantOnDeck();
    this.play("Idle", 0);
    this.applyFace();
  }

  dispose(): void {
    this.root.removeFromParent();
    this.mixer?.stopAllAction();
    if (this.rider) this.mixer?.uncacheRoot(this.rider);
    const skeletons = new Set<THREE.Skeleton>();
    this.root.traverse(object => {
      if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
    });
    for (const skeleton of skeletons) skeleton.dispose();
    for (const material of this.boardMaterials) material.dispose();
  }

  update(dt: number, speed: number, heightAt?: (x: number, z: number) => number, finish?: { place: number; elapsed: number }): void {
    this.aerialAssembly.rotation.z = (this.trick?.bodyRoll ?? 0) % (2 * Math.PI) || 0;
    const { contactLower, contactLean, celebrateLower, poseResponse } = RENDERING.rider;
    const contact = heightAt ? this.groundFoot.blend : 0;
    this.celebrationBlend = damp(this.celebrationBlend, this.currentName === "Celebrate" ? 1 : 0, poseResponse, dt);
    if (this.rider) {
      this.rider.quaternion.identity();
      this.rider.position.copy(this.mountOffset);
      this.rider.position.y -= contactLower * contact;
      this.rider.position.x -= contactLean * contact;
      this.rider.position.y -= celebrateLower * this.celebrationBlend + this.rampCompression;
    }
    this.restorePose();
    this.clearGesture();
    this.advanceFade(dt);
    this.mixer?.update(dt);
    if (finish) this.finishGesture(finish.place, finish.elapsed);
    else this.steerGesture();
    this.rotateDeck();
    this.keepFeetOnDeck(heightAt);
    if (this.trick?.grabWeight) this.grab(this.trick.name === "Indy" ? "R" : "L", this.trick.grabWeight, this.trick.cinematic);
    for (const wheel of this.wheels) wheel.rotation.x += speed * dt / wheel.scale.y;
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 2.2 + Math.random() * 2.4;
      this.blinkRemaining = 0.11;
    }
    this.blinkRemaining = Math.max(0, this.blinkRemaining - dt);
    this.applyFace();
    this.setBlink(this.blinkRemaining > 0 ? 1 : 0);
  }

  setSteerVisual(steer: number, slide: boolean, airPitch: number | null, rampAir: boolean, dt: number,
    surface: { forward: number; side: number }, speed: number, fence?: THREE.Vector3): void {
    const { roll, slideYaw, aerialTweak, poseResponse, steerLean } = RENDERING.rider;
    this.fence = fence;
    const { full, start } = RENDERING.rider.fenceBrace;
    const space = fence ? THREE.MathUtils.smoothstep(fence.length(), full, start) : 1;
    steer *= space;
    const pitch = airPitch ?? -Math.atan(surface.forward);
    const bank = airPitch === null ? Math.atan(surface.side * Math.cos(pitch)) : 0;
    const rotation = this.boardRoot.rotation;
    const response = dt > 0 ? 1 - Math.exp(-poseResponse * dt) : 1;
    rotation.set(
      lerp(rotation.x, pitch, response), lerp(rotation.y, steer * (slide ? slideYaw : rampAir ? aerialTweak : 0), response),
      lerp(rotation.z, bank - steer * roll, response), "YXZ",
    );
    this.bodyLean = lerp(this.bodyLean, -steer * steerLean * clamp(speed / PHYSICS.riding.tuckMinSpeed, 0, 1), response);
    // Remove residual slide and outward lean even during a fast lateral impact.
    if (fence) {
      rotation.y *= space;
      rotation.z = lerp(bank, rotation.z, space);
      this.bodyLean *= space;
    }

    // Support the board on the lowest wheel relative to the road plane in rider coordinates.
    let lift = 0;
    if (airPitch === null) {
      for (const wheel of this.wheels) {
        const p = this.wheelContact.set(wheel.position.x, wheel.position.y - wheel.scale.y, wheel.position.z)
          .applyQuaternion(this.boardRoot.quaternion);
        lift = Math.max(lift, surface.forward * p.z + surface.side * p.x - p.y);
      }
    }
    this.boardRoot.position.y = airPitch === null ? lift : lerp(this.boardRoot.position.y, 0, response);
  }

  private finishGesture(place: number, elapsed: number): void {
    const { nodAngle, bowAngle, response } = RENDERING.finishPose;
    const bone = place === 3 ? this.neck : place >= 4 ? this.chest : undefined;
    if (!bone) return;
    this.gesturingBone = bone;
    this.gestureBase.copy(bone.quaternion);
    const angle = place === 3 ? nodAngle * Math.sin(Math.PI * Math.min(elapsed, 1))
      : bowAngle * (1 - Math.exp(-elapsed * response));
    bone.rotateX(angle);
  }

  private clearGesture(): void {
    this.gesturingBone?.quaternion.copy(this.gestureBase);
    this.gesturingBone = undefined;
  }

  private steerGesture(): void {
    if (!this.chest?.parent || this.currentName === "Crash" || Math.abs(this.bodyLean) < 0.001) return;
    this.gesturingBone = this.chest;
    this.gestureBase.copy(this.chest.quaternion);
    this.boardRoot.getWorldQuaternion(this.footRotation);
    this.chest.parent.getWorldQuaternion(this.parentRotation).invert();
    this.gestureAxis.set(0, 0, 1).applyQuaternion(this.footRotation).applyQuaternion(this.parentRotation);
    this.chest.quaternion.premultiply(this.swing.setFromAxisAngle(this.gestureAxis, this.bodyLean));
  }

  driveRace(racer: RideState, phase: number, countdown: number | null, dt: number, prepare = 0): boolean {
    this.trick = trickPose(racer);
    if (this.trick?.grabWeight && (!this.spine || this.arms.size !== 2)) this.trick = undefined;
    const clip = selectRiderClip(racer, phase, countdown, this.currentName);
    const settings = RIDER_CLIPS[clip];
    this.play(clip, settings.fade);
    if (this.current && (clip === "Jump" || clip === "Land")) {
      // Sample one-shot clips from the simulation clock, including render frames that span several steps.
      const seconds = RIDER_CLIPS[clip].seconds;
      const remaining = clip === "Jump" ? racer.jumpTimer : racer.landTimer;
      this.current.paused = true;
      this.current.time = this.current.getClip().duration * clamp(1 - remaining / seconds, 0, 1);
    }
    const { rampPreparation, rampPoseResponse, landingCompression } = RENDERING.rider;
    const landing = clip === "Land"
      ? Math.sin(Math.PI * (1 - racer.landTimer / PHYSICS.jump.landSeconds) ** 0.65) * racer.landingImpact : 0;
    const compression = rampPreparation * prepare + landingCompression * landing;
    this.rampCompression = dt > 0 ? damp(this.rampCompression, compression, rampPoseResponse, dt) : compression;
    const finish = racer.finished && !racer.air && racer.landTimer <= 0;
    this.setFace(clip === "Crash" ? "Surprised" : racer.remounting ? "Worried"
      : finish ? racer.place === 1 ? "Excited" : racer.place >= 4 ? "Disappointed" : "Neutral"
      : "Determined");

    if (clip === "Push" && this.current) {
      const pushPhase = phase >= 0 ? phase : PHYSICS.launch.contactStart;
      this.current.paused = true;
      this.current.time = pushPhase * this.current.getClip().duration;
    }
    if (clip === "Push" && phase >= 0) {
      this.pushFoot(phase);
    } else {
      const braking = clip === "Push";
      this.groundFoot.blend = damp(this.groundFoot.blend, braking ? 1 : 0, RENDERING.rider.poseResponse, dt);
      if (braking) {
        this.groundFoot.stride = RENDERING.rider.brakeReach;
        this.groundFoot.lift = 0;
      }
    }
    if (racer.air || clip === "Land" || racer.crashed || countdown !== null || finish) this.groundFoot.blend = 0;
    return this.groundFoot.blend > 0.001;
  }

  private pushFoot(phase: number): void {
    const { contactStart, contactEnd } = PHYSICS.launch;
    const { pushStride, footLift } = RENDERING.rider;
    const blend = THREE.MathUtils.smoothstep(phase, 0, contactStart)
      * (1 - THREE.MathUtils.smoothstep(phase, contactEnd, 1));
    const stroke = THREE.MathUtils.clamp((phase - contactStart) / (contactEnd - contactStart), 0, 1);
    this.groundFoot.blend = blend;
    this.groundFoot.stride = pushStride * (0.27 - stroke);
    this.groundFoot.lift = footLift * (1 - blend);
  }

  resetPose(): void {
    this.fence = undefined;
    this.restorePose();
    this.trick = undefined;
    this.aerialAssembly.rotation.z = 0;
    this.rotateDeck();
    this.rider?.quaternion.identity();
    this.boardRoot.rotation.set(0, 0, 0);
    this.boardRoot.position.y = 0;
    this.clearGesture();
    this.mixer?.stopAllAction();
    this.current = null;
    this.currentName = "";
    this.fadeFrom.clear();
    this.fadeDuration = this.fadeElapsed = 0;
    this.groundFoot.blend = this.bodyLean = this.celebrationBlend = this.rampCompression = 0;
    this.rider?.position.copy(this.mountOffset);
    this.play("Idle", 0);
    this.mixer?.update(0);
    this.keepFeetOnDeck();
  }

  stance(): {
    deckTop: number;
    deckCenter: [number, number, number];
    feet: Record<string, [number, number, number]>;
    riderParent: string;
    local: Record<string, number | string>;
  } | null {
    if (!this.rider || !this.deck) return null;
    this.root.updateMatrixWorld(true);
    const deckBox = new THREE.Box3().setFromObject(this.deck);
    const center = deckBox.getCenter(new THREE.Vector3());
    const feet: Record<string, [number, number, number]> = {};
    for (const name of FOOT_BONES) {
      const bone = this.rider.getObjectByName(name);
      if (!bone) continue;
      const p = new THREE.Vector3();
      bone.getWorldPosition(p);
      feet[name] = [p.x, p.y, p.z];
    }
    const localFeet = this.footCenterLocal();
    return {
      deckTop: deckBox.max.y,
      deckCenter: [center.x, deckBox.max.y, center.z],
      feet,
      riderParent: this.rider.parent?.name || this.rider.parent?.type || "",
      local: {
        deckTop: this.deckTopLocal,
        footY: this.lowestFootY(),
        footX: localFeet.x,
        footZ: localFeet.z,
        riderY: this.rider.position.y,
        soleY: this.shoeContactLocal().minY,
        shoeX: this.shoeContactLocal().x,
        shoeZ: this.shoeContactLocal().z,
        deckX: this.deckCenterLocal.x,
        deckZ: this.deckCenterLocal.z,
        riderX: this.rider.position.x,
        riderZ: this.rider.position.z,
        clip: this.currentName,
        trick: this.trick?.name ?? "",
        deckRoll: this.rollingBoard.rotation.z,
        bodyRoll: this.aerialAssembly.rotation.z,
        shoeVerts: this.shoeMeshes.reduce((sum, item) => sum + item.left.length + item.right.length, 0),
      },
    };
  }

  footGaps(): Record<string, number> | null {
    if (!this.rider || !this.deck) return null;
    this.root.updateMatrixWorld(true);
    const board = this.rider.parent ?? this.boardRoot;
    const inv = new THREE.Matrix4().copy(board.matrixWorld).invert();
    const vertex = new THREE.Vector3();
    const gaps: Record<string, number> = { L: Infinity, R: Infinity };
    for (const item of this.shoeMeshes) {
      if (item.mesh.name !== "Trainers") continue;
      item.mesh.skeleton.update();
      const skinIndex = item.mesh.geometry.attributes.skinIndex;
      const skinWeight = item.mesh.geometry.attributes.skinWeight;
      for (let i = 0; i < item.mesh.geometry.attributes.position.count; i++) {
        let left = 0;
        let right = 0;
        for (let k = 0; k < 4; k++) {
          const bone = item.mesh.skeleton.bones[skinIndex.getComponent(i, k)]?.name ?? "";
          const w = skinWeight.getComponent(i, k);
          if (/L$/.test(bone) && /foot|toe/i.test(bone)) left += w;
          if (/R$/.test(bone) && /foot|toe/i.test(bone)) right += w;
        }
        if (left < 0.35 && right < 0.35) continue;
        item.mesh.getVertexPosition(i, vertex);
        vertex.applyMatrix4(item.mesh.matrixWorld).applyMatrix4(inv);
        const side = left >= right ? "L" : "R";
        gaps[side] = Math.min(gaps[side], vertex.y);
      }
    }
    return {
      deck: this.deckTopLocal,
      left: gaps.L,
      right: gaps.R,
      leftGap: gaps.L - this.deckTopLocal,
      rightGap: gaps.R - this.deckTopLocal,
    };
  }

  deckProfile(): Record<string, number> | null {
    if (!this.deck) return null;
    this.root.updateMatrixWorld(true);
    const board = this.rider?.parent ?? this.boardRoot;
    const inv = new THREE.Matrix4().copy(board.matrixWorld).invert();
    const mesh = this.deck as THREE.Mesh;
    const pos = mesh.geometry?.attributes?.position;
    if (!pos) return null;
    let maxY = -Infinity;
    let minY = Infinity;
    let maxAbsZ = 0;
    let maxAbsX = 0;
    const v = new THREE.Vector3();
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);
      pts.push(v.clone());
      maxY = Math.max(maxY, v.y);
      minY = Math.min(minY, v.y);
      maxAbsZ = Math.max(maxAbsZ, Math.abs(v.z));
      maxAbsX = Math.max(maxAbsX, Math.abs(v.x));
    }
    const band = (limit: number) => {
      let top = -Infinity;
      for (const p of pts) if (Math.abs(p.z) < limit) top = Math.max(top, p.y);
      return top;
    };
    return {
      maxY,
      minY,
      maxAbsZ,
      maxAbsX,
      topZ20: band(maxAbsZ * 0.2),
      topZ40: band(maxAbsZ * 0.4),
      topZ60: band(maxAbsZ * 0.6),
      deckTopLocal: this.deckTopLocal,
    };
  }

  lowestShoeWorld(): THREE.Vector3 | null {
    const debug = this.contactDebug();
    if (!debug?.lowest) return null;
    const lowest = debug.lowest as { worldY: number };
    // Recompute the world point for the lowest trainer vertex.
    if (!this.rider) return null;
    this.root.updateMatrixWorld(true);
    const board = this.rider.parent ?? this.boardRoot;
    const inv = new THREE.Matrix4().copy(board.matrixWorld).invert();
    const vertex = new THREE.Vector3();
    let best: THREE.Vector3 | null = null;
    let bestY = Infinity;
    for (const item of this.shoeMeshes) {
      item.mesh.skeleton.update();
      for (const index of [...item.left, ...item.right]) {
        item.mesh.getVertexPosition(index, vertex);
        const world = vertex.clone().applyMatrix4(item.mesh.matrixWorld);
        const localY = world.clone().applyMatrix4(inv).y;
        if (localY < bestY) {
          bestY = localY;
          best = world.clone();
        }
      }
    }
    void lowest;
    return best;
  }

  contactDebug(): Record<string, unknown> | null {
    if (!this.rider || !this.deck) return null;
    this.root.updateMatrixWorld(true);
    const bones: string[] = [];
    this.rider.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) bones.push(obj.name);
    });
    const board = this.rider.parent ?? this.boardRoot;
    const inv = new THREE.Matrix4().copy(board.matrixWorld).invert();
    let lowest: Record<string, unknown> | null = null;
    const vertex = new THREE.Vector3();
    for (const item of this.shoeMeshes) {
      item.mesh.skeleton.update();
      const skinIndex = item.mesh.geometry.attributes.skinIndex;
      const skinWeight = item.mesh.geometry.attributes.skinWeight;
      for (const index of [...item.left, ...item.right]) {
        item.mesh.getVertexPosition(index, vertex);
        const world = vertex.clone().applyMatrix4(item.mesh.matrixWorld);
        const local = world.clone().applyMatrix4(inv);
        if (!lowest || local.y < (lowest.localY as number)) {
          const influences = [];
          for (let k = 0; k < 4; k++) {
            const boneIndex = skinIndex.getComponent(index, k);
            influences.push({
              bone: item.mesh.skeleton.bones[boneIndex]?.name,
              w: +skinWeight.getComponent(index, k).toFixed(3),
            });
          }
          lowest = { localY: local.y, worldY: world.y, mesh: item.mesh.name, index, influences };
        }
      }
    }
    const deckBox = new THREE.Box3().setFromObject(this.deck);
    return {
      bones,
      lowest,
      deckMaxY: deckBox.max.y,
      deckMinY: deckBox.min.y,
      shoeMeshes: this.shoeMeshes.map((item) => ({ name: item.mesh.name, count: item.left.length + item.right.length, verts: item.mesh.geometry.attributes.position.count })),
    };
  }

  contactWorld(): { soleY: number; deckY: number; riderMinY: number; gap: number } | null {
    if (!this.rider || !this.deck) return null;
    this.root.updateMatrixWorld(true);
    const shoe = this.shoeContactLocal();
    const board = this.rider.parent ?? this.boardRoot;
    const sole = new THREE.Vector3(shoe.x, shoe.minY, shoe.z).applyMatrix4(board.matrixWorld);
    const deckBox = new THREE.Box3().setFromObject(this.deck);
    let riderMinY = Infinity;
    const vertex = new THREE.Vector3();
    this.rider.traverse((obj) => {
      const mesh = obj as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.skeleton.update();
      const count = mesh.geometry.attributes.position.count;
      for (let i = 0; i < count; i += 3) {
        mesh.getVertexPosition(i, vertex);
        vertex.applyMatrix4(mesh.matrixWorld);
        riderMinY = Math.min(riderMinY, vertex.y);
      }
    });
    return { soleY: sole.y, deckY: deckBox.max.y, riderMinY, gap: sole.y - deckBox.max.y };
  }

  play(name: RiderClip, fade = 0.18): void {
    if (!this.mixer) return;
    const next = this.actions.get(name);
    if (!next) return;
    if (this.currentName === name) {
      if (fade === 0) {
        next.paused = false;
        next.setEffectiveTimeScale(1);
        if (this.fadeDuration > 0) this.finishFade();
      }
      return;
    }
    if (!this.fadeFrom.has(next)) {
      const settings = RIDER_CLIPS[name];
      const once = "once" in settings;
      next.reset().setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      next.clampWhenFinished = once;
      next.setEffectiveTimeScale(1);
      next.setEffectiveWeight(0).play();
    }
    this.fadeFrom.set(next, next.getEffectiveWeight());
    for (const action of this.fadeFrom.keys()) this.fadeFrom.set(action, action.getEffectiveWeight());
    this.fadeDuration = this.current ? fade : 0;
    this.fadeElapsed = 0;
    this.current = next;
    this.currentName = name;
    if (this.fadeDuration === 0) this.finishFade();
  }

  private advanceFade(dt: number): void {
    if (this.fadeDuration === 0) return;
    this.fadeElapsed += dt;
    if (this.fadeElapsed >= this.fadeDuration) {
      this.finishFade();
      return;
    }
    const blend = THREE.MathUtils.smoothstep(this.fadeElapsed, 0, this.fadeDuration);
    for (const [action, from] of this.fadeFrom) {
      action.setEffectiveWeight(THREE.MathUtils.lerp(from, action === this.current ? 1 : 0, blend));
    }
  }

  private finishFade(): void {
    if (!this.current) return;
    for (const action of this.fadeFrom.keys()) {
      if (action !== this.current) action.stop();
    }
    this.fadeFrom.clear();
    this.current.setEffectiveWeight(1);
    this.fadeFrom.set(this.current, 1);
    this.fadeDuration = 0;
  }

  setFace(face: FaceName): void {
    if (this.face === face) return;
    this.face = face;
    this.applyFace();
  }

  private setBlink(value: number): void {
    if (!this.head?.morphTargetDictionary || !this.head.morphTargetInfluences) return;
    for (const key of ["Blink.L", "Blink.R"]) {
      const index = this.head.morphTargetDictionary[key];
      if (index !== undefined) this.head.morphTargetInfluences[index] = value;
    }
  }

  private applyFace(): void {
    if (!this.head?.morphTargetDictionary || !this.head.morphTargetInfluences) return;
    const dict = this.head.morphTargetDictionary;
    const influences = this.head.morphTargetInfluences;
    for (const [name, index] of Object.entries(dict)) {
      if (name === "Blink.L" || name === "Blink.R") continue;
      influences[index] = name === this.face ? 0.85 : 0;
    }
  }

  private buildBoard(source: THREE.Object3D): BoardRig {
    const root = new THREE.Group();
    const deck = source.getObjectByName("Deck")?.clone(true) ?? new THREE.Group();
    root.add(deck);
    for (const name of ["Truck_Front", "Truck_Back"]) {
      const part = source.getObjectByName(name)?.clone(true);
      if (part) root.add(part);
    }
    const wheels: THREE.Object3D[] = [];
    for (const name of WHEEL_NAMES) {
      const wheel = source.getObjectByName(name)?.clone(true);
      if (!wheel) continue;
      root.add(wheel);
      wheels.push(wheel);
    }
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      if (this.tint !== null) {
        const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone();
        if ("color" in material) {
          const colored = material as THREE.MeshStandardMaterial;
          colored.color = colored.color.clone().lerp(new THREE.Color(this.tint), 0.55);
        }
        mesh.material = material;
        this.boardMaterials.push(material);
      }
    });
    this.wheels = wheels;
    const deckMesh = findMesh(root, "Deck") ?? deck;
    root.name = "Board";
    return { root, deck: deckMesh, wheels };
  }

  private plantOnDeck(): void {
    if (!this.rider || !this.deck) return;
    this.rider.position.set(0, 0, 0);
    this.rider.rotation.set(0, 0, 0);
    const board = this.rider.parent ?? this.boardRoot;
    board.updateMatrixWorld(true);
    const deckBox = new THREE.Box3().setFromObject(this.deck);
    const deckCenter = deckBox.getCenter(new THREE.Vector3());
    const inv = new THREE.Matrix4().copy(board.matrixWorld).invert();
    deckCenter.applyMatrix4(inv);
    this.deckCenterLocal.copy(deckCenter);
    this.deckHalfWidth = (deckBox.max.x - deckBox.min.x) / 2;
    // The deck mesh rises at the kicktail. Feet stand on the flat middle, which
    // sits below the bounding-box top.
    this.deckTopLocal = this.flatDeckTop(board);
    this.root.updateMatrixWorld(true);
    const shoe = this.shoeContactLocal();
    this.mountOffset.set(this.deckCenterLocal.x - shoe.x, this.deckTopLocal - shoe.minY, this.deckCenterLocal.z - shoe.z);
    this.rider.position.copy(this.mountOffset);
    this.root.updateMatrixWorld(true);
    for (const [side, leg] of this.legs) {
      board.worldToLocal(leg.foot.getWorldPosition(this.anchors[side]));
    }
    this.planted = true;
    this.keepFeetOnDeck();
  }

  private flatDeckTop(board: THREE.Object3D): number {
    const mesh = this.deck as THREE.Mesh | null;
    const position = mesh?.geometry?.attributes.position;
    if (!mesh || !position) return this.deckTopLocal;
    board.updateMatrixWorld(true);
    mesh.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(board.matrixWorld).invert();
    const vertex = new THREE.Vector3();
    let maxAbsZ = 0;
    const samples: Array<{ y: number; z: number }> = [];
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);
      samples.push({ y: vertex.y, z: vertex.z });
      maxAbsZ = Math.max(maxAbsZ, Math.abs(vertex.z));
    }
    let top = -Infinity;
    const limit = maxAbsZ * 0.62;
    for (const sample of samples) {
      if (Math.abs(sample.z) <= limit) top = Math.max(top, sample.y);
    }
    return Number.isFinite(top) ? top : this.deckTopLocal;
  }

  private keepFeetOnDeck(heightAt?: (x: number, z: number) => number): void {
    const rider = this.rider;
    const board = rider?.parent;
    if (!this.planted || !rider || !board || this.currentName === "Crash") return;
    this.root.updateMatrixWorld(true);
    this.toBoard.copy(board.matrixWorld).invert();
    if (this.fence && !this.trick?.grabWeight) this.braceAtFence(rider, board, this.fence);
    this.readSoles();
    // Jump, Air and Land were authored with a free jump arc. The simulated board
    // already travels vertically, so remove the shared lift before pinning each shoe.
    const lift = this.airPoseActive()
      ? Math.max(0, Math.min(this.soles.L.y, this.soles.R.y) - this.deckTopLocal) : 0;
    let shift = Number.isFinite(lift) ? -lift : 0;
    if (this.trick) {
      const { grabWeight, tuck, release } = this.trick;
      shift += TRICKS.flip.bodyLift * release - TRICKS.grab.compress * grabWeight - TRICKS.ollie.compress * tuck
        - TRICKS.bodyRoll.crouch * this.trick.bodyCrouch;
    }
    if (shift !== 0) {
      rider.position.y += shift;
      rider.updateMatrixWorld(true);
      this.soles.L.y += shift;
      this.soles.R.y += shift;
    }
    for (const [side, leg] of this.legs) {
      const sole = this.soles[side];
      if (!Number.isFinite(sole.y)) continue;
      const anchor = this.anchors[side];
      leg.foot.getWorldPosition(this.ankle).applyMatrix4(this.toBoard);
      this.footTarget.set(anchor.x, this.deckTopLocal + this.ankle.y - sole.y, anchor.z);
      if (this.trick?.release) {
        this.footTarget.y += TRICKS.flip.lift * this.trick.release;
        if (side === "L") this.footTarget.x -= TRICKS.flip.flick * this.trick.flick;
      }
      board.localToWorld(this.footTarget);

      if (heightAt && side === "R") {
        const contact = this.groundFoot;
        const gap = this.fence?.length() ?? Infinity;
        const { full, pushReach } = RENDERING.rider.fenceBrace;
        const extension = THREE.MathUtils.smoothstep(gap, PHYSICS.collision.fenceHalfWidth, full);
        this.contactVertex.set(RENDERING.rider.footSide * lerp(pushReach, 1, extension), 0, contact.stride * extension);
        this.root.localToWorld(this.contactVertex);
        this.contactVertex.y = heightAt(this.contactVertex.x, this.contactVertex.z) + contact.lift;
        // The target is the sole's road contact point. The IK solver works at the ankle.
        this.contactVertex.add(this.ankle.sub(sole).applyQuaternion(board.getWorldQuaternion(this.parentRotation)));
        this.footTarget.lerp(this.contactVertex, contact.blend);
      }
      leg.foot.getWorldQuaternion(this.footRotation);
      this.solveLimb(leg.thigh, leg.shin, leg.foot, this.footTarget);
      if (leg.foot.parent) {
        leg.foot.parent.getWorldQuaternion(this.parentRotation);
        leg.foot.quaternion.copy(this.parentRotation.invert().multiply(this.footRotation));
      }
      leg.foot.updateMatrixWorld(true);
    }
  }

  private braceAtFence(rider: THREE.Object3D, board: THREE.Object3D, fence: THREE.Vector3): void {
    const { margin, maxLean, headRadius, chestRadius } = RENDERING.rider.fenceBrace;
    const gap = fence.length();
    const outward = fence.clone().normalize();
    const pivot = board.localToWorld(new THREE.Vector3(0, this.deckTopLocal, 0));
    let lean = 0;
    for (const bone of this.braceBones) {
      const p = this.contactVertex.setFromMatrixPosition(bone.matrixWorld).sub(pivot);
      const radius = bone.name === "Head" ? headRadius : bone.name === "Chest" ? chestRadius : margin;
      const excess = p.dot(outward) + radius - gap;
      if (excess > 0) lean = Math.max(lean, Math.atan2(excess, Math.max(0.1, p.y)));
    }
    if (lean === 0) return;
    const axis = this.gestureAxis.set(-outward.z, 0, outward.x)
      .applyQuaternion(board.getWorldQuaternion(this.parentRotation).invert());
    rider.quaternion.setFromAxisAngle(axis, Math.min(lean, maxLean));
    rider.updateMatrixWorld(true);
    // Some tuck clips trail a hand low behind the hip. Fold that arm in
    // instead of tipping the whole rider farther away from the board.
    for (const { upper, elbow, wrist, finger } of this.arms.values()) {
      const hand = wrist.getWorldPosition(new THREE.Vector3());
      const tip = finger.getWorldPosition(new THREE.Vector3());
      const excess = Math.max(hand.dot(outward), tip.dot(outward)) - pivot.dot(outward) + margin - gap;
      if (excess <= 0) continue;
      for (const bone of [upper, elbow, wrist]) this.poseBases.set(bone, bone.quaternion.clone());
      wrist.getWorldQuaternion(this.footRotation);
      this.solveLimb(upper, elbow, wrist, hand.addScaledVector(outward, -excess));
      wrist.quaternion.copy(elbow.getWorldQuaternion(this.parentRotation).invert().multiply(this.footRotation));
      wrist.updateMatrixWorld(true);
    }
  }

  private rotateDeck(): void {
    // Everything mounted to the deck shares a pivot along the flat top.
    // The rider stays in the unrolled riding frame.
    const angle = this.trick?.roll ?? 0;
    const drop = (this.trick?.release ?? 0) * TRICKS.flip.drop;
    this.rollingBoard.rotation.z = angle;
    this.rollingBoard.position.set(this.deckTopLocal * Math.sin(angle),
      this.deckTopLocal * (1 - Math.cos(angle)) - drop, 0);
  }

  private restorePose(): void {
    for (const [bone, rotation] of this.poseBases) bone.quaternion.copy(rotation);
    this.poseBases.clear();
  }

  private grab(side: "L" | "R", weight: number, cinematic: boolean): void {
    const spine = this.spine!;
    const { upper, elbow, wrist, finger } = this.arms.get(side)!;
    const board = this.rider!.parent!;
    const sign = side === "R" ? -1 : 1; // Rear hand on toe edge, lead hand on heel edge.
    const settings = TRICKS.grab;
    const world = (node: THREE.Object3D) => node.getWorldPosition(new THREE.Vector3());
    const rail = sign * this.deckHalfWidth;
    const height = Math.sqrt(Math.max(0, world(finger).distanceToSquared(world(wrist))
      - (settings.wristOut - settings.fingerClearance) ** 2));
    const target = board.localToWorld(new THREE.Vector3(rail + sign * settings.wristOut,
      this.deckTopLocal + height, 0));
    const contact = board.localToWorld(new THREE.Vector3(rail + sign * settings.fingerClearance, this.deckTopLocal, 0));
    for (const bone of [spine, upper, elbow, wrist]) this.poseBases.set(bone, bone.quaternion.clone());

    // Fold the torso only far enough for this rig's arm to reach with a bent elbow.
    // Intersect the shoulder's arc around the spine with the wrist reach sphere.
    const pivot = world(spine), shoulder = world(upper), joint = world(elbow);
    const reach = (shoulder.distanceTo(joint) + joint.distanceTo(world(wrist))) * settings.elbowBend;
    const axis = target.clone().sub(pivot);
    const distance = axis.length();
    axis.normalize();
    const radius = shoulder.distanceTo(pivot);
    const along = clamp((radius ** 2 + distance ** 2 - reach ** 2) / (2 * distance), -radius, radius);
    const boardRotation = board.getWorldQuaternion(new THREE.Quaternion());
    const pole = new THREE.Vector3(0, 1, side === "R" ? settings.rearFold : settings.leadFold).applyQuaternion(boardRotation);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    const goal = pivot.clone().addScaledVector(axis, along).addScaledVector(pole, Math.sqrt(Math.max(0, radius ** 2 - along ** 2)));
    this.aimChild(spine, upper, goal);
    if (this.neck) {
      this.poseBases.set(this.neck, this.neck.quaternion.clone());
      const counter = new THREE.Quaternion().setFromUnitVectors(goal.sub(pivot).normalize(), shoulder.sub(pivot).normalize())
        .slerp(new THREE.Quaternion(), 1 - settings.headCounter);
      const parent = this.neck.parent!.getWorldQuaternion(new THREE.Quaternion());
      this.neck.quaternion.premultiply(parent.clone().invert().multiply(counter).multiply(parent));
    }
    const bend = new THREE.Vector3(sign, 0, -sign * settings.elbowSweep).applyQuaternion(boardRotation);
    this.solveLimb(upper, elbow, wrist, target, bend);
    this.aimChild(wrist, finger, contact);
    if (cinematic) {
      const free = this.arms.get(side === "R" ? "L" : "R")!;
      const { balanceOut, balanceUp } = TRICKS.cinematicGrab;
      const offset = new THREE.Vector3(-sign * balanceOut, balanceUp, 0).applyQuaternion(boardRotation);
      this.poseBases.set(free.upper, free.upper.quaternion.clone());
      this.aimChild(free.upper, free.elbow, world(free.elbow).add(offset));
    }
    for (const [bone, base] of this.poseBases) bone.quaternion.slerp(base, 1 - weight);
    spine.updateMatrixWorld(true);
  }

  private airPoseActive(): boolean {
    return AIR_POSES.some((name) => {
      const action = this.actions.get(name);
      return action !== undefined && this.fadeFrom.has(action);
    });
  }

  private readSoles(): void {
    this.soles.L.y = this.soles.R.y = Infinity;
    for (const item of this.shoeMeshes) {
      this.shoeToBoard.multiplyMatrices(this.toBoard, item.mesh.matrixWorld);
      this.readSole(item.mesh, item.left, this.soles.L);
      this.readSole(item.mesh, item.right, this.soles.R);
    }
  }

  private readSole(mesh: THREE.SkinnedMesh, indices: number[], sole: THREE.Vector3): void {
    for (const index of indices) {
      mesh.getVertexPosition(index, this.contactVertex);
      this.contactVertex.applyMatrix4(this.shoeToBoard);
      if (this.contactVertex.y < sole.y) sole.copy(this.contactVertex);
    }
  }

  private solveLimb(thigh: THREE.Object3D, shin: THREE.Object3D, foot: THREE.Object3D, target: THREE.Vector3,
    bend?: THREE.Vector3): void {
    thigh.updateMatrixWorld(true);
    const hip = thigh.getWorldPosition(this.hipPosition);
    const knee = shin.getWorldPosition(this.kneePosition);
    const ankle = foot.getWorldPosition(this.anklePosition);
    const lenA = hip.distanceTo(knee);
    const lenB = knee.distanceTo(ankle);
    const goal = this.legGoal.copy(target);
    const toTarget = this.legDirection.subVectors(goal, hip);
    let dist = toTarget.length();
    const maxLen = Math.max(0.001, lenA + lenB - 1e-4);
    const minLen = Math.abs(lenA - lenB) + 1e-4;
    if (dist > maxLen) {
      toTarget.multiplyScalar(maxLen / Math.max(dist, 1e-5));
      dist = maxLen;
      goal.copy(hip).add(toTarget);
    } else if (dist < minLen) {
      toTarget.multiplyScalar(minLen / Math.max(dist, 1e-5));
      dist = minLen;
      goal.copy(hip).add(toTarget);
    }
    const dir = toTarget.normalize();
    const pole = this.legPole.subVectors(knee, hip);
    if (bend) pole.copy(bend);
    pole.addScaledVector(dir, -pole.dot(dir));
    if (pole.lengthSq() < 1e-8) {
      pole.set(dir.y, -dir.x, 0);
      if (pole.lengthSq() < 1e-8) pole.set(1, 0, 0);
    }
    pole.normalize();
    const cosA = THREE.MathUtils.clamp((lenA * lenA + dist * dist - lenB * lenB) / (2 * lenA * dist), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const newKnee = knee.copy(hip).addScaledVector(dir, cosA * lenA).addScaledVector(pole, sinA * lenA);
    this.aimChild(thigh, shin, newKnee);
    this.aimChild(shin, foot, goal);
  }

  private aimChild(bone: THREE.Object3D, child: THREE.Object3D, targetWorld: THREE.Vector3): void {
    bone.updateMatrixWorld(true);
    const bonePos = bone.getWorldPosition(this.bonePosition);
    const from = child.getWorldPosition(this.childDirection).sub(bonePos);
    const to = this.targetDirection.subVectors(targetWorld, bonePos);
    if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return;
    from.normalize();
    to.normalize();
    const swing = this.swing.setFromUnitVectors(from, to);
    const worldQ = bone.getWorldQuaternion(this.boneRotation);
    const next = swing.multiply(worldQ);
    const parentQ = bone.parent?.getWorldQuaternion(this.boneParentRotation) ?? this.boneParentRotation.identity();
    bone.quaternion.copy(parentQ.invert().multiply(next));
    bone.updateMatrixWorld(true);
  }

  private collectShoeVerts(): void {
    this.shoeMeshes = [];
    if (!this.rider) return;
    this.rider.traverse((obj) => {
      const mesh = obj as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || mesh.name !== "Trainers") return;
      const skinIndex = mesh.geometry.attributes.skinIndex;
      const skinWeight = mesh.geometry.attributes.skinWeight;
      if (!skinIndex || !skinWeight) return;
      const footBones = new Set<number>();
      mesh.skeleton.bones.forEach((bone, index) => {
        if (/foot|toe/i.test(bone.name)) footBones.add(index);
      });
      if (footBones.size === 0) return;
      const left: number[] = [];
      const right: number[] = [];
      for (let i = 0; i < skinIndex.count; i++) {
        let leftWeight = 0;
        let rightWeight = 0;
        for (let k = 0; k < 4; k++) {
          const boneIndex = skinIndex.getComponent(i, k);
          if (!footBones.has(boneIndex)) continue;
          const bone = mesh.skeleton.bones[boneIndex]?.name ?? "";
          const weight = skinWeight.getComponent(i, k);
          if (bone.endsWith("L")) leftWeight += weight;
          else if (bone.endsWith("R")) rightWeight += weight;
        }
        if (leftWeight < 0.35 && rightWeight < 0.35) continue;
        if (leftWeight >= rightWeight) left.push(i);
        else right.push(i);
      }
      if (left.length || right.length) this.shoeMeshes.push({ mesh, left, right });
    });
  }

  private shoeContactLocal(): { minY: number; x: number; z: number; count: number } {
    const board = this.rider?.parent ?? this.boardRoot;
    board.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(board.matrixWorld).invert();
    const vertex = new THREE.Vector3();
    let minY = Infinity;
    let x = 0;
    let z = 0;
    let count = 0;
    for (const item of this.shoeMeshes) {
      item.mesh.skeleton.update();
      item.mesh.updateMatrixWorld(true);
      for (const index of item.left) {
        item.mesh.getVertexPosition(index, vertex);
        vertex.applyMatrix4(item.mesh.matrixWorld).applyMatrix4(inv);
        minY = Math.min(minY, vertex.y);
        x += vertex.x;
        z += vertex.z;
        count += 1;
      }
      for (const index of item.right) {
        item.mesh.getVertexPosition(index, vertex);
        vertex.applyMatrix4(item.mesh.matrixWorld).applyMatrix4(inv);
        minY = Math.min(minY, vertex.y);
        x += vertex.x;
        z += vertex.z;
        count += 1;
      }
    }
    if (!count) return { minY: 0, x: 0, z: 0, count: 0 };
    return { minY, x: x / count, z: z / count, count };
  }

  private footCenterLocal(): THREE.Vector3 {
    const mid = new THREE.Vector3();
    let count = 0;
    if (!this.rider) return mid;
    const inv = new THREE.Matrix4().copy(this.boardRoot.matrixWorld).invert();
    for (const name of FOOT_BONES) {
      const bone = this.rider.getObjectByName(name);
      if (!bone) continue;
      const p = new THREE.Vector3();
      bone.getWorldPosition(p);
      p.applyMatrix4(inv);
      mid.add(p);
      count += 1;
    }
    if (count > 0) mid.multiplyScalar(1 / count);
    return mid;
  }

  private lowestFootY(): number {
    let lowest = Infinity;
    if (!this.rider) return 0;
    const inv = new THREE.Matrix4().copy(this.boardRoot.matrixWorld).invert();
    for (const name of FOOT_BONES) {
      const bone = this.rider.getObjectByName(name);
      if (!bone) continue;
      const p = new THREE.Vector3();
      bone.getWorldPosition(p);
      p.applyMatrix4(inv);
      lowest = Math.min(lowest, p.y);
    }
    return Number.isFinite(lowest) ? lowest : 0;
  }
}

function findHead(root: THREE.Object3D): THREE.Mesh | null {
  let head: THREE.Mesh | null = null;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!head && mesh.isMesh && mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0) head = mesh;
  });
  return head;
}

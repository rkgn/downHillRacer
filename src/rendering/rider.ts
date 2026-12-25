import * as THREE from "three";
import { PHYSICS } from "../config/gameplay";
import { RENDERING } from "../config/rendering";
import { damp } from "../shared/math";
import { cloneScene, enableShadows, findMesh, loadGltf } from "./assets";

export type RiderClip =
  | "Idle"
  | "Push"
  | "Cruise"
  | "CarveLeft"
  | "CarveRight"
  | "Tuck"
  | "Jump"
  | "Air"
  | "Land"
  | "Crash"
  | "Celebrate";

export type FaceName = "Determined" | "Surprised" | "Excited" | "Worried" | "Disappointed" | "Neutral";

const WHEEL_NAMES = ["Wheel_FL", "Wheel_FR", "Wheel_BL", "Wheel_BR"] as const;
const FOOT_BONES = ["FootL", "FootR", "ToeL", "ToeR"] as const;

type GroundFoot = { blend: number; stride: number; lift: number; heightAt: (forward: number, lateral: number) => number };

type BoardRig = {
  root: THREE.Group;
  deck: THREE.Object3D;
  wheels: THREE.Object3D[];
};

export class RiderView {
  readonly root = new THREE.Group();
  readonly boardRoot = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName = "";
  private head: THREE.Mesh | null = null;
  private wheels: THREE.Object3D[] = [];
  private rider: THREE.Object3D | null = null;
  private deck: THREE.Object3D | null = null;
  private blinkTimer = 1.4;
  private face: FaceName = "Determined";
  private planted = false;
  private readonly anchors = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  private readonly legs = new Map<"L" | "R", { thigh: THREE.Object3D; shin: THREE.Object3D; foot: THREE.Object3D }>();
  private readonly ankle = new THREE.Vector3();
  private readonly footTarget = new THREE.Vector3();
  private readonly contactVertex = new THREE.Vector3();
  private readonly toBoard = new THREE.Matrix4();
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
  private neck: THREE.Object3D | undefined;
  private chest: THREE.Object3D | undefined;
  private blinkRemaining = 0;
  private brakeBlend = 0;
  private celebrationBlend = 0;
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
    board.root.add(rider);
    this.boardRoot.add(board.root);
    this.root.add(this.boardRoot);

    this.mixer = new THREE.AnimationMixer(rider);
    for (const clip of riderGltf.animations) {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.actions.set(clip.name, action);
    }
    this.head = findHead(rider);
    this.neck = rider.getObjectByName("Neck");
    this.chest = rider.getObjectByName("Chest");
    this.play("Cruise", 0);
    this.mixer.update(0);
    for (const side of ["L", "R"] as const) {
      const thigh = rider.getObjectByName(`Thigh${side}`);
      const shin = rider.getObjectByName(`Shin${side}`);
      const foot = rider.getObjectByName(`Foot${side}`);
      if (thigh && shin && foot) this.legs.set(side, { thigh, shin, foot });
    }
    this.collectShoeVerts();
    this.plantOnDeck();
    this.play("Idle", 0);
    this.setFace("Determined");
  }

  update(dt: number, speed: number, contact?: GroundFoot, finish?: { place: number; elapsed: number }): void {
    const { contactLower, contactLean, celebrateLower, poseResponse } = RENDERING.rider;
    this.celebrationBlend = damp(this.celebrationBlend, this.currentName === "Celebrate" ? 1 : 0, poseResponse, dt);
    if (this.rider) {
      this.rider.position.copy(this.mountOffset);
      if (contact) {
        this.rider.position.y -= contactLower * contact.blend;
        this.rider.position.x -= contactLean * contact.blend;
      }
      this.rider.position.y -= celebrateLower * this.celebrationBlend;
    }
    if (!contact) this.brakeBlend = 0;
    this.clearGesture();
    this.mixer?.update(dt);
    if (finish) this.finishGesture(finish.place, finish.elapsed);
    this.keepFeetOnDeck(contact);
    const spin = (speed / 0.045) * dt;
    for (const wheel of this.wheels) wheel.rotation.x += spin;
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 2.2 + Math.random() * 2.4;
      this.blinkRemaining = 0.11;
    }
    this.blinkRemaining = Math.max(0, this.blinkRemaining - dt);
    this.applyFace();
    this.setBlink(this.blinkRemaining > 0 ? 1 : 0);
  }

  setSteerVisual(steer: number, slide: boolean, pitch: number, rampAir: boolean, dt: number, bank = 0): void {
    const { roll, slideYaw, aerialTweak, poseResponse } = RENDERING.rider;
    const rotation = this.boardRoot.rotation;
    rotation.z = damp(rotation.z, bank - steer * roll, poseResponse, dt);
    rotation.y = damp(rotation.y, steer * (slide ? slideYaw : rampAir ? aerialTweak : 0), poseResponse, dt);
    rotation.x = damp(rotation.x, pitch, poseResponse, dt);
    // Lift the downhill wheels back to the contact plane as the board rolls.
    this.boardRoot.position.y = Math.abs(Math.sin(rotation.z - bank)) * 0.12;
  }

  private finishGesture(place: number, elapsed: number): void {
    const { nodAngle, bowAngle, response } = RENDERING.finishPose;
    const bone = place === 3 ? this.neck : place === 4 ? this.chest : undefined;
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

  samplePush(phase: number): void {
    this.play("Push", 0.09);
    if (!this.current || this.currentName !== "Push") return;
    this.current.paused = true;
    this.current.time = phase * this.current.getClip().duration;
  }

  pushFoot(phase: number, heightAt: GroundFoot["heightAt"]): GroundFoot {
    const { contactStart, contactEnd } = PHYSICS.launch;
    const { pushStride, footLift } = RENDERING.rider;
    const blend = THREE.MathUtils.smoothstep(phase, 0, contactStart)
      * (1 - THREE.MathUtils.smoothstep(phase, contactEnd, 1));
    const stroke = THREE.MathUtils.clamp((phase - contactStart) / (contactEnd - contactStart), 0, 1);
    return { blend, stride: pushStride * (0.27 - stroke), lift: footLift * (1 - blend), heightAt };
  }

  brakeFoot(dt: number, heightAt: GroundFoot["heightAt"]): GroundFoot {
    this.brakeBlend = damp(this.brakeBlend, 1, RENDERING.rider.poseResponse, dt);
    return { blend: this.brakeBlend, stride: RENDERING.rider.brakeReach, lift: 0, heightAt };
  }

  resetPose(): void {
    this.boardRoot.rotation.set(0, 0, 0);
    this.boardRoot.position.y = 0;
    this.clearGesture();
    this.mixer?.stopAllAction();
    this.current = null;
    this.currentName = "";
    this.brakeBlend = this.celebrationBlend = 0;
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
    if (this.currentName === name) return;
    const next = this.actions.get(name);
    if (!next) return;
    next.reset();
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();
    if (name === "Jump" || name === "Land" || name === "Crash" || name === "Celebrate" || name === "Push") {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (this.current && fade > 0) this.current.crossFadeTo(next, fade, false);
    else if (this.current) this.current.stop();
    this.current = next;
    this.currentName = name;
  }

  setFace(face: FaceName): void {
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

  private keepFeetOnDeck(contact?: GroundFoot): void {
    const board = this.rider?.parent;
    if (!this.planted || !board || this.currentName === "Crash") return;
    this.root.updateMatrixWorld(true);
    for (const [side, leg] of this.legs) {
      const sole = this.soleHeight(side);
      if (sole === null) continue;
      const anchor = this.anchors[side];
      board.worldToLocal(leg.foot.getWorldPosition(this.ankle));
      this.footTarget.set(anchor.x, this.deckTopLocal + this.ankle.y - sole, anchor.z);
      board.localToWorld(this.footTarget);

      if (contact && side === "R") {
        const lateral = RENDERING.rider.footSide;
        const stride = contact.stride;
        this.contactVertex.set(lateral, 0, stride);
        this.root.localToWorld(this.contactVertex);
        this.contactVertex.y = contact.heightAt(stride, lateral) + this.ankle.y - sole + contact.lift;
        this.footTarget.lerp(this.contactVertex, contact.blend);
      }
      leg.foot.getWorldQuaternion(this.footRotation);
      this.solveLeg(leg.thigh, leg.shin, leg.foot, this.footTarget);
      if (leg.foot.parent) {
        leg.foot.parent.getWorldQuaternion(this.parentRotation);
        leg.foot.quaternion.copy(this.parentRotation.invert().multiply(this.footRotation));
      }
      leg.foot.updateMatrixWorld(true);
    }
  }

  private soleHeight(side: "L" | "R"): number | null {
    const board = this.rider?.parent ?? this.boardRoot;
    this.toBoard.copy(board.matrixWorld).invert();
    let lowest = Infinity;
    for (const item of this.shoeMeshes) {
      const indices = side === "L" ? item.left : item.right;
      item.mesh.skeleton.update();
      for (const index of indices) {
        item.mesh.getVertexPosition(index, this.contactVertex);
        this.contactVertex.applyMatrix4(item.mesh.matrixWorld).applyMatrix4(this.toBoard);
        lowest = Math.min(lowest, this.contactVertex.y);
      }
    }
    return Number.isFinite(lowest) ? lowest : null;
  }

  private solveLeg(thigh: THREE.Object3D, shin: THREE.Object3D, foot: THREE.Object3D, target: THREE.Vector3): void {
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

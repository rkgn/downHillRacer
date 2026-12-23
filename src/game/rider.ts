import * as THREE from "three";
import { loadGltf } from "./assets";
import { makeLongboard } from "./board";

type PoseName = "ride" | "tuck" | "air" | "crash" | "celebrate";

export class Rider {
  readonly root = new THREE.Group();
  board: THREE.Group;
  readonly model: THREE.Group;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private bones = new Map<string, THREE.Bone>();
  private rest = new Map<string, THREE.Quaternion>();
  private accessories = new THREE.Group();
  private pose: PoseName = "ride";
  ghost = false;

  constructor(model: THREE.Group, clips: THREE.AnimationClip[], boardId: string, ghost = false) {
    this.ghost = ghost;
    this.model = model;
    this.board = makeLongboard(boardId);
    this.root.add(this.board);
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip);
      this.actions.set(clip.name, action);
    }
    model.traverse((obj) => {
      const bone = obj as THREE.Bone;
      if (bone.isBone) {
        this.bones.set(bone.name, bone);
        this.bones.set(bone.name.replace(".", ""), bone);
        this.rest.set(bone.name, bone.quaternion.clone());
        this.rest.set(bone.name.replace(".", ""), bone.quaternion.clone());
      }
    });
    this.dress();
    this.fit();
    if (ghost) this.makeGhost();
    else this.enableShadow();
  }

  static async load(boardId: string, ghost = false): Promise<Rider> {
    const gltf = await loadGltf("./models/rider.glb");
    return new Rider(gltf.scene, gltf.animations, boardId, ghost);
  }

  setBoard(boardId: string): void {
    const next = makeLongboard(boardId);
    this.root.remove(this.board);
    this.board = next;
    this.root.add(next);
    if (this.ghost) this.makeGhost();
  }

  update(dt: number, steer: number, tuck: boolean, air: boolean, speed: number): void {
    const pose: PoseName = air ? "air" : tuck ? "tuck" : "ride";
    if (this.pose !== "crash" && this.pose !== "celebrate") this.pose = pose;
    this.mixer.update(dt);
    if (this.pose === "ride" || this.pose === "tuck" || this.pose === "air") this.applyRidePose(steer, tuck, air, dt);
    this.board.rotation.z = THREE.MathUtils.lerp(this.board.rotation.z, -steer * 0.28, 1 - Math.exp(-10 * dt));
    const wheels = this.board.userData.wheels as THREE.Object3D[] | undefined;
    if (wheels) for (const wheel of wheels) wheel.rotation.x += speed * dt * 3.2;
    this.syncAccessories();
  }

  playCrash(): void {
    this.pose = "crash";
    this.stopAll();
    const death = this.actions.get("Man_Death") ?? this.actions.get("Man_Roll");
    death?.reset().setLoop(THREE.LoopOnce, 1).play();
  }

  playCelebrate(): void {
    this.pose = "celebrate";
    this.stopAll();
    this.actions.get("Man_Clapping")?.reset().play();
  }

  resetPose(): void {
    this.pose = "ride";
    this.stopAll();
    this.model.rotation.set(0, Math.PI, 0);
    this.board.rotation.set(0, 0, 0);
  }

  private stopAll(): void {
    for (const action of this.actions.values()) action.stop();
  }

  private applyRidePose(steer: number, tuck: boolean, air: boolean, dt: number): void {
    void dt;
    // Rest pose faces correctly; lean the whole rider while carving.
    this.model.position.set(0, tuck ? -0.02 : 0.02, 0.04);
    this.model.rotation.set(tuck ? 0.48 : air ? 0.06 : 0.28, Math.PI, -steer * 0.22);
    const fit = (this.model.userData.fit as number) || 1;
    this.model.scale.setScalar(fit);
    this.model.scale.y = fit * (tuck ? 0.9 : 1);
    const armDrop = air ? 0.4 : 1.25;
    this.setBone("UpperArm.L", -armDrop, 0.1, 0.35);
    this.setBone("UpperArm.R", -armDrop, -0.1, -0.35);
    this.setBone("LowerArm.L", -0.35, 0, 0);
    this.setBone("LowerArm.R", -0.35, 0, 0);
    const knee = tuck ? 1.15 : 0.82;
    this.setBone("UpperLeg.L", -knee, 0, 0.05);
    this.setBone("UpperLeg.R", -knee, 0, -0.05);
    this.setBone("LowerLeg.L", knee * 1.25, 0, 0);
    this.setBone("LowerLeg.R", knee * 1.25, 0, 0);
    this.setBone("Abdomen", tuck ? 0.35 : 0.18, 0, steer * 0.08);
  }

  private setBone(name: string, x: number, y: number, z: number): void {
    const key = this.bones.has(name) ? name : name.replace(".", "");
    const bone = this.bones.get(key);
    const rest = this.rest.get(key);
    if (!bone || !rest) return;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "XYZ"));
    bone.quaternion.copy(rest).multiply(q);
  }

  private fit(): void {
    const box = new THREE.Box3().setFromObject(this.model);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = 1.62 / Math.max(0.001, size.y);
    this.model.scale.setScalar(scale);
    this.model.userData.fit = scale;
    this.model.position.set(0, 0.08, 0);
    this.model.rotation.y = Math.PI;
  }

  private dress(): void {
    this.model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = mats.map((mat) => {
        const std = (mat as THREE.MeshStandardMaterial).clone();
        if (std.name === "Shirt") {
          std.color.set("#2f9e6a");
          std.roughness = 0.62;
        } else if (std.name === "Pants") {
          std.color.set("#1d2a4a");
          std.roughness = 0.7;
        } else if (std.name === "Socks") {
          std.color.set("#f4f1ea");
        } else if (std.name === "Hair") {
          std.color.set("#3a2418");
        }
        std.metalness = 0.02;
        return std;
      });
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
    });

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
      new THREE.MeshStandardMaterial({ color: 0x2f6fe0, roughness: 0.32, metalness: 0.12 }),
    );
    helmet.scale.set(1.05, 0.92, 1.12);
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.18, 0.025, 18),
      new THREE.MeshStandardMaterial({ color: 0x2458b8, roughness: 0.4 }),
    );
    brim.position.y = -0.02;
    const cupMat = new THREE.MeshStandardMaterial({ color: 0xff8a3d, roughness: 0.4 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 8, 18, Math.PI), cupMat);
    band.rotation.z = Math.PI;
    band.position.y = 0.02;
    const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12), cupMat);
    const cupR = cupL.clone();
    cupL.rotation.z = Math.PI / 2;
    cupR.rotation.z = Math.PI / 2;
    cupL.position.set(0.15, -0.02, 0);
    cupR.position.set(-0.15, -0.02, 0);
    this.accessories.add(helmet, brim, band, cupL, cupR);
    this.root.add(this.accessories);
  }

  private syncAccessories(): void {
    const head = this.bones.get("Head");
    if (!head) return;
    head.updateWorldMatrix(true, false);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    head.getWorldPosition(pos);
    head.getWorldQuaternion(quat);
    this.root.worldToLocal(pos);
    this.accessories.position.copy(pos);
    const parentQ = new THREE.Quaternion();
    this.root.getWorldQuaternion(parentQ);
    this.accessories.quaternion.copy(parentQ.invert().multiply(quat));
    this.accessories.position.y += 0.04;
  }

  private makeGhost(): void {
    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0x7af0ff,
      emissive: 0x39d0ff,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.42,
      roughness: 0.25,
      metalness: 0.05,
      depthWrite: false,
    });
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = ghostMat;
        mesh.castShadow = false;
      }
    });
  }

  private enableShadow(): void {
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  }
}

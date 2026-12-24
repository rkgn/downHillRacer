import * as THREE from "three";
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
const DECK_TOP = 0.1225;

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
  private blinkTimer = 1.4;
  private face: FaceName = "Determined";
  private oneShotUntil = 0;

  constructor(
    readonly id: string,
    private readonly tint: number | null,
  ) {}

  async load(modelUrl: string, boardUrl: string): Promise<void> {
    const [riderGltf, boardGltf] = await Promise.all([loadGltf(modelUrl), loadGltf(boardUrl)]);
    const rider = cloneScene(riderGltf.scene);
    enableShadows(rider, true, false);
    rider.rotation.y = Math.PI * 0.5;
    rider.position.y = DECK_TOP;

    const board = this.buildBoard(boardGltf.scene);
    this.boardRoot.add(board.root);
    this.boardRoot.add(rider);
    this.root.add(this.boardRoot);

    this.mixer = new THREE.AnimationMixer(rider);
    for (const clip of riderGltf.animations) {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.actions.set(clip.name, action);
    }
    this.head = findHead(rider);
    this.play("Idle", 0);
    this.setFace("Determined");
  }

  update(dt: number, speed: number): void {
    this.mixer?.update(dt);
    const spin = (speed / 0.045) * dt;
    for (const wheel of this.wheels) wheel.rotation.x += spin;
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 2.2 + Math.random() * 2.4;
      this.setBlink(1);
      window.setTimeout(() => this.setBlink(0), 110);
    }
    if (this.oneShotUntil > 0) this.oneShotUntil -= dt;
  }

  setSteerVisual(steer: number, tuck: number): void {
    this.boardRoot.rotation.z = THREE.MathUtils.lerp(this.boardRoot.rotation.z, -steer * 0.22, 0.18);
    this.boardRoot.rotation.x = THREE.MathUtils.lerp(this.boardRoot.rotation.x, tuck * 0.08, 0.16);
  }

  play(name: RiderClip, fade = 0.18): void {
    if (!this.mixer) return;
    if (this.currentName === name) return;
    const next = this.actions.get(name);
    if (!next) return;
    next.reset();
    next.setEffectiveWeight(1);
    next.play();
    if (name === "Jump" || name === "Land" || name === "Crash" || name === "Celebrate" || name === "Push") {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      this.oneShotUntil = next.getClip().duration;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
      this.oneShotUntil = 0;
    }
    if (this.current && fade > 0) this.current.crossFadeTo(next, fade, false);
    else if (this.current) this.current.stop();
    this.current = next;
    this.currentName = name;
  }

  get clip(): string {
    return this.currentName;
  }

  get busy(): boolean {
    return this.oneShotUntil > 0.02;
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
    return { root, deck: deckMesh, wheels };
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

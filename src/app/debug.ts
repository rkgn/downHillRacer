import * as THREE from "three";
import { PHYSICS } from "../config/gameplay";
import { ALPINE_ART } from "../config/rendering";
import { BOARD_ATTRIBUTE_KEYS, SKATEBOARDS, STARTER_BOARD, isBoardAttribute, isSkateboardId, upgradedBoard, type BoardSetup, type SkateboardId } from "../content/equipment";
import type { RaceCourse } from "../race/course";
import type { RaceHud } from "../race/hud";
import type { RaceSim } from "../race/race";
import type { RaceCamera } from "../rendering/camera";
import type { RiderClip, RiderView } from "../rendering/rider";

export type DebugShot = {
  locked: boolean;
  clip: string | null;
};

type DebugContext = {
  readonly sim: RaceSim;
  readonly course: RaceCourse;
  readonly scene: THREE.Scene;
  readonly camera: RaceCamera;
  readonly riders: ReadonlyMap<string, RiderView>;
  readonly hud: RaceHud | null;
  readonly shot: DebugShot;
  readonly campaignFixture: boolean;
  fps: () => number;
  mode: () => string;
  beginRace: () => Promise<void>;
  setAutopilot: (on: boolean) => void;
  clearEnded: () => void;
  enterRace: () => void;
  checkEnd: () => void;
  syncViews: (dt: number) => void;
  snapCamera: () => void;
  renderShot: () => void;
};

declare global {
  interface Window {
    __DL?: ReturnType<typeof createDebugApi>;
  }
}

export class FrameDiagnostics {
  fps = 60;
  private frames = 0;
  private elapsed = 0;

  update(rawDt: number): void {
    this.frames += 1;
    this.elapsed += rawDt;
    if (this.elapsed >= 0.5) {
      this.fps = this.frames / this.elapsed;
      this.frames = 0;
      this.elapsed = 0;
      document.body.dataset.fps = this.fps.toFixed(1);
    }
  }
}

export function installDebug(context: DebugContext): ReturnType<typeof createDebugApi> {
  return window.__DL = createDebugApi(context);
}

export function debugResultsPlace(params: URLSearchParams): number | undefined {
  const place = params.get("result");
  if (params.has("debug") && params.get("campaign") === "1" && place && /^[1-4]$/.test(place)) return Number(place);
}

export function debugPlayerBoard(params: URLSearchParams): SkateboardId | undefined {
  if (!params.has("debug")) return;
  const requested = params.get("board");
  const board = requested === "starter" ? STARTER_BOARD : requested;
  if (isSkateboardId(board)) return board;
}

export function debugPlayerSetup(params: URLSearchParams): BoardSetup | undefined {
  if (!params.has("debug")) return;
  const board = debugPlayerBoard(params);
  if (params.get("course") === "zones") {
    const preset = params.get("equipment");
    if (preset === "stock") return upgradedBoard(STARTER_BOARD);
    if (preset === "max") {
      const tracks = SKATEBOARDS[STARTER_BOARD].upgrades;
      return upgradedBoard(STARTER_BOARD, Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(attribute => [attribute, tracks[attribute].maxTier])));
    }
    const attribute = params.get("maxAttribute");
    if (isBoardAttribute(attribute)) {
      const id = board ?? STARTER_BOARD;
      return upgradedBoard(id, { [attribute]: SKATEBOARDS[id].upgrades[attribute].maxTier });
    }
  }
  return board && { board };
}

export function debugRaceSpeedLimit(params: URLSearchParams): number | undefined {
  if (!params.has("debug")) return;
  const speed = Number(params.get("maxSpeed")) / 3.6;
  if (speed > 0 && speed <= PHYSICS.speed.maximumBoardSpeed) return speed;
}

export function debugRivalCount(params: URLSearchParams): number | undefined {
  const value = params.get("rivals");
  if (!params.has("debug") || params.get("course") !== "zones" || value === null || !/^\d+$/.test(value)) return;
  const count = Number(value);
  if (Number.isSafeInteger(count)) return count;
}

function createDebugApi(context: DebugContext) {
  return {
    fps: () => context.fps(),
    mode: () => context.mode(),
    start: () => void context.beginRace(),
    autopilot: (on: boolean) => {
      context.setAutopilot(on);
    },
    state: () => ({
      mode: context.mode(),
      time: context.sim.time,
      place: context.sim.placeOf("hero"),
      player: { ...context.sim.player },
      racers: context.sim.racers.map((racer) => {
        const pose = context.sim.worldOf(racer);
        const road = context.course.sample(racer.s).position;
        return { id: racer.id, board: racer.board, speed: racer.speed, s: racer.s, lat: racer.lat,
          crashed: racer.crashed, finished: racer.finished, place: racer.place, finishTime: racer.finished ? racer.finishTime : null,
          x: +pose.position.x.toFixed(2), z: +pose.position.z.toFixed(2), roadX: +road.x.toFixed(2), roadZ: +road.z.toFixed(2) };
      }),
      length: context.course.length,
      sections: context.course.sections.map(({ id, start, end, surface, boundary }) => ({ id, start, end, surface, boundary })),
      environments: context.course.environments?.zones.map(({ environment, start, end }) => ({ environment, start, end })),
      environmentTransitions: context.course.environments?.transitions.map(({ start, end }) => ({ start, end })),
      rampStart: context.course.rampStart,
      rampEnd: context.course.rampEnd,
      ramps: context.course.ramps.map(({ start, end, advanced }) => ({ id: advanced?.id ?? "straight-ramp", start, end, advanced })),
      gaps: context.course.gaps.map(({ start, end, rampStart, checkpoint, definition }) => ({
        from: definition.from, to: definition.to, start, end, rampStart, checkpoint, speed: definition.speed,
      })),
      pickups: {
        coins: context.course.coins.length, collected: context.sim.coins,
        airborneCoins: context.course.coins.filter(coin => coin.airborne).length,
        airborneCollected: context.course.coins.filter(coin => coin.airborne && coin.taken).length,
        airborneMagnet: context.course.magnets.find(magnet => magnet.airborne)?.taken ?? null,
      },
    }),
    wipeout: () => {
      context.sim.recover(context.sim.player);
    },
    finish: (place: number, pickups?: number) => {
      if (!Number.isInteger(place) || place < 1 || place > context.sim.racers.length) {
        throw new RangeError(`Finish place must be between 1 and ${context.sim.racers.length}`);
      }
      if (context.mode() === "win" || context.mode() === "lost") return;
      if (context.campaignFixture) {
        if (context.mode() !== "race" && context.mode() !== "countdown") throw new Error("Start a campaign race first.");
        if (pickups !== undefined) {
          if (!Number.isSafeInteger(pickups) || pickups < 0 || pickups > context.course.coins.length) {
            throw new RangeError("Use a pickup count within this course's coin supply.");
          }
          context.sim.coins = pickups;
        }
      }
      const player = context.sim.player;
      player.crashed = false;
      player.finished = true;
      player.gapFlight = undefined;
      player.air = player.rampAir = false;
      player.place = place;
      player.finishLocked = true;
      player.finishElapsed = PHYSICS.finish.sequenceSeconds;
      player.finishTime = context.sim.time > 20 ? context.sim.time : 51.36;
      context.sim.time = player.finishTime;
      player.s = context.course.finishS + 1;
      player.y = context.course.groundHeight(player.s, player.lat);
      context.sim.alignForStart(player);
      context.sim.racers.forEach((racer, index) => {
        if (racer.isPlayer) return;
        if (index < place) {
          racer.finished = true;
          racer.finishLocked = true;
          racer.place = index;
          racer.finishTime = player.finishTime - 1;
          racer.s = context.course.finishS + 2;
        } else {
          racer.finished = false;
          racer.finishLocked = false;
          racer.place = index + 1;
          racer.finishTime = 0;
          racer.s = player.s - 12;
        }
      });
      context.clearEnded();
      context.enterRace();
      context.checkEnd();
    },
    riderYaw: () => {
      const view = context.riders.get("hero");
      const rider = view?.boardRoot.children.find((child) => child !== view.boardRoot.children[0]);
      return { board: view?.boardRoot.rotation.y, rider: rider?.rotation.y, kids: view?.boardRoot.children.map((c) => c.type + ":" + c.name) };
    },
    skipTo: (s: number, speed?: number, lat = 0) => {
      if (context.course.gapAt(s)) throw new RangeError("Select a station on a road stage");
      context.clearEnded();
      context.sim.player.crashed = false;
      context.sim.player.finished = false;
      context.sim.player.finishLocked = false;
      context.sim.player.remounting = false;
      context.sim.player.lat = lat;
      context.sim.player.s = s;
      context.sim.player.nextGap = context.course.gaps.filter(gap => gap.end <= s).length;
      context.sim.player.gapFlight = undefined;
      context.sim.player.air = context.sim.player.rampAir = false;
      context.sim.player.y = context.course.groundHeight(s, lat);
      if (speed !== undefined) {
        context.sim.player.speed = Math.min(speed, context.sim.maxRaceSpeed ?? Infinity);
        context.sim.player.push = context.sim.player.landTimer = 0;
        context.sim.player.air = context.sim.player.rampAir = false;
        context.sim.player.deflection = undefined;
        context.sim.player.contactCooldown = 0;
        context.sim.player.obstacleDriveTime = 0;
        context.sim.player.fenceContact = false;
        context.sim.player.obstacleContacts.clear();
      }
      context.sim.alignForStart(context.sim.player);
      context.sim.running = true;
      context.enterRace();
      context.hud?.hideOverlay();
      context.hud?.setHudVisible(true);
      context.hud?.showCountdown(null);
      context.syncViews(0);
      context.snapCamera();
    },
    screenX: () => {
      const pose = context.sim.worldOf(context.sim.player);
      const projected = pose.position.clone().project(context.camera.camera);
      const stage = document.getElementById("race-stage");
      const width = stage?.clientWidth || window.innerWidth;
      return ((projected.x + 1) / 2) * width;
    },
    stance: () => {
      const out: Record<string, unknown> = {};
      for (const [id, rider] of context.riders) out[id] = rider.stance();
      return out;
    },
    contact: (id: string) => context.riders.get(id)?.contactWorld() ?? null,
    contactDebug: (id: string) => context.riders.get(id)?.contactDebug() ?? null,
    projectContact: (id: string) => {
      const rider = context.riders.get(id);
      const debug = rider?.contactDebug();
      if (!rider || !debug) return null;
      const stage = document.getElementById("race-stage");
      const width = stage?.clientWidth || window.innerWidth;
      const height = stage?.clientHeight || window.innerHeight;
      const project = (x: number, y: number, z: number) => {
        const p = new THREE.Vector3(x, y, z).project(context.camera.camera);
        return { x: ((p.x + 1) / 2) * width, y: ((-p.y + 1) / 2) * height };
      };
      const meshes: Array<{ name: string; minY: number; maxY: number }> = [];
      rider.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const box = new THREE.Box3().setFromObject(mesh);
        meshes.push({ name: mesh.name || mesh.type, minY: +box.min.y.toFixed(3), maxY: +box.max.y.toFixed(3) });
      });
      const sole = debug.lowest as { worldY: number };
      const shoeWorld = rider.lowestShoeWorld();
      return {
        lowest: sole,
        deckMaxY: debug.deckMaxY,
        meshes,
        screen: { width, height },
        shoeScreen: shoeWorld ? project(shoeWorld.x, shoeWorld.y, shoeWorld.z) : null,
        deckScreen: project(shoeWorld?.x ?? 0, debug.deckMaxY as number, shoeWorld?.z ?? 0),
      };
    },
    meshCount: () => {
      let count = 0;
      context.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) count += 1;
      });
      return count;
    },
    roadProbe: () => {
      const road = context.scene.getObjectByName("road");
      const terrain = context.scene.getObjectByName("terrain");
      if (!road || !terrain) return { ok: false, reason: "missing mesh" };
      context.scene.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      ray.far = 40;
      const down = new THREE.Vector3(0, -1, 0);
      const samples: Array<{ s: number; roadY: number; terrainY: number; gap: number }> = [];
      let worst = Infinity;
      let deckError = 0;
      let misses = 0;
      const sectioned = context.course.sections.length > 0;
      // Probe inside the terminal edges and on both sides of every section seam.
      const stations = Array.from({ length: 41 }, (_, i) => THREE.MathUtils.lerp(0.01, context.course.length - 0.01, i / 40));
      for (const section of context.course.sections.slice(1)) stations.push(section.start - 0.01, section.start + 0.01);
      for (const { start, to, end } of context.course.environments?.transitions ?? []) {
        for (const s of [start, to.start, end]) {
          stations.push(Math.max(0.01, s - 0.01), Math.min(context.course.length - 0.01, s + 0.01));
        }
      }
      for (const s of stations) {
        const edge = sectioned ? context.course.halfWidth(s) * 0.94 : 2.4;
        for (const lat of [-edge, 0, edge]) {
          const origin = context.course.worldPosition(s, lat);
          origin.y += 12;
          ray.set(origin, down);
          const roadHit = ray.intersectObject(road, true)[0];
          const terrainHit = ray.intersectObject(terrain, true)[0];
          if (!roadHit || !terrainHit) {
            misses += 1;
            samples.push({ s, roadY: roadHit?.point.y ?? NaN, terrainY: terrainHit?.point.y ?? NaN, gap: -999 });
            worst = -999;
            continue;
          }
          const gap = roadHit.point.y - terrainHit.point.y;
          deckError = Math.max(deckError, Math.abs(roadHit.point.y - (context.course.roadHeight(s, lat) + ALPINE_ART.road.height)));
          worst = Math.min(worst, gap);
          if (gap < 0.08) samples.push({ s: +s.toFixed(1), roadY: +roadHit.point.y.toFixed(3), terrainY: +terrainHit.point.y.toFixed(3), gap: +gap.toFixed(3) });
        }
      }
      let roads = 0;
      let terrains = 0;
      context.scene.traverse((obj) => {
        if (obj.name === "road") roads += 1;
        if (obj.name === "terrain") terrains += 1;
      });
      const box = new THREE.Box3().setFromObject(road);
      const start = context.course.sample(0).position;
      return {
        ok: worst >= 0.08 && deckError < 0.025 && roads === 1 && terrains === 1 && misses === 0,
        worstGap: worst,
        deckError,
        points: stations.length * 3,
        misses,
        roads,
        terrains,
        roadBox: { min: box.min.toArray(), max: box.max.toArray() },
        start: start.toArray(),
        close: samples.slice(0, 12),
      };
    },
    focus: (id: string, view: "side" | "rear") => {
      const rider = context.riders.get(id);
      if (!rider) return;
      context.camera.focus(rider.root, view);
      if (context.shot.clip) {
        for (const rider of context.riders.values()) {
          rider.play(context.shot.clip as RiderClip, 0);
          rider.update(0.35, 0);
        }
      }
      context.hud?.setHudVisible(false);
      context.hud?.showCountdown(null);
      context.hud?.hideOverlay();
      context.shot.locked = true;
      context.renderShot();
    },
    holdClip: (clip: string | null) => {
      context.shot.clip = clip;
      context.shot.locked = false;
      if (clip) {
        for (const rider of context.riders.values()) {
          rider.play(clip as RiderClip, 0);
          rider.update(0.4, 0);
        }
      }
    },
    freeze: (on: boolean) => {
      context.shot.locked = on;
    },
    unlockShot: () => {
      context.shot.locked = false;
      context.shot.clip = null;
      for (const rider of context.riders.values()) rider.root.visible = true;
      if (context.mode() === "race" || context.mode() === "countdown") context.hud?.setHudVisible(true);
    },
    isolate: (id: string | null) => {
      for (const [riderId, rider] of context.riders) rider.root.visible = !id || riderId === id;
    },
    footGaps: (id: string) => {
      const rider = context.riders.get(id);
      return rider?.footGaps() ?? null;
    },
    deckProfile: (id: string) => {
      const rider = context.riders.get(id);
      return rider?.deckProfile() ?? null;
    },
    soleCloud: (id: string) => {
      const rider = context.riders.get(id);
      const mesh = rider?.root.getObjectByName("Trainers") as THREE.SkinnedMesh | undefined;
      if (!mesh) return null;
      mesh.skeleton.update();
      mesh.updateMatrixWorld(true);
      const vertex = new THREE.Vector3();
      const rows: Array<{ i: number; x: number; y: number; z: number; sx: number; sy: number }> = [];
      const stage = document.getElementById("race-stage");
      const width = stage?.clientWidth || window.innerWidth;
      const height = stage?.clientHeight || window.innerHeight;
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, vertex);
        vertex.applyMatrix4(mesh.matrixWorld);
        const p = vertex.clone().project(context.camera.camera);
        rows.push({
          i,
          x: vertex.x,
          y: vertex.y,
          z: vertex.z,
          sx: ((p.x + 1) / 2) * width,
          sy: ((-p.y + 1) / 2) * height,
        });
      }
      rows.sort((a, b) => a.y - b.y);
      return rows.slice(0, 12).map((row) => ({
        i: row.i,
        y: +row.y.toFixed(4),
        sx: +row.sx.toFixed(1),
        sy: +row.sy.toFixed(1),
      }));
    },
    shoeHistogram: (id: string) => {
      const rider = context.riders.get(id);
      const mesh = rider?.root.getObjectByName("Trainers") as THREE.SkinnedMesh | undefined;
      if (!mesh) return null;
      mesh.skeleton.update();
      mesh.updateMatrixWorld(true);
      const vertex = new THREE.Vector3();
      const ys: number[] = [];
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, vertex);
        vertex.applyMatrix4(mesh.matrixWorld);
        ys.push(vertex.y);
      }
      ys.sort((a, b) => a - b);
      const pick = (t: number) => ys[Math.min(ys.length - 1, Math.floor(t * (ys.length - 1)))];
      return {
        count: ys.length,
        min: ys[0],
        p01: pick(0.01),
        p05: pick(0.05),
        p10: pick(0.1),
        median: pick(0.5),
        max: ys[ys.length - 1],
        lowest10: ys.slice(0, 10),
      };
    },
    hideMesh: (id: string, name: string, hidden: boolean) => {
      const rider = context.riders.get(id);
      const mesh = rider?.root.getObjectByName(name);
      if (mesh) mesh.visible = !hidden;
      context.renderShot();
      return !!mesh;
    },
    nudgeRider: (id: string, dy: number) => {
      const rider = context.riders.get(id);
      const node = rider?.root.getObjectByName("Trainers")?.parent;
      if (!node) return null;
      node.position.y += dy;
      context.scene.updateMatrixWorld(true);
      context.renderShot();
      return node.position.y;
    },
    markSole: (id: string) => {
      const rider = context.riders.get(id);
      const point = rider?.lowestShoeWorld();
      if (!point) return null;
      let marker = context.scene.getObjectByName("sole-marker") as THREE.Mesh | undefined;
      if (!marker) {
        marker = new THREE.Mesh(
          new THREE.SphereGeometry(0.035, 12, 8),
          new THREE.MeshBasicMaterial({ color: 0xff2040, depthTest: false }),
        );
        marker.name = "sole-marker";
        marker.renderOrder = 10;
        context.scene.add(marker);
      }
      marker.position.copy(point);
      context.scene.updateMatrixWorld(true);
      context.renderShot();
      const mesh = rider?.root.getObjectByName("Trainers") as THREE.SkinnedMesh | undefined;
      const foot = rider?.root.getObjectByName("FootL");
      const footPos = new THREE.Vector3();
      foot?.getWorldPosition(footPos);
      const boneIndex = mesh?.skeleton.bones.findIndex((bone) => bone.name === "FootL") ?? -1;
      const boneMat = boneIndex >= 0 ? mesh!.skeleton.bones[boneIndex].matrixWorld.elements.slice(12, 15) : null;
      const gpu = boneIndex >= 0 && mesh?.skeleton.boneMatrices
        ? Array.from(mesh.skeleton.boneMatrices.slice(boneIndex * 16, boneIndex * 16 + 16))
        : null;
      const boneWorld = boneIndex >= 0 ? Array.from(mesh!.skeleton.bones[boneIndex].matrixWorld.elements) : null;
      const boneInverse = boneIndex >= 0 ? Array.from(mesh!.skeleton.boneInverses[boneIndex].elements) : null;
      const inverse = boneIndex >= 0 ? mesh!.skeleton.boneInverses[boneIndex].elements.slice(12, 15) : null;
      const debug = rider?.contactDebug();
      const lowest = debug?.lowest as { index: number; mesh: string } | undefined;
      let shaderWorld: number[] | null = null;
      let cpuWorld: number[] | null = null;
      if (mesh && lowest) {
        mesh.skeleton.update();
        mesh.updateMatrixWorld(true);
        const cpu = new THREE.Vector3();
        mesh.getVertexPosition(lowest.index, cpu);
        cpu.applyMatrix4(mesh.matrixWorld);
        cpuWorld = cpu.toArray();
        const geom = mesh.geometry;
        const pos = new THREE.Vector3().fromBufferAttribute(geom.attributes.position, lowest.index);
        const skinIndex = geom.attributes.skinIndex;
        const skinWeight = geom.attributes.skinWeight;
        const bindPos = pos.clone().applyMatrix4(mesh.bindMatrix);
        const skinned = new THREE.Vector3();
        const tmp = new THREE.Vector3();
        for (let k = 0; k < 4; k++) {
          const w = skinWeight.getComponent(lowest.index, k);
          if (!w) continue;
          const bi = skinIndex.getComponent(lowest.index, k);
          tmp.copy(bindPos).applyMatrix4(mesh.skeleton.boneInverses[bi]).applyMatrix4(mesh.skeleton.bones[bi].matrixWorld);
          skinned.addScaledVector(tmp, w);
        }
        skinned.applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrixWorld);
        shaderWorld = skinned.toArray();
      }
      const project = (p: number[] | null) => {
        if (!p) return null;
        const v = new THREE.Vector3(p[0], p[1], p[2]).project(context.camera.camera);
        const stage = document.getElementById("race-stage");
        const width = stage?.clientWidth || window.innerWidth;
        const height = stage?.clientHeight || window.innerHeight;
        return { x: ((v.x + 1) / 2) * width, y: ((-v.y + 1) / 2) * height };
      };
      return {
        cpuWorld,
        shaderWorld,
        cpuScreen: project(cpuWorld),
        shaderScreen: project(shaderWorld),
        footScreen: project(footPos.toArray()),
        lowestIndex: lowest?.index,
        point: point.toArray(),
        bind: mesh?.bindMatrix.elements.slice(12, 15),
        bindInv: mesh?.bindMatrixInverse.elements.slice(12, 15),
        world: mesh?.matrixWorld.elements.slice(12, 15),
        bindMode: mesh?.bindMode,
        foot: footPos.toArray(),
        boneInScene: !!foot && foot.parent !== null,
        boneMat,
        textureDiff: (() => {
          const tex = mesh?.skeleton.boneTexture;
          const data = tex?.image?.data as Float32Array | undefined;
          const mats = mesh?.skeleton.boneMatrices;
          if (!data || !mats) return null;
          let diff = 0;
          const n = Math.min(data.length, mats.length);
          for (let i = 0; i < n; i++) diff = Math.max(diff, Math.abs(data[i] - mats[i]));
          return { diff, texLen: data.length, matLen: mats.length, version: tex?.version, needsUpdate: tex?.needsUpdate };
        })(),
        gpuOffset: gpu,
        boneWorld,
        boneInverse,
        inverse,
        riderY: rider?.root.getObjectByName("FootL") ? undefined : null,
      };
    },
  };
}

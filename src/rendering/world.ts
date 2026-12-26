import type { EnvironmentSettings } from "../config/rendering";
import { ALPINE_ART, COIN_EFFECTS, OBSTACLE_GEOMETRY } from "../config/rendering";
import { COLLECTIBLES, PHYSICS, POWER_UPS } from "../config/gameplay";
import * as THREE from "three";
import { lerp, mulberry32 } from "../shared/math";
import type { CoinPickup, RaceCourse } from "../race/course";
import type { ObstacleKind } from "../content/levels";
import type { AlpineAssets } from "./alpineAssets";
import { makeAlpineFences, makeAlpineRoad } from "./alpineRoad";
import { makeAlpineMountains, makeAlpineScenery, makeAlpineTerrain } from "./alpineScenery";
import { poseAttractedCoin, type Effects } from "./effects";

export type Quality = { low: boolean };
type CoinView = { coin: CoinPickup; yaw: number; previous: THREE.Vector3; taken: boolean; flying: boolean };

export class RaceWorld {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly terrainHeight: (x: number, z: number) => number;
  private readonly hemi: THREE.HemisphereLight;
  private readonly ambient: THREE.AmbientLight;
  private readonly sky: THREE.Mesh;
  private readonly scenery: THREE.Group;
  private readonly boostMeshes: THREE.Mesh[] = [];
  private readonly magnetViews: THREE.Group[] = [];
  private readonly coinBatches: { mesh: THREE.InstancedMesh; views: CoinView[] }[] = [];
  private readonly coinPose = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly skyColors = {
    top: { value: new THREE.Color(0.12, 0.39, 0.71) },
    mid: { value: new THREE.Color(0.34, 0.62, 0.82) },
    horizon: { value: new THREE.Color(0.71, 0.84, 0.90) },
  };

  constructor(
    private readonly course: RaceCourse,
    private readonly quality: Quality,
    private readonly environment: EnvironmentSettings,
    private readonly assets: AlpineAssets,
    private readonly fog?: THREE.Fog,
  ) {
    const lighting = environment;
    this.sun = new THREE.DirectionalLight(lighting.sun.color, lighting.sun.intensity);
    this.sun.position.set(...lighting.sun.initialPosition);
    this.sun.castShadow = !quality.low;
    const shadow = quality.low ? lighting.shadow.lowSize : lighting.shadow.highSize;
    this.sun.shadow.mapSize.set(shadow, shadow);
    this.sun.shadow.camera.near = lighting.shadow.near;
    this.sun.shadow.camera.far = lighting.shadow.far;
    this.sun.shadow.camera.left = -lighting.shadow.extent;
    this.sun.shadow.camera.right = lighting.shadow.extent;
    this.sun.shadow.camera.top = lighting.shadow.extent;
    this.sun.shadow.camera.bottom = -lighting.shadow.extent;
    this.sun.shadow.bias = lighting.shadow.bias;
    this.sun.shadow.normalBias = lighting.shadow.normalBias;
    this.group.add(this.sun);
    this.group.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(lighting.hemisphere.sky, lighting.hemisphere.ground, lighting.hemisphere.intensity);
    this.ambient = new THREE.AmbientLight(lighting.ambient.color, lighting.ambient.intensity);
    this.group.add(this.hemi, this.ambient);

    this.sky = this.makeSky();
    const shadows = !quality.low;
    const terrain = makeAlpineTerrain(course, this.detail.terrainSegments, shadows);
    this.terrainHeight = terrain.height;
    this.scenery = makeAlpineScenery(course, assets, this.detail, shadows, terrain.height);
    this.group.add(this.sky, this.makeClouds());
    if (!course.environments) this.group.add(makeAlpineMountains(course, assets.peak));
    this.group.add(terrain.group, makeAlpineRoad(course, assets, shadows, terrain.height));
    this.group.add(makeAlpineFences(course, assets, shadows), this.scenery);
    if (course.ramps.length) this.group.add(this.makeRamp());
    this.group.add(this.makeStartFinish());
    this.group.add(this.makeObstacles());
    this.group.add(this.makeBoosts());
    this.makeCoins();
    this.makeMagnets();
  }

  private get detail() {
    return this.quality.low ? this.environment.detail.low : this.environment.detail.high;
  }

  dispose(): void {
    this.group.removeFromParent();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse(object => {
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (object instanceof THREE.Mesh) {
        geometries.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.assets.colorMap.dispose();
    this.assets.roughnessMap?.dispose();
    this.sun.shadow.dispose();
  }

  follow(camera: THREE.Camera, focus: THREE.Vector3, s: number): void {
    this.sky.position.copy(camera.position);
    const zone = this.course.environmentAt(s);
    const farKey = this.quality.low ? "lowFar" : "highFar";
    let fogFar = this.environment.fog[farKey];
    const offset = this.environment.sun.followOffset;
    if (zone) {
      const { from, to, mix } = zone;
      const a = from.lighting, b = to.lighting;
      const color = (target: THREE.Color, first: number, second: number) => {
        target.setHex(first).lerp(this.color.setHex(second), mix);
      };
      fogFar = lerp(a.fog[farKey], b.fog[farKey], mix);
      if (this.fog) {
        color(this.fog.color, a.fog.color, b.fog.color);
        this.fog.near = lerp(a.fog.near, b.fog.near, mix);
        this.fog.far = fogFar;
      }
      color(this.sun.color, a.sun.color, b.sun.color);
      this.sun.intensity = lerp(a.sun.intensity, b.sun.intensity, mix);
      color(this.hemi.color, a.hemisphere.sky, b.hemisphere.sky);
      color(this.hemi.groundColor, a.hemisphere.ground, b.hemisphere.ground);
      this.hemi.intensity = lerp(a.hemisphere.intensity, b.hemisphere.intensity, mix);
      color(this.ambient.color, a.ambient.color, b.ambient.color);
      this.ambient.intensity = lerp(a.ambient.intensity, b.ambient.intensity, mix);
      for (const key of ["top", "mid", "horizon"] as const) {
        this.skyColors[key].value.setHex(from.sky[key], THREE.LinearSRGBColorSpace)
          .lerp(this.color.setHex(to.sky[key], THREE.LinearSRGBColorSpace), mix);
      }
      this.sun.position.set(
        focus.x + lerp(a.sun.followOffset[0], b.sun.followOffset[0], mix),
        focus.y + lerp(a.sun.followOffset[1], b.sun.followOffset[1], mix),
        focus.z + lerp(a.sun.followOffset[2], b.sun.followOffset[2], mix),
      );
    } else {
      this.sun.position.set(focus.x + offset[0], focus.y + offset[1], focus.z + offset[2]);
    }
    for (const object of this.scenery.children as THREE.InstancedMesh[]) {
      const bounds = object.boundingSphere!;
      object.visible = bounds.center.distanceToSquared(camera.position) < (fogFar + 24 + bounds.radius) ** 2;
    }
    this.sun.target.position.copy(focus);
    this.sun.target.updateMatrixWorld();
  }

  pulseBoosts(time: number): void {
    for (const mesh of this.boostMeshes) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.7 + Math.sin(time * 6) * 0.25;
    }
  }

  animateMagnets(time: number): void {
    const { rotationRate, bobRate, bobHeight } = COIN_EFFECTS.magnet;
    this.magnetViews.forEach((view, i) => {
      const pickup = this.course.magnets[i];
      view.visible = !pickup.taken;
      view.rotation.y = time * rotationRate + i;
      view.position.y = pickup.position.y + Math.sin(time * bobRate + i) * bobHeight;
    });
  }

  animateCoins(time: number, effects?: Effects): void {
    const pose = this.coinPose;
    for (const { mesh, views } of this.coinBatches) {
      let dirty = false;
      for (let i = 0; i < views.length; i++) {
        const view = views[i];
        const { coin } = view;
        if ((view.taken && coin.taken) || (!coin.airborne && !coin.attraction && !view.flying && coin.taken === view.taken)) continue;
        this.setCoinPose(view, time);
        if (coin.attraction && view.flying) effects?.addCoinTrail(pose.position, view.previous);
        if (coin.attraction) view.previous.copy(pose.position);
        view.flying = !!coin.attraction;
        view.taken = coin.taken;
        mesh.setMatrixAt(i, pose.matrix);
        dirty = true;
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    }
    effects?.commitCoinTrails();
  }

  private makeSky(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(420, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      uniforms: { skyTop: this.skyColors.top, skyMid: this.skyColors.mid, skyHorizon: this.skyColors.horizon },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vPos;
        uniform vec3 skyTop;
        uniform vec3 skyMid;
        uniform vec3 skyHorizon;
        void main() {
          float h = clamp(vPos.y / 420.0, -0.1, 1.0);
          vec3 col = mix(skyHorizon, skyMid, smoothstep(-0.05, 0.25, h));
          col = mix(col, skyTop, smoothstep(0.2, 0.85, h));
          float glow = pow(max(dot(normalize(vPos), normalize(vec3(-0.62, 0.4, 0.58))), 0.0), 7.0);
          col = mix(col, vec3(1.0, 0.88, 0.68), glow * 0.25);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -100;
    return mesh;
  }

  private makeClouds(): THREE.Group {
    const group = new THREE.Group();
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, 256, 128);
    const puff = (x: number, y: number, r: number) => {
      const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,0.95)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    puff(70, 70, 42);
    puff(120, 58, 50);
    puff(170, 72, 38);
    puff(110, 78, 36);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, opacity: 0.47, depthWrite: false, fog: false });
    const rng = mulberry32(4);
    const count = this.detail.clouds;
    for (let i = 0; i < count; i++) {
      const cloud = new THREE.Sprite(mat);
      cloud.position.set((rng() - 0.5) * 430, 140 + rng() * 68, 170 + i * (this.course.length + 170) / count);
      cloud.scale.set(120 + rng() * 65, 26 + rng() * 22, 1);
      group.add(cloud);
    }
    return group;
  }

  private makeRamp(): THREE.Group {
    const group = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0xc4894a, roughness: 0.72 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x8d5a2b, roughness: 0.8 });
    for (const ramp of this.course.ramps) {
      const { shape, start, end } = ramp;
      const { length, halfWidth, flatHalfWidth } = shape;
      const thickness = 0.16;
      const edgeMiddle = (flatHalfWidth + halfWidth) / 2;
      const offsets = [-halfWidth, -edgeMiddle, -flatHalfWidth, 0, flatHalfWidth, edgeMiddle, halfWidth];
      const columns = offsets.length - 1;
      const geometry = new THREE.BoxGeometry(2, thickness, length, columns, 1, Math.ceil(length / 0.12));
      const vertices = geometry.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        const s = THREE.MathUtils.clamp(start + length / 2 + vertices.getZ(i), start, end);
        const lat = this.course.rampCenter(ramp, s) + offsets[Math.round((vertices.getX(i) + 1) * columns / 2)];
        const point = this.course.worldPosition(s, lat);
        const height = ALPINE_ART.road.height + this.course.rampSurface(ramp, s, lat) + 0.002;
        vertices.setXYZ(i, point.x, point.y + height + vertices.getY(i) - thickness / 2, point.z);
      }
      geometry.computeVertexNormals();
      const deck = new THREE.Mesh(geometry, wood);
      deck.name = ramp.advanced?.id ?? "straight-ramp";
      deck.castShadow = !this.quality.low;
      deck.receiveShadow = true;
      group.add(deck);
      for (const side of [-1, 1]) {
        const lat = this.course.rampCenter(ramp, end) + side * (ramp.advanced ? flatHalfWidth * 0.9 : 2.2);
        const height = ramp.advanced ? this.course.rampSurface(ramp, end, lat) : shape.height;
        const support = new THREE.Mesh(new THREE.BoxGeometry(0.18, height, 0.18), dark);
        support.position.copy(this.course.worldPosition(end, lat, height / 2));
        group.add(support);
      }
    }
    return group;
  }

  private makeStartFinish(): THREE.Group {
    const group = new THREE.Group();
    const start = this.course.sample(4);
    const line = new THREE.Mesh(
      new THREE.BoxGeometry(start.halfWidth * 2 - 0.2, 0.04, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.55 }),
    );
    line.position.copy(start.position);
    line.position.y += 0.09;
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), start.tangent);
    if (this.course.sections.length) {
      line.quaternion.copy(this.course.surfaceRotation(start.s, 0, Math.atan2(start.tangent.x, start.tangent.z)));
    }
    group.add(line);

    const finish = this.course.sample(this.course.finishS);
    const purple = new THREE.MeshStandardMaterial({ color: 0x7b3fe4, roughness: 0.45 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf7f4ff, roughness: 0.4 });
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.4, 10), side < 0 ? purple : white);
      this.course.offsetPosition(finish, side * (finish.halfWidth + 0.3), 0, pillar.position);
      pillar.position.y += 2.2;
      pillar.castShadow = !this.quality.low;
      group.add(pillar);
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(finish.halfWidth * 2 + 1.2, 1.15, 0.18), purple);
    banner.position.copy(finish.position);
    banner.position.y += 4.15;
    banner.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), finish.normal);
    group.add(banner);
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.7),
      new THREE.MeshBasicMaterial({ map: finishTexture(), transparent: true }),
    );
    label.position.copy(banner.position);
    label.position.addScaledVector(finish.tangent, -0.12);
    label.quaternion.copy(banner.quaternion);
    group.add(label);
    return group;
  }

  private makeObstacles(): THREE.Group {
    const group = new THREE.Group();
    for (const obstacle of this.course.obstacles) {
      const mesh = obstacleMesh(obstacle.kind);
      mesh.position.copy(obstacle.position);
      mesh.quaternion.copy(obstacle.rotation);
      mesh.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh) m.castShadow = !this.quality.low;
      });
      group.add(mesh);
    }
    return group;
  }

  private makeBoosts(): THREE.Group {
    const group = new THREE.Group();
    for (const boost of this.course.boosts) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x3ecbff,
        emissive: 0x1aa7ff,
        emissiveIntensity: 0.9,
        roughness: 0.35,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 3.2), mat);
      const sample = this.course.sample(boost.s);
      mesh.position.copy(this.course.worldPosition(boost.s, boost.lat, 0.06));
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sample.tangent);
      if (this.course.sections.length) {
        mesh.quaternion.copy(this.course.surfaceRotation(boost.s, boost.lat, Math.atan2(sample.tangent.x, sample.tangent.z)));
      }
      group.add(mesh);
      this.boostMeshes.push(mesh);
    }
    return group;
  }

  private makeCoins(): void {
    if (!this.course.coins.length) return;
    const radius = COLLECTIBLES.coinRadius;
    const geo = new THREE.CylinderGeometry(radius, radius, 0.08, 12);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xaa7700, emissiveIntensity: 0.35, metalness: 0.4, roughness: 0.35 });
    const chunks = new Map<number, CoinView[]>();
    for (const coin of this.course.coins) {
      const { tangent } = this.course.sample(coin.s);
      const chunk = Math.floor(coin.s / COIN_EFFECTS.display.chunkLength);
      const views = chunks.get(chunk) ?? [];
      views.push({ coin, yaw: Math.atan2(tangent.x, tangent.z) - Math.PI / 2,
        previous: coin.position.clone(), taken: false, flying: false });
      chunks.set(chunk, views);
    }
    for (const [chunk, views] of chunks) {
      const mesh = new THREE.InstancedMesh(geo, mat, views.length);
      mesh.name = `coin-batch-${chunk}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      views.forEach((view, i) => {
        this.setCoinPose(view, 0);
        mesh.setMatrixAt(i, this.coinPose.matrix);
      });
      mesh.computeBoundingSphere();
      // A pulled coin can leave its static chunk while its slot stays in that batch.
      const { attractionRadius, attractionSpeed } = POWER_UPS.magnet;
      const maxFlightDistance = attractionRadius * attractionSpeed / Math.max(1, attractionSpeed - PHYSICS.speed.maximum);
      mesh.boundingSphere!.radius += maxFlightDistance + COIN_EFFECTS.flight.lift;
      mesh.instanceMatrix.needsUpdate = true;
      this.coinBatches.push({ mesh, views });
      this.group.add(mesh);
    }
  }

  private setCoinPose({ coin, yaw }: CoinView, time: number): void {
    const { airborneScale, airborneSway, airborneSpin } = COIN_EFFECTS.display;
    const pose = this.coinPose;
    pose.position.copy(coin.position);
    pose.rotation.set(0, yaw + (coin.airborne ? airborneSway * Math.sin(time * airborneSpin + coin.s) : 0),
      Math.PI / 2, "YXZ");
    pose.scale.setScalar(coin.taken ? 0 : coin.airborne ? airborneScale : 1);
    if (coin.attraction) poseAttractedCoin(pose, coin.attraction, yaw);
    pose.updateMatrix();
  }

  private makeMagnets(): void {
    const bend = new THREE.TorusGeometry(0.31, 0.105, 8, 20, Math.PI);
    const pole = new THREE.BoxGeometry(0.21, 0.29, 0.21);
    const red = new THREE.MeshStandardMaterial({ color: 0xf32b51, emissive: 0x661124, roughness: 0.32 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xe5f5ff, emissive: 0x38495b, roughness: 0.28 });
    for (const pickup of this.course.magnets) {
      const view = new THREE.Group();
      const body = new THREE.Mesh(bend, red);
      body.rotation.z = Math.PI;
      view.add(body);
      for (const side of [-1, 1]) {
        const tip = new THREE.Mesh(pole, steel);
        tip.position.set(side * 0.31, 0.12, 0);
        view.add(tip);
      }
      view.position.copy(pickup.position);
      this.group.add(view);
      this.magnetViews.push(view);
    }
  }
}

function finishTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 84px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FINISH", 256, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function obstacleMesh(kind: ObstacleKind): THREE.Group {
  const group = new THREE.Group();
  if (kind === "cone") {
    const { radius, height, base: baseSize } = OBSTACLE_GEOMETRY.cone;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(radius, height, 8),
      new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.55 }),
    );
    cone.position.y = height / 2;
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(...baseSize),
      new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.7 }),
    );
    base.position.y = baseSize[1] / 2;
    group.add(cone, base);
  } else if (kind === "hay") {
    const { radius, length, centerY } = OBSTACLE_GEOMETRY.hay;
    const bale = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, length, 10),
      new THREE.MeshStandardMaterial({ color: 0xd7b15a, roughness: 0.9 }),
    );
    bale.rotation.z = Math.PI / 2;
    bale.position.y = centerY;
    group.add(bale);
  } else if (kind === "log") {
    const { topRadius, bottomRadius, length, centerY } = OBSTACLE_GEOMETRY.log;
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(topRadius, bottomRadius, length, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.86 }),
    );
    log.rotation.z = Math.PI / 2;
    log.position.y = centerY;
    group.add(log);
  } else if (kind === "rock") {
    const { radius, centerY } = OBSTACLE_GEOMETRY.rock;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(radius, 0),
      new THREE.MeshStandardMaterial({ color: 0x8a847c, roughness: 0.92, flatShading: true }),
    );
    rock.position.y = centerY;
    group.add(rock);
  } else {
    const { body, bodyY, stripe: stripeSize, stripeY } = OBSTACLE_GEOMETRY.barrier;
    const barrier = new THREE.Mesh(
      new THREE.BoxGeometry(...body),
      new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.5 }),
    );
    barrier.position.y = bodyY;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(...stripeSize),
      new THREE.MeshStandardMaterial({ color: 0xe23b3b, roughness: 0.5 }),
    );
    stripe.position.y = stripeY;
    group.add(barrier, stripe);
  }
  return group;
}

import type { EnvironmentSettings } from "../config/rendering";
import { FENCE_POST_WIDTH, OBSTACLE_GEOMETRY } from "../config/rendering";
import * as THREE from "three";
import { mulberry32 } from "../shared/math";
import { COIN_HEIGHT, type RaceCourse } from "../race/course";
import type { ObstacleKind } from "../content/levels";

export type Quality = { low: boolean };

export class RaceWorld {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private readonly sky: THREE.Mesh;
  private readonly clouds: THREE.Group;
  private readonly mountains: THREE.Group;
  private readonly boostMeshes: THREE.Mesh[] = [];
  private readonly magnetViews: THREE.Group[] = [];

  constructor(
    private readonly course: RaceCourse,
    private readonly quality: Quality,
    private readonly environment: EnvironmentSettings,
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
    this.group.add(this.sun);
    this.group.add(this.sun.target);

    const hemi = new THREE.HemisphereLight(lighting.hemisphere.sky, lighting.hemisphere.ground, lighting.hemisphere.intensity);
    this.group.add(hemi);
    this.group.add(new THREE.AmbientLight(lighting.ambient.color, lighting.ambient.intensity));

    this.sky = this.makeSky();
    this.clouds = this.makeClouds();
    this.mountains = this.makeMountains();
    this.group.add(this.sky, this.clouds, this.mountains);
    this.group.add(this.makeTerrain());
    this.group.add(this.makeRoad());
    this.group.add(this.makeFences());
    this.group.add(this.makePines());
    this.group.add(this.makeRocks());
    this.group.add(this.makeBushes());
    this.group.add(this.makeRamp());
    this.group.add(this.makeStartFinish());
    this.group.add(this.makeObstacles());
    this.group.add(this.makeBoosts());
    this.group.add(this.makeCoins());
    this.makeMagnets();
  }

  private get detail() {
    return this.quality.low ? this.environment.detail.low : this.environment.detail.high;
  }

  follow(camera: THREE.Camera, focus: THREE.Vector3): void {
    this.sky.position.copy(camera.position);
    const cloudDir = new THREE.Vector3();
    camera.getWorldDirection(cloudDir);
    this.clouds.position.set(camera.position.x + cloudDir.x * 20, camera.position.y + 6, camera.position.z + cloudDir.z * 20);
    this.clouds.children.forEach((cloud) => cloud.lookAt(camera.position));
    const ahead = new THREE.Vector3();
    camera.getWorldDirection(ahead);
    this.mountains.position.set(camera.position.x + ahead.x * 460, focus.y - 36, camera.position.z + ahead.z * 460);
    const [x, y, z] = this.environment.sun.followOffset;
    this.sun.position.set(focus.x + x, focus.y + y, focus.z + z);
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
    this.magnetViews.forEach((view, i) => {
      const pickup = this.course.magnets[i];
      view.visible = !pickup.taken;
      view.rotation.y = time * 2 + i;
      view.position.y = this.course.groundHeight(pickup.s, pickup.lat) + 0.95 + Math.sin(time * 4 + i) * 0.13;
    });
  }

  private makeSky(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(420, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {},
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vPos;
        void main() {
          float h = clamp(vPos.y / 420.0, -0.1, 1.0);
          vec3 top = vec3(0.16, 0.46, 0.90);
          vec3 mid = vec3(0.38, 0.68, 0.96);
          vec3 bot = vec3(0.70, 0.86, 0.98);
          vec3 col = mix(bot, mid, smoothstep(-0.05, 0.25, h));
          col = mix(col, top, smoothstep(0.2, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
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
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
    const rng = mulberry32(4);
    const count = this.detail.clouds;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(38 + rng() * 30, 16 + rng() * 10), mat);
      mesh.position.set((rng() - 0.5) * 160, 22 + rng() * 16, 50 + rng() * 80);
      mesh.scale.setScalar(1.4 + rng());
      group.add(mesh);
    }
    return group;
  }

  private makeMountains(): THREE.Group {
    const group = new THREE.Group();
    const layers = [
      { z: -40, color: 0x7f97ab, snow: 0xf7fbff, scale: 1.35, y: -6 },
      { z: 10, color: 0x5e7c90, snow: 0xeef5fb, scale: 1.05, y: -2 },
      { z: 48, color: 0x4d6d78, snow: 0xf4f8fc, scale: 0.78, y: 0 },
    ];
    for (const layer of layers) {
      const rock = new THREE.MeshStandardMaterial({ color: layer.color, roughness: 0.94, flatShading: true, fog: false });
      const snow = new THREE.MeshStandardMaterial({ color: layer.snow, roughness: 0.62, flatShading: true, fog: false });
      for (let i = -4; i <= 4; i++) {
        const h = (62 + ((i * 17) % 23)) * layer.scale;
        const r = (28 + (Math.abs(i) % 3) * 6) * layer.scale;
        const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), rock);
        peak.position.set(i * 38 + (i % 2) * 10, layer.y + h * 0.42, layer.z - Math.abs(i) * 10);
        peak.rotation.y = i * 0.35;
        group.add(peak);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.38, h * 0.34, 6), snow);
        cap.position.copy(peak.position);
        cap.position.y += h * 0.34;
        group.add(cap);
      }
    }
    return group;
  }

  private makeTerrain(): THREE.Mesh {
    const size = 280;
    const seg = this.detail.terrainSegments;
    const geo = new THREE.PlaneGeometry(size, this.course.length + 160, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors: number[] = [];
    const rng = mulberry32(11);
    const samples = this.course.samples;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + this.course.length * 0.45;
      pos.setZ(i, z);
      let nearest = samples[0];
      let best = Infinity;
      for (let s = 0; s < samples.length; s++) {
        const sample = samples[s];
        const dx = sample.position.x - x;
        const dz = sample.position.z - z;
        const d = dx * dx + dz * dz;
        if (d < best) {
          best = d;
          nearest = sample;
        }
      }
      const dist = Math.sqrt(best);
      const hill = Math.sin(x * 0.035) * 2.4 + Math.cos(z * 0.028) * 2.1 + rng() * 0.15;
      let y = nearest.position.y - 0.7 + hill;
      // Coarse chords used to rise through the asphalt. Keep the road corridor
      // well below the deck so interpolated terrain cannot poke through.
      const bed = nearest.position.y - 1.35;
      if (dist < this.course.definition.roadHalf + 2.4) y = bed;
      else if (dist < this.course.definition.roadHalf + 9) {
        const t = (dist - this.course.definition.roadHalf - 2.4) / 6.6;
        y = THREE.MathUtils.lerp(bed, y, t);
      }
      pos.setY(i, y);
      const grass = dist < this.course.definition.roadHalf + 2 ? 0.42 : 0.5 + rng() * 0.08;
      colors.push(0.28 + grass * 0.15, 0.48 + grass * 0.25, 0.18);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = !this.quality.low;
    mesh.name = "terrain";
    return mesh;
  }

  private makeRoad(): THREE.Mesh {
    const samples = this.course.samples;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i];
      const left = sample.position.clone().addScaledVector(sample.normal, -this.course.definition.roadHalf);
      const right = sample.position.clone().addScaledVector(sample.normal, this.course.definition.roadHalf);
      positions.push(left.x, left.y + 0.06, left.z, right.x, right.y + 0.06, right.z);
      const v = sample.s / 8;
      uvs.push(0, v, 1, v);
      if (i < samples.length - 1) {
        const a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      map: asphaltTexture(),
      roughness: 0.86,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = !this.quality.low;
    mesh.renderOrder = 1;
    mesh.name = "road";
    return mesh;
  }

  private makeFences(): THREE.Group {
    const group = new THREE.Group();
    const postGeo = new THREE.BoxGeometry(FENCE_POST_WIDTH, 1.15, FENCE_POST_WIDTH);
    const railGeo = new THREE.BoxGeometry(0.08, 0.1, 2.15);
    const wood = new THREE.MeshStandardMaterial({ color: 0xb07a45, roughness: 0.78 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x8a5a30, roughness: 0.8 });
    const posts: THREE.Matrix4[] = [];
    const rails: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (let s = 0; s < this.course.length; s += 2.2) {
      const sample = this.course.sample(s);
      for (const side of [-1, 1]) {
        dummy.position.copy(sample.position).addScaledVector(sample.normal, side * this.course.definition.fenceOffset);
        dummy.position.y += 0.55;
        dummy.rotation.set(0, Math.atan2(sample.tangent.x, sample.tangent.z), 0);
        dummy.updateMatrix();
        posts.push(dummy.matrix.clone());
        for (const y of [0.38, 0.78]) {
          dummy.position.y = sample.position.y + y;
          dummy.updateMatrix();
          rails.push(dummy.matrix.clone());
        }
      }
    }
    group.add(instanced(postGeo, dark, posts, !this.quality.low));
    group.add(instanced(railGeo, wood, rails, false));
    return group;
  }

  private makePines(): THREE.Group {
    const group = new THREE.Group();
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.3, 5);
    const leafGeo = new THREE.ConeGeometry(1.35, 2.8, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4228, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b38, roughness: 0.85, flatShading: true });
    const trunks: THREE.Matrix4[] = [];
    const leaves: THREE.Matrix4[] = [];
    const rng = mulberry32(23);
    const dummy = new THREE.Object3D();
    const step = this.detail.pineSpacing;
    for (let s = 6; s < this.course.length - 4; s += step) {
      const sample = this.course.sample(s);
      for (const side of [-1, 1]) {
        if (rng() < 0.18) continue;
        const lat = side * (6.4 + rng() * 9);
        const scale = 1.15 + rng() * 0.85;
        dummy.position.copy(sample.position).addScaledVector(sample.normal, lat);
        dummy.position.y = this.course.groundHeight(s, 0) - 0.2;
        dummy.rotation.set(0, rng() * Math.PI, 0);
        dummy.scale.setScalar(scale);
        dummy.position.y += 0.65 * scale;
        dummy.updateMatrix();
        trunks.push(dummy.matrix.clone());
        for (const [y, sc] of [[1.7, 1.15], [2.7, 0.9], [3.55, 0.68], [4.25, 0.46]] as const) {
          dummy.position.y = this.course.groundHeight(s, 0) - 0.15 + y * scale;
          dummy.scale.setScalar(scale * sc);
          dummy.updateMatrix();
          leaves.push(dummy.matrix.clone());
        }
      }
    }
    group.add(instanced(trunkGeo, trunkMat, trunks, !this.quality.low));
    group.add(instanced(leafGeo, leafMat, leaves, !this.quality.low));
    return group;
  }

  private makeRocks(): THREE.InstancedMesh {
    const geo = new THREE.DodecahedronGeometry(0.55, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8d8680, roughness: 0.92, flatShading: true });
    const matrices: THREE.Matrix4[] = [];
    const rng = mulberry32(31);
    const dummy = new THREE.Object3D();
    for (let s = 10; s < this.course.length; s += this.detail.rockSpacing) {
      const sample = this.course.sample(s);
      const side = rng() > 0.5 ? 1 : -1;
      dummy.position.copy(sample.position).addScaledVector(sample.normal, side * (6.2 + rng() * 5));
      dummy.position.y = sample.position.y + 0.15;
      dummy.rotation.set(rng(), rng() * 3, rng());
      dummy.scale.setScalar(0.7 + rng() * 1.1);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }
    return instanced(geo, mat, matrices, !this.quality.low);
  }

  private makeBushes(): THREE.InstancedMesh {
    const geo = new THREE.SphereGeometry(0.55, 6, 5);
    const mat = new THREE.MeshStandardMaterial({ color: 0x3f7d3a, roughness: 0.9, flatShading: true });
    const matrices: THREE.Matrix4[] = [];
    const rng = mulberry32(41);
    const dummy = new THREE.Object3D();
    for (let s = 8; s < this.course.length; s += this.detail.bushSpacing) {
      const sample = this.course.sample(s);
      const side = rng() > 0.5 ? 1 : -1;
      dummy.position.copy(sample.position).addScaledVector(sample.normal, side * (5.6 + rng() * 2.2));
      dummy.position.y = sample.position.y + 0.25;
      dummy.scale.set(1 + rng() * 0.5, 0.7 + rng() * 0.3, 1);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }
    return instanced(geo, mat, matrices, false);
  }

  private makeRamp(): THREE.Group {
    const group = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0xc4894a, roughness: 0.72 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x8d5a2b, roughness: 0.8 });
    const start = this.course.sample(this.course.rampStart);
    const end = this.course.sample(this.course.rampEnd);
    const length = this.course.rampEnd - this.course.rampStart;
    const midS = (this.course.rampStart + this.course.rampEnd) / 2;
    const mid = this.course.sample(midS);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.16, length), wood);
    deck.position.copy(mid.position);
    deck.position.y += this.course.rampHeight * 0.48;
    deck.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), mid.tangent);
    deck.rotateX(-Math.atan2(this.course.rampHeight, length));
    deck.castShadow = !this.quality.low;
    deck.receiveShadow = true;
    group.add(deck);
    for (const side of [-1, 1]) {
      const support = new THREE.Mesh(new THREE.BoxGeometry(0.18, this.course.rampHeight, 0.18), dark);
      support.position.copy(end.position).addScaledVector(end.normal, side * 2.2);
      support.position.y += this.course.rampHeight * 0.5;
      group.add(support);
    }
    void start;
    return group;
  }

  private makeStartFinish(): THREE.Group {
    const group = new THREE.Group();
    const start = this.course.sample(4);
    const line = new THREE.Mesh(
      new THREE.BoxGeometry(this.course.definition.roadHalf * 2 - 0.2, 0.04, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.55 }),
    );
    line.position.copy(start.position);
    line.position.y += 0.09;
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), start.tangent);
    group.add(line);

    const finish = this.course.sample(this.course.finishS);
    const purple = new THREE.MeshStandardMaterial({ color: 0x7b3fe4, roughness: 0.45 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf7f4ff, roughness: 0.4 });
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.4, 10), side < 0 ? purple : white);
      pillar.position.copy(finish.position).addScaledVector(finish.normal, side * (this.course.definition.roadHalf + 0.3));
      pillar.position.y += 2.2;
      pillar.castShadow = !this.quality.low;
      group.add(pillar);
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(this.course.definition.roadHalf * 2 + 1.2, 1.15, 0.18), purple);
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
      const pos = this.course.worldPosition(obstacle.s, obstacle.lat, 0);
      mesh.position.copy(pos);
      const sample = this.course.sample(obstacle.s);
      mesh.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);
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
      group.add(mesh);
      this.boostMeshes.push(mesh);
    }
    return group;
  }

  private makeCoins(): THREE.Group {
    const group = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xaa7700, emissiveIntensity: 0.35, metalness: 0.4, roughness: 0.35 });
    this.course.coins.forEach((coin, index) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.z = Math.PI / 2;
      mesh.position.copy(this.course.worldPosition(coin.s, coin.lat, COIN_HEIGHT));
      mesh.name = `coin-${index}`;
      group.add(mesh);
    });
    return group;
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
      view.position.copy(this.course.worldPosition(pickup.s, pickup.lat));
      this.group.add(view);
      this.magnetViews.push(view);
    }
  }
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[], shadows: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  mesh.frustumCulled = false;
  return mesh;
}

function asphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#5c6168";
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 900; i++) {
    const shade = 80 + Math.random() * 40;
    ctx.fillStyle = `rgba(${shade},${shade},${shade + 4},0.35)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
  }
  ctx.fillStyle = "#f4f7fb";
  ctx.fillRect(10, 0, 10, 512);
  ctx.fillRect(236, 0, 10, 512);
  ctx.fillStyle = "#f2f5f8";
  for (let y = 0; y < 512; y += 64) ctx.fillRect(122, y, 12, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

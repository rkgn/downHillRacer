import * as THREE from "three";
import type { CourseDef } from "./courses";
import { collectParts, enableShadows, fitHeight, loadModel } from "./assets";
import { mulberry32 } from "./math";
import { Track, inGap } from "./track";
import type { QualityTier } from "./tuning";

export type WorldBits = {
  root: THREE.Group;
  movers: { mesh: THREE.Object3D; at: number; amp: number; speed: number; phase: number }[];
  boosts: THREE.Object3D[];
};

export async function buildWorld(course: CourseDef, track: Track, tier: QualityTier): Promise<WorldBits> {
  const root = new THREE.Group();
  root.add(makeSky());
  root.add(makeMountains());
  root.add(makeRoad(track, course));
  root.add(makeShoulders(track));
  root.add(makeFinish(track));

  const [pineA, pineB, pineC, rockA, rockB, log, fence, kenneyFence] = await Promise.all([
    loadModel("./models/PineTree_Snow_1.glb"),
    loadModel("./models/PineTree_Snow_3.glb"),
    loadModel("./models/PineTree_2.glb"),
    loadModel("./models/Rock_Snow_1.glb"),
    loadModel("./models/Rock_2.glb"),
    loadModel("./models/WoodLog.glb"),
    loadModel("./models/Fence.glb"),
    loadModel("./models/kenney-fence.glb"),
  ]);

  const treeCount = tier === "low" ? 70 : tier === "medium" ? 110 : 150;
  root.add(scatter(track, [pineA, pineB, pineC], treeCount, 8.5, 7.5, 14, 11));
  root.add(scatter(track, [rockA, rockB], tier === "low" ? 18 : 28, 1.4, 6.2, 11, 23));
  root.add(placeFences(track, fence, kenneyFence));

  for (const ramp of course.ramps) root.add(makeRamp(track, ramp.at * track.length, ramp.lat, ramp.length));
  const boosts: THREE.Object3D[] = [];
  for (const boost of course.boosts) {
    const pad = makeBoost(track, boost.at * track.length, boost.lat);
    boosts.push(pad);
    root.add(pad);
  }

  for (const ob of course.obstacles) {
    const s = ob.at * track.length;
    if (ob.kind === "rock") root.add(placeProp(rockA, track, s, ob.lat, 1.3));
    else if (ob.kind === "log") root.add(placeProp(log, track, s, ob.lat, 0.7, Math.PI / 2));
    else if (ob.kind === "fence") root.add(placeProp(kenneyFence, track, s, ob.lat, 1.15));
    else root.add(makeBarrier(track, s, ob.lat));
  }

  const movers: WorldBits["movers"] = [];
  for (const mover of course.movers) {
    const mesh = placeProp(log, track, mover.at * track.length, 0, 0.72, Math.PI / 2);
    movers.push({ mesh, at: mover.at, amp: mover.amp, speed: mover.speed, phase: mover.phase });
    root.add(mesh);
  }

  root.add(makeClouds());
  return { root, movers, boosts };
}

function makeSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color("#3d93e6") },
      mid: { value: new THREE.Color("#8ec8f5") },
      bot: { value: new THREE.Color("#e7f4ff") },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
      void main(){
        float h = normalize(vP).y;
        vec3 col = mix(bot, mid, smoothstep(-0.05, 0.28, h));
        col = mix(col, top, smoothstep(0.22, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(520, 24, 16), mat);
  mesh.frustumCulled = false;
  return mesh;
}

function makeMountains(): THREE.Group {
  const group = new THREE.Group();
  const rng = mulberry32(7);
  for (let i = 0; i < 11; i++) {
    const h = 70 + rng() * 55;
    const r = 36 + rng() * 28;
    const geo = new THREE.ConeGeometry(r, h, 6);
    const rock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x6f8298, roughness: 0.92, flatShading: true }));
    const snow = new THREE.Mesh(
      new THREE.ConeGeometry(r * 0.46, h * 0.38, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, flatShading: true }),
    );
    snow.position.y = h * 0.34;
    const peak = new THREE.Group();
    peak.add(rock, snow);
    const ang = (i / 9) * Math.PI * 2;
    peak.position.set(Math.cos(ang) * (170 + rng() * 50), h * 0.22 - 6, Math.sin(ang) * (170 + rng() * 50) + 140);
    group.add(peak);
  }
  return group;
}

function roadTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#6d727a";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const g = 90 + Math.random() * 40;
    ctx.fillStyle = `rgba(${g},${g},${g + 4},0.35)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  ctx.fillStyle = "#f4f7fb";
  ctx.fillRect(10, 0, 10, 256);
  ctx.fillRect(236, 0, 10, 256);
  ctx.fillStyle = "#f0d36a";
  for (let y = 0; y < 256; y += 42) ctx.fillRect(122, y, 12, 24);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeRoad(track: Track, course: CourseDef): THREE.Mesh {
  const frames = track.frames;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vert = 0;
  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i];
    if (inGap(course, track, fr.s) && i > 0 && i < frames.length - 1) continue;
    const half = fr.width * 0.5;
    const l = fr.pos.clone().addScaledVector(fr.right, -half).addScaledVector(fr.up, 0.02);
    const r = fr.pos.clone().addScaledVector(fr.right, half).addScaledVector(fr.up, 0.02);
    positions.push(l.x, l.y, l.z, r.x, r.y, r.z);
    normals.push(fr.up.x, fr.up.y, fr.up.z, fr.up.x, fr.up.y, fr.up.z);
    const v = fr.s / 8;
    uvs.push(0, v, 1, v);
    if (vert >= 2) {
      const a = vert - 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    vert += 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.86, metalness: 0.02 }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

function makeShoulders(track: Track): THREE.Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
    const snow = new THREE.Color("#f7fbff");
    const rock = new THREE.Color("#c5d0c4");
  let vert = 0;
  for (let i = 0; i < track.frames.length; i++) {
    const fr = track.frames[i];
    const half = fr.width * 0.5;
    const pts = [
      fr.pos.clone().addScaledVector(fr.right, -half - 16).addScaledVector(fr.up, -2.4),
      fr.pos.clone().addScaledVector(fr.right, -half).addScaledVector(fr.up, -0.02),
      fr.pos.clone().addScaledVector(fr.right, half).addScaledVector(fr.up, -0.02),
      fr.pos.clone().addScaledVector(fr.right, half + 16).addScaledVector(fr.up, -2.8),
    ];
    for (let k = 0; k < 4; k++) {
      positions.push(pts[k].x, pts[k].y, pts[k].z);
      const col = k === 0 || k === 3 ? rock : snow;
      colors.push(col.r, col.g, col.b);
    }
    if (i > 0) {
      const a = vert - 4;
      for (let k = 0; k < 3; k++) {
        indices.push(a + k, a + k + 4, a + k + 1, a + k + 1, a + k + 4, a + k + 5);
      }
    }
    vert += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  mesh.receiveShadow = true;
  return mesh;
}

function scatter(
  track: Track,
  sources: THREE.Group[],
  count: number,
  height: number,
  minLat: number,
  maxLat: number,
  seed: number,
): THREE.Group {
  const group = new THREE.Group();
  const rng = mulberry32(seed);
  const prepared = sources.map((src) => {
    fitHeight(src, height);
    enableShadows(src);
    return collectParts(src);
  });
  const per = Math.ceil(count / prepared.length);
  for (let sIdx = 0; sIdx < prepared.length; sIdx++) {
  for (let p = 0; p < prepared[sIdx].length; p++) {
    const geo = prepared[sIdx][p].geometry;
    const mat = prepared[sIdx][p].material;
    const inst = new THREE.InstancedMesh(geo, mat, per);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < per; i++) {
      const s = rng() * track.length;
      const fr = track.frameAt(s);
      const side = rng() > 0.5 ? 1 : -1;
      const lat = side * (fr.width * 0.5 + minLat + rng() * (maxLat - minLat));
      const pos = fr.pos.clone().addScaledVector(fr.right, lat).addScaledVector(fr.up, -0.4 - rng() * 1.2);
      dummy.position.copy(pos);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sc = 0.82 + rng() * 0.45;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }
  }
  return group;
}

function placeFences(track: Track, farm: THREE.Group, kenney: THREE.Group): THREE.Group {
  const group = new THREE.Group();
  fitHeight(farm, 1.15);
  fitHeight(kenney, 1.05);
  enableShadows(farm);
  enableShadows(kenney);
  for (let s = 8; s < track.length - 8; s += 6.2) {
    const fr = track.frameAt(s);
    for (const side of [-1, 1]) {
      const piece = (s / 6) % 2 < 1 ? farm.clone(true) : kenney.clone(true);
      const lat = side * (fr.width * 0.5 + 1.35);
      piece.position.copy(fr.pos).addScaledVector(fr.right, lat).addScaledVector(fr.up, -0.02);
      const yaw = Math.atan2(fr.tangent.x, fr.tangent.z);
      piece.rotation.set(0, yaw + Math.PI / 2, 0);
      group.add(piece);
    }
  }
  return group;
}

function placeProp(src: THREE.Group, track: Track, s: number, lat: number, height: number, yaw = 0): THREE.Group {
  const obj = src.clone(true);
  fitHeight(obj, height);
  enableShadows(obj);
  const fr = track.frameAt(s);
  obj.position.copy(fr.pos).addScaledVector(fr.right, lat).addScaledVector(fr.up, 0.02);
  obj.rotation.y = Math.atan2(fr.tangent.x, fr.tangent.z) + yaw;
  return obj;
}

function makeBarrier(track: Track, s: number, lat: number): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xc9844a, roughness: 0.7 });
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.05, 8), wood);
  const postR = postL.clone();
  postL.position.set(-0.7, 0.52, 0);
  postR.position.set(0.7, 0.52, 0);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 0.12), wood);
  rail.position.y = 0.72;
  const rail2 = rail.clone();
  rail2.position.y = 0.38;
  g.add(postL, postR, rail, rail2);
  enableShadows(g);
  const fr = track.frameAt(s);
  g.position.copy(fr.pos).addScaledVector(fr.right, lat);
  g.lookAt(g.position.clone().add(fr.tangent));
  return g;
}

function makeRamp(track: Track, s: number, lat: number, length: number): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xd7a15c, roughness: 0.62 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.7 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, length), wood);
  deck.position.set(0, 0.85, 0);
  deck.rotation.x = -0.28;
  g.add(deck);
  for (const x of [-1.4, 1.4]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), dark);
    leg.position.set(x, 0.7, length * 0.28);
    g.add(leg);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, length * 0.7), dark);
    brace.position.set(x, 0.45, 0);
    brace.rotation.x = -0.4;
    g.add(brace);
  }
  for (let i = 0; i < 6; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.04, 0.28), dark);
    plank.position.set(0, 0.55 + i * 0.12, -length * 0.35 + i * 0.55);
    plank.rotation.x = -0.28;
    g.add(plank);
  }
  enableShadows(g);
  const fr = track.frameAt(s + length * 0.45);
  g.position.copy(fr.pos).addScaledVector(fr.right, lat);
  g.lookAt(g.position.clone().add(fr.tangent));
  return g;
}

function makeBoost(track: Track, s: number, lat: number): THREE.Group {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.08, 3.2),
    new THREE.MeshStandardMaterial({
      color: 0x3ec6ff,
      emissive: 0x1aa7ff,
      emissiveIntensity: 1.6,
      roughness: 0.25,
      metalness: 0.2,
    }),
  );
  const glow = new THREE.Mesh(
    new THREE.BoxGeometry(2.7, 0.02, 3.5),
    new THREE.MeshBasicMaterial({ color: 0x9aecff, transparent: true, opacity: 0.45 }),
  );
  glow.position.y = 0.06;
  g.add(pad, glow);
  const fr = track.frameAt(s);
  g.position.copy(fr.pos).addScaledVector(fr.right, lat).addScaledVector(fr.up, 0.05);
  g.lookAt(g.position.clone().add(fr.tangent));
  g.userData.s = s;
  g.userData.lat = lat;
  return g;
}

function makeFinish(track: Track): THREE.Group {
  const g = new THREE.Group();
  const purple = new THREE.MeshStandardMaterial({ color: 0x7b4dff, roughness: 0.4 });
  const left = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.4, 12), purple);
  const right = left.clone();
  left.position.set(-3.3, 2.2, 0);
  right.position.set(3.3, 2.2, 0);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.1, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xf4f0ff, roughness: 0.45 }),
  );
  banner.position.y = 4.15;
  const check = document.createElement("canvas");
  check.width = 256;
  check.height = 64;
  const ctx = check.getContext("2d")!;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = (x + y) % 2 ? "#6d3dff" : "#ffffff";
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const tex = new THREE.CanvasTexture(check);
  tex.colorSpace = THREE.SRGBColorSpace;
  banner.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
  g.add(left, right, banner);
  enableShadows(g);
  const fr = track.frameAt(track.length - 1);
  g.position.copy(fr.pos);
  g.lookAt(g.position.clone().add(fr.tangent));
  return g;
}

function makeClouds(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const rng = mulberry32(99);
  for (let i = 0; i < 10; i++) {
    const cloud = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(4 + rng() * 3, 0), mat);
      puff.position.set((k - 1.5) * 4, rng() * 1.5, rng() * 2);
      cloud.add(puff);
    }
    cloud.position.set((rng() - 0.5) * 220, 38 + rng() * 18, rng() * 260);
    group.add(cloud);
  }
  return group;
}

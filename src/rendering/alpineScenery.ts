import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ALPINE_ART, type EnvironmentSettings } from "../config/rendering";
import type { RaceCourse } from "../race/course";
import { lerp, mulberry32 } from "../shared/math";
import type { AlpineAssets, SceneryPart } from "./alpineAssets";
import { makeInstances, useZoneRoughness } from "./alpineRoad";
import { blendScatter, ZONE_SCATTER_STEP } from "../content/environments";

const { terrain, fence, chunkLength } = ALPINE_ART;
type Detail = EnvironmentSettings["detail"]["high"];

export function makeAlpineTerrain(course: RaceCourse, segments: number, shadows: boolean) {
  const bounds = new THREE.Box3();
  for (const sample of course.samples) bounds.expandByPoint(sample.position);
  const sectioned = course.sections.length > 0;
  const width = sectioned ? bounds.max.x - bounds.min.x + terrain.width : terrain.width;
  const centerX = sectioned ? (bounds.min.x + bounds.max.x) / 2 : 0;
  const depth = (sectioned ? bounds.max.z - bounds.min.z : course.length) + terrain.padding;
  const centerZ = sectioned ? (bounds.max.z + bounds.min.z) / 2 : course.length * 0.45;
  const minZ = centerZ - depth / 2;
  const geometry = new THREE.PlaneGeometry(width, depth, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(centerX, 0, centerZ);
  const pos = geometry.attributes.position;
  const colors: number[] = [];
  const roughness: number[] = [];
  const rng = mulberry32(11);
  const grass = new THREE.Color(0x80954d);
  const meadow = new THREE.Color(0x516c3d);
  const verge = new THREE.Color(0x9b9869);
  const color = new THREE.Color();
  const other = new THREE.Color();
  const samples = [...course.samples].sort((a, b) => a.position.z - b.position.z);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let low = 0;
    let high = samples.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (samples[mid].position.z < z) low = mid + 1;
      else high = mid;
    }
    let nearest = samples[0];
    let best = Infinity;
    for (const direction of [-1, 1]) {
      for (let j = direction < 0 ? low - 1 : low; samples[j]; j += direction) {
        const sample = samples[j];
        const dz = sample.position.z - z;
        if (dz * dz > best) break;
        const dx = sample.position.x - x;
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared < best || (distanceSquared === best && sample.s < nearest.s)) {
          best = distanceSquared;
          nearest = sample;
        }
      }
    }
    const distance = Math.sqrt(best);
    const vergeEdge = nearest.halfWidth + terrain.vergeWidth;
    const blend = THREE.MathUtils.smoothstep(distance, vergeEdge, vergeEdge + terrain.blendWidth);
    const patch = Math.sin(x * 0.085 + z * 0.019) * Math.cos(z * 0.046 - x * 0.028);
    const hills = Math.sin(x * 0.063 + z * 0.012) * 2.4 + Math.cos(z * 0.041) * 1.7;
    const valley = Math.sin(z * 0.011 + x * 0.065) * Math.min(12, Math.max(0, distance - 18) * 0.14);
    const lateral = (x - nearest.position.x) * nearest.normal.x + (z - nearest.position.z) * nearest.normal.z;
    const bed = nearest.position.y + THREE.MathUtils.clamp(lateral, -vergeEdge, vergeEdge) * nearest.crossfall * (1 - blend)
      - terrain.roadBed;
    const along = (x - nearest.position.x) * nearest.tangent.x + (z - nearest.position.z) * nearest.tangent.z;
    const zone = course.environmentAt(nearest.s + along / Math.hypot(nearest.tangent.x, nearest.tangent.z));
    const relief = zone ? lerp(zone.from.terrain.relief, zone.to.terrain.relief, zone.mix) : 1;
    pos.setY(i, bed + (hills + valley) * blend * relief);
    if (zone) {
      const { from, to, mix } = zone;
      grass.setHex(from.terrain.light).lerp(other.setHex(to.terrain.light), mix);
      meadow.setHex(from.terrain.dark).lerp(other.setHex(to.terrain.dark), mix);
      verge.setHex(from.terrain.verge).lerp(other.setHex(to.terrain.verge), mix);
      roughness.push(lerp(from.terrain.roughness, to.terrain.roughness, mix));
    }
    color.copy(grass).lerp(meadow, THREE.MathUtils.clamp(0.48 + patch * 0.34 + rng() * 0.13, 0, 1));
    color.lerp(verge, (1 - blend) * 0.58);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  if (roughness.length) geometry.setAttribute("zoneRoughness", new THREE.Float32BufferAttribute(roughness, 1));
  geometry.computeVertexNormals();

  const group = new THREE.Group();
  group.name = "terrain";
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: roughness.length ? 1 : 0.99 });
  if (roughness.length) useZoneRoughness(material);
  const rowWidth = segments + 1;
  const rowsPerChunk = Math.max(1, Math.round(chunkLength / depth * segments));
  const index = geometry.getIndex()!;
  for (let row = 0; row < segments; row += rowsPerChunk) {
    const end = Math.min(segments, row + rowsPerChunk);
    const patch = new THREE.BufferGeometry();
    for (const key of ["position", "normal", "color"]) patch.setAttribute(key, geometry.getAttribute(key));
    if (roughness.length) patch.setAttribute("zoneRoughness", geometry.getAttribute("zoneRoughness"));
    patch.setIndex(new THREE.BufferAttribute(index.array.subarray(row * segments * 6, end * segments * 6), 1));
    const bounds = new THREE.Box3();
    const point = new THREE.Vector3();
    for (let i = row * rowWidth; i < (end + 1) * rowWidth; i++) {
      bounds.expandByPoint(point.fromBufferAttribute(pos, i));
    }
    patch.boundingBox = bounds;
    patch.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(patch, material);
    mesh.receiveShadow = shadows;
    group.add(mesh);
  }

  function height(x: number, z: number) {
    const u = THREE.MathUtils.clamp(((x - centerX) / width + 0.5) * segments, 0, segments);
    const v = THREE.MathUtils.clamp((z - minZ) / depth * segments, 0, segments);
    const col = Math.min(segments - 1, Math.floor(u));
    const row = Math.min(segments - 1, Math.floor(v));
    const tx = u - col;
    const tz = v - row;
    const i = row * rowWidth + col;
    const topRight = pos.getY(i + 1);
    const bottomLeft = pos.getY(i + rowWidth);
    if (tx + tz <= 1) return pos.getY(i) * (1 - tx - tz) + topRight * tx + bottomLeft * tz;
    return pos.getY(i + rowWidth + 1) * (tx + tz - 1) + topRight * (1 - tz) + bottomLeft * (1 - tx);
  }
  return { group, height };
}

export function makeAlpineScenery(
  course: RaceCourse, assets: AlpineAssets, detail: Detail, shadows: boolean,
  height: (x: number, z: number) => number,
) {
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const zoned = !!course.environments;
  const scatter = (key: Parameters<typeof blendScatter>[1], name: string, parts: readonly SceneryPart[],
    spacing: number, seed: number, cast: boolean,
    place: (s: number, rng: () => number, add: (lat: number, size: number, yaw: number, width?: number) => void) => void) => {
    const rng = mulberry32(seed);
    const population = mulberry32(seed + 101);
    const chunks = new Map<number, { matrices: THREE.Matrix4[]; colors: THREE.Color[] }>();
    for (let s = 11; s < course.length - 4; s += zoned ? spacing * ZONE_SCATTER_STEP : spacing) {
      const chunk = Math.floor(s / chunkLength);
      const zone = course.environmentAt(s);
      const art = zone ? blendScatter(zone, key) : undefined;
      if (art && population() >= art.density * ZONE_SCATTER_STEP) continue;
      place(s, rng, (lat, size, yaw, width = 1) => {
        size *= art?.scale ?? 1;
        dummy.position.copy(course.worldPosition(s, lat));
        dummy.position.y = height(dummy.position.x, dummy.position.z) - 0.07;
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(size * width, size, size * width);
        dummy.updateMatrix();
        let batch = chunks.get(chunk);
        if (!batch) chunks.set(chunk, batch = { matrices: [], colors: [] });
        batch.matrices.push(dummy.matrix.clone());
        if (art) batch.colors.push(new THREE.Color(art.a.tint).lerp(new THREE.Color(art.b.tint), art.weight));
      });
    }
    for (const { matrices, colors } of chunks.values()) {
      for (const part of parts) {
        const mesh = makeInstances(part.geometry, part.material, matrices, shadows && cast, shadows);
        mesh.name = name;
        colors.forEach((color, index) => mesh.setColorAt(index, color));
        group.add(mesh);
      }
    }
  };

  scatter("trees", "alpine-pines", assets.trees, detail.pineSpacing, 23, true, (s, rng, add) => {
    for (const side of [-1, 1]) {
      const grove = Math.sin(s / 63 + side * 2.2) * 0.25 + 0.6;
      if (rng() > grove) continue;
      add(side * (course.halfWidth(s) + 6 + rng() * 17), 5.5 + rng() * 6.5, rng() * Math.PI * 2, 0.65 + rng() * 0.23);
    }
  });
  scatter("rocks", "alpine-boulders", assets.rocks, detail.rockSpacing, 31, true, (s, rng, add) => {
    const side = rng() < 0.5 ? -1 : 1;
    add(side * (course.halfWidth(s) + 3.4 + rng() * 8), 0.7 + rng() * 1.55, rng() * Math.PI * 2);
  });
  scatter("bushes", "alpine-shrubs", assets.bushes, detail.bushSpacing, 41, false, (s, rng, add) => {
    const side = rng() < 0.5 ? -1 : 1;
    add(side * (course.halfWidth(s) + 3.1 + rng() * 3.4), 0.5 + rng() * 0.83, rng() * Math.PI * 2, 1.15);
    if (rng() < 0.4) add(side * (course.halfWidth(s) + 6.9 + rng() * 1.2), 0.6 + rng() * 0.7, rng() * Math.PI * 2);
  });

  if (zoned) {
    scatter("broadleaf", "countryside-trees", makeBroadleaf(), detail.pineSpacing, 47, true, (s, rng, add) => {
      const side = rng() < 0.5 ? -1 : 1;
      add(side * (course.halfWidth(s) + 7 + rng() * 15), 3.4 + rng() * 2.6, rng() * Math.PI * 2);
    });
    scatter("cactus", "desert-cacti", makeCactus(), detail.bushSpacing, 53, false, (s, rng, add) => {
      const side = rng() < 0.5 ? -1 : 1;
      add(side * (course.halfWidth(s) + 4.2 + rng() * 11), 1.2 + rng() * 1.55, rng() * Math.PI * 2);
    });
    const ridge = { geometry: assets.peak.geometry, material: assets.peak.material.clone() };
    ridge.material.fog = true;
    scatter("ridges", "zone-ridges", [ridge], 94, 71, false, (s, rng, add) => {
      for (const side of [-1, 1]) {
        add(side * (101 + rng() * 24), 25 + rng() * 13, rng() * Math.PI * 2, 2.3);
      }
    });
  }

  const signMatrices = fence.signs.map(([fraction, side]) => {
    const sample = course.sample(course.length * fraction);
    course.offsetPosition(sample, side * (course.fenceOffset(sample.s) + 0.56), -0.1, dummy.position);
    // The warning sign's front faces -X in the source file.
    dummy.rotation.set(0, Math.atan2(sample.tangent.x, sample.tangent.z) - Math.PI / 2, 0);
    dummy.scale.setScalar(1.75);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  });
  for (const { geometry, material } of assets.sign) {
    const signs = makeInstances(geometry, material, signMatrices, shadows);
    signs.name = "kenney-warning-signs";
    group.add(signs);
  }
  return group;
}

function makeBroadleaf(): SceneryPart[] {
  const trunk = new THREE.CylinderGeometry(0.052, 0.078, 0.64, 6).translate(0, 0.32, 0);
  const crowns = [
    new THREE.IcosahedronGeometry(0.35, 1).scale(1, 0.8, 0.9).translate(0, 0.75, 0),
    new THREE.IcosahedronGeometry(0.25, 0).translate(-0.21, 0.62, 0.04),
    new THREE.IcosahedronGeometry(0.24, 0).translate(0.2, 0.67, -0.09),
  ];
  return [
    { geometry: trunk, material: new THREE.MeshStandardMaterial({ color: 0xa78768, roughness: 1 }) },
    { geometry: mergeGeometries(crowns), material: new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }) },
  ];
}

function makeCactus(): SceneryPart[] {
  const parts = [new THREE.CapsuleGeometry(0.11, 0.78, 3, 7).translate(0, 0.5, 0)];
  for (const side of [-1, 1]) {
    const y = side > 0 ? 0.51 : 0.37;
    parts.push(new THREE.CapsuleGeometry(0.065, 0.15, 2, 6).rotateZ(Math.PI / 2).translate(side * 0.13, y, 0));
    parts.push(new THREE.CapsuleGeometry(0.065, 0.24, 2, 6).translate(side * 0.23, y + 0.11, 0));
  }
  return [{ geometry: mergeGeometries(parts), material: new THREE.MeshStandardMaterial({ roughness: 0.94 }) }];
}

export function makeAlpineMountains(course: RaceCourse, peak: SceneryPart) {
  const group = new THREE.Group();
  const end = course.samples[course.samples.length - 1].position;
  const rng = mulberry32(71);
  const dummy = new THREE.Object3D();
  for (const layer of [
    { offset: 310, step: 177, elevation: -27, size: 125, tint: 0xd9e7f5 },
    { offset: 176, step: 138, elevation: -25, size: 83, tint: 0xb9cdd5 },
  ]) {
    const matrices: THREE.Matrix4[] = [];
    const place = (x: number, z: number) => {
      const elevation = THREE.MathUtils.lerp(course.samples[0].position.y, end.y, THREE.MathUtils.clamp(z / end.z, 0, 1));
      const size = layer.size * (0.88 + rng() * 0.43);
      dummy.position.set(x, elevation + layer.elevation, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(size * (2.2 + rng() * 0.78), size, size * 1.5);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    };
    for (let z = -110; z < end.z + 430; z += layer.step) {
      place(-layer.offset - rng() * 20, z + rng() * 45);
      place(layer.offset + rng() * 20, z + layer.step / 2 + rng() * 45);
    }
    for (let x = -165; x <= 165; x += 110) place(x, end.z + layer.offset + 45 + rng() * 54);
    const ridge = makeInstances(peak.geometry, peak.material, matrices, false);
    const tint = new THREE.Color(layer.tint);
    matrices.forEach((_, index) => ridge.setColorAt(index, tint));
    ridge.name = "alpine-ridge";
    group.add(ridge);
  }
  return group;
}

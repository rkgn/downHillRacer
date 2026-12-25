import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ALPINE_ART, FENCE_POST_WIDTH } from "../config/rendering";
import type { RaceCourse, TrackSample } from "../race/course";
import type { AlpineAssets } from "./alpineAssets";

const { road, fence, chunkLength } = ALPINE_ART;

type RibbonPoint = { lat: number; getY: (position: THREE.Vector3) => number; color?: THREE.Color };
const deckY = (position: THREE.Vector3) => position.y + road.height;
const paintY = (position: THREE.Vector3) => deckY(position) + 0.027;

function ribbon(
  course: RaceCourse,
  runs: readonly { start: number; end: number; profile: readonly RibbonPoint[] }[],
) {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const appendRow = (sample: TrackSample, profile: readonly RibbonPoint[]) => {
    for (const { lat, getY, color } of profile) {
      point.copy(sample.position).addScaledVector(sample.normal, lat);
      vertices.push(point.x, getY(point), point.z);
      uvs.push((lat + course.definition.roadHalf) / road.textureMetres, sample.s / road.textureMetres);
      if (color) colors.push(color.r, color.g, color.b);
    }
  };
  for (const { start, end, profile } of runs) {
    const width = profile.length;
    let row = vertices.length / 3;
    appendRow(course.sample(start), profile);
    const append = (sample: TrackSample) => {
      appendRow(sample, profile);
      for (let col = 0; col < width - 1; col++) {
        const a = row + col;
        indices.push(a, a + width, a + 1, a + 1, a + width, a + width + 1);
      }
      row += width;
    };
    for (let i = Math.floor(start / course.definition.sampleStep) + 1; course.samples[i]?.s < end; i++) {
      append(course.samples[i]);
    }
    append(course.sample(end));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (colors.length) geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function makeAlpineRoad(
  course: RaceCourse, assets: AlpineAssets, shadows: boolean, terrainHeight: (x: number, z: number) => number,
) {
  const group = new THREE.Group();
  const half = course.definition.roadHalf;
  const wholeCourse = { start: 0, end: course.length };
  const deck = new THREE.Mesh(ribbon(course, [{
    ...wholeCourse, profile: [{ lat: -half, getY: deckY }, { lat: half, getY: deckY }],
  }]), new THREE.MeshStandardMaterial({
    map: assets.colorMap, roughnessMap: assets.roughnessMap,
    color: road.asphaltColor, roughness: assets.roughnessMap ? 1 : 0.88,
  }));
  deck.name = "road";
  deck.receiveShadow = shadows;
  deck.renderOrder = 1;
  group.add(deck);

  const gravel = new THREE.Color(road.shoulderInner);
  const earth = new THREE.Color(road.shoulderOuter);
  const shoulder = new THREE.Mesh(ribbon(course, [-1, 1].map((side) => {
    const profile = [
      { lat: side * half, getY: deckY, color: gravel },
      { lat: side * (half + road.shoulderFlatWidth), getY: (p: THREE.Vector3) => p.y - 0.09, color: gravel },
      { lat: side * (half + road.shoulderWidth), getY: (p: THREE.Vector3) => Math.min(p.y - 0.45, terrainHeight(p.x, p.z) - 0.06), color: earth },
    ];
    return { ...wholeCourse, profile: side < 0 ? profile.reverse() : profile };
  })), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.98,
  }));
  shoulder.name = "gravel-shoulders";
  shoulder.receiveShadow = shadows;
  group.add(shoulder);

  const stripe = (center: number, width: number) => [
    { lat: center - width / 2, getY: paintY }, { lat: center + width / 2, getY: paintY },
  ];
  const paintRuns = [-1, 1].map(side => ({ ...wholeCourse, profile: stripe(side * (half - road.edgeInset), road.edgeWidth) }));
  const center = stripe(0, road.dashWidth);
  for (let start = 6; start + road.dash < course.finishS - 0.5; start += road.dash + road.dashGap) {
    const end = start + road.dash;
    if (end < course.rampStart || start > course.rampEnd) paintRuns.push({ start, end, profile: center });
  }
  const markings = new THREE.Mesh(ribbon(course, paintRuns),
    new THREE.MeshStandardMaterial({
      color: road.paint, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3,
    }));
  markings.name = "road-markings";
  markings.receiveShadow = shadows;
  markings.renderOrder = 2;
  group.add(markings);
  return group;
}

export function makeAlpineFences(course: RaceCourse, assets: AlpineAssets, shadows: boolean) {
  const group = new THREE.Group();
  const postGeo = new THREE.BoxGeometry(FENCE_POST_WIDTH, 1.15, FENCE_POST_WIDTH);
  const railGeo = new THREE.BoxGeometry(0.095, 0.12, fence.spacing - 0.05);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x674830, roughness: 0.91 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x976b45, roughness: 0.82 });
  const steelPostGeo = new THREE.BoxGeometry(FENCE_POST_WIDTH, 0.79, FENCE_POST_WIDTH);
  const steelPostMat = new THREE.MeshStandardMaterial({ color: 0x616e73, roughness: 0.82 });
  const offset = course.definition.fenceOffset;
  const dummy = new THREE.Object3D();
  const postChunks = new Map<number, THREE.Matrix4[]>();
  const railChunks = new Map<number, THREE.Matrix4[]>();
  const steelPosts = new Map<number, THREE.Matrix4[]>();
  const steelChunks = new Map<number, THREE.BufferGeometry[]>();
  const add = <T>(chunks: Map<number, T[]>, chunk: number, item: T) => {
    const bucket = chunks.get(chunk);
    if (bucket) bucket.push(item);
    else chunks.set(chunk, [item]);
  };

  for (let i = 0; i * fence.spacing < course.length; i++) {
    const s = i * fence.spacing;
    const chunk = Math.floor(s / chunkLength);
    const end = s + fence.railLength;
    const isRailStart = i % Math.round(fence.railLength / fence.spacing) === 0;
    if (isRailStart && fence.railRanges.some(([a, b]) => s >= a * course.length && end <= b * course.length)) {
      // Reuse the bridge rail profile at the existing fence offset. The road, deck and piers from the kit are left out.
      const geometry = assets.guardrail.geometry.clone();
      const vertex = geometry.getAttribute("position");
      for (let j = 0; j < vertex.count; j++) {
        const localZ = vertex.getZ(j);
        const lat = -Math.sign(localZ) * (offset + (Math.abs(localZ) - 1.96) * 1.8);
        const p = course.worldPosition(s + vertex.getX(j) * fence.railLength / 8, lat, 0.37 + (vertex.getY(j) - 1) * 0.48);
        vertex.setXYZ(j, p.x, p.y, p.z);
      }
      geometry.computeVertexNormals();
      add(steelChunks, chunk, geometry);
      for (let postS = s; postS < end; postS += fence.spacing) {
        const sample = course.sample(postS);
        for (const side of [-1, 1]) {
          dummy.position.copy(sample.position).addScaledVector(sample.normal, side * offset);
          dummy.position.y += 0.39;
          dummy.rotation.set(0, Math.atan2(sample.tangent.x, sample.tangent.z), 0);
          dummy.updateMatrix();
          add(steelPosts, chunk, dummy.matrix.clone());
        }
      }
      i += Math.round(fence.railLength / fence.spacing) - 1;
      continue;
    }
    const sample = course.sample(s);
    for (const side of [-1, 1]) {
      dummy.position.copy(sample.position).addScaledVector(sample.normal, side * offset);
      dummy.rotation.set(0, Math.atan2(sample.tangent.x, sample.tangent.z), 0);
      dummy.position.y += 0.43;
      dummy.updateMatrix();
      add(postChunks, chunk, dummy.matrix.clone());
      const next = course.worldPosition(Math.min(course.length, s + fence.spacing), side * offset);
      const start = course.worldPosition(s, side * offset);
      const direction = next.clone().sub(start);
      dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.clone().normalize());
      for (const y of [0.34, 0.70]) {
        dummy.position.copy(start).lerp(next, 0.5);
        dummy.position.y += y;
        dummy.updateMatrix();
        add(railChunks, chunk, dummy.matrix.clone());
      }
    }
  }

  for (const matrices of postChunks.values()) group.add(makeInstances(postGeo, postMat, matrices, shadows));
  for (const matrices of railChunks.values()) group.add(makeInstances(railGeo, railMat, matrices, false, shadows));
  for (const matrices of steelPosts.values()) group.add(makeInstances(steelPostGeo, steelPostMat, matrices, shadows));
  for (const geometries of steelChunks.values()) {
    const rail = new THREE.Mesh(mergeGeometries(geometries), assets.guardrail.material);
    rail.name = "imported-bridge-rail";
    rail.castShadow = rail.receiveShadow = shadows;
    group.add(rail);
  }
  return group;
}

export function makeInstances(
  geometry: THREE.BufferGeometry, material: THREE.Material, matrices: readonly THREE.Matrix4[],
  castShadow: boolean, receiveShadow = castShadow,
) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.computeBoundingSphere();
  return mesh;
}

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ALPINE_ART, FENCE_POST_WIDTH } from "../config/rendering";
import type { RaceCourse, TrackSample } from "../race/course";
import type { RoadSurfaceId } from "../race/road";
import type { AlpineAssets } from "./alpineAssets";

const { road, fence, chunkLength } = ALPINE_ART;

type RibbonPoint = { lat: number; edge?: number; getY: (position: THREE.Vector3) => number; color?: THREE.Color };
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
    for (const { lat: offset, edge = 0, getY, color } of profile) {
      const lat = offset + edge * sample.halfWidth;
      course.offsetPosition(sample, lat, 0, point);
      vertices.push(point.x, getY(point), point.z);
      uvs.push((lat + sample.halfWidth) / road.textureMetres, sample.s / road.textureMetres);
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
    for (let i = course.sampleIndex(start) + 1; course.samples[i]?.s < end; i++) {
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
  const wholeCourse = { start: 0, end: course.length };
  const deckProfile = [{ lat: 0, edge: -1, getY: deckY }, { lat: 0, edge: 1, getY: deckY }];
  const materials = new Map<RoadSurfaceId, THREE.MeshStandardMaterial>();
  const materialFor = (id: RoadSurfaceId) => {
    let material = materials.get(id);
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        map: assets.colorMap, roughnessMap: assets.roughnessMap,
        color: id === "highway-asphalt" ? 0x919da9 : road.asphaltColor,
        roughness: assets.roughnessMap ? 1 : 0.88,
      });
      materials.set(id, material);
    }
    return material;
  };
  const geometry = ribbon(course, [{ ...wholeCourse, profile: deckProfile }]);
  const surfaceIds = [...new Set(course.sections.map(section => section.surface))];
  const procedural = new THREE.Mesh(geometry, surfaceIds.length ? surfaceIds.map(materialFor) : materialFor("alpine-asphalt"));
  procedural.receiveShadow = shadows;
  procedural.renderOrder = 1;
  const deck = course.sections.length ? new THREE.Group().add(procedural) : procedural;
  deck.name = "road";
  for (const section of course.sections) {
    if (!section.asset?.replacesDeck) {
      const start = course.sampleIndex(section.start);
      const end = section.end === course.length ? course.samples.length - 1 : course.sampleIndex(section.end);
      geometry.addGroup(start * 6, (end - start) * 6, surfaceIds.indexOf(section.surface));
    }
    if (section.asset) deck.add(makeImportedRoad(course, section, assets, shadows, materialFor(section.surface)));
  }
  group.add(deck);

  const gravel = new THREE.Color(road.shoulderInner);
  const earth = new THREE.Color(road.shoulderOuter);
  const shoulder = new THREE.Mesh(ribbon(course, [-1, 1].map((side) => {
    const profile = [
      { edge: side, lat: 0, getY: deckY, color: gravel },
      { edge: side, lat: side * road.shoulderFlatWidth, getY: (p: THREE.Vector3) => p.y - 0.09, color: gravel },
      { edge: side, lat: side * road.shoulderWidth, getY: (p: THREE.Vector3) => Math.min(p.y - 0.45, terrainHeight(p.x, p.z) - 0.06), color: earth },
    ];
    return { ...wholeCourse, profile: side < 0 ? profile.reverse() : profile };
  })), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.98,
  }));
  shoulder.name = "gravel-shoulders";
  shoulder.receiveShadow = shadows;
  group.add(shoulder);

  const stripe = (center: number, width: number, edge = 0) => [
    { lat: center - width / 2, edge, getY: paintY }, { lat: center + width / 2, edge, getY: paintY },
  ];
  const paintRuns = [-1, 1].map(side => ({ ...wholeCourse, profile: stripe(-side * road.edgeInset, road.edgeWidth, side) }));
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

function makeImportedRoad(
  course: RaceCourse, section: RaceCourse["sections"][number], assets: AlpineAssets, shadows: boolean,
  surface: THREE.Material,
) {
  const asset = section.asset!;
  const scene = assets.roadModels.get(asset.url)!;
  scene.updateMatrixWorld(true);
  const rotation = new THREE.Matrix4().makeRotationY(asset.yaw ?? 0);
  const group = new THREE.Group();
  group.name = section.id;
  const count = Math.ceil((section.end - section.start) / asset.tileLength);
  const stride = (section.end - section.start) / count;
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const source = object.geometry.clone().applyMatrix4(object.matrixWorld).applyMatrix4(rotation);
    const vertex = new THREE.Vector3();
    const geometries: THREE.BufferGeometry[] = [];
    for (let tile = 0; tile < count; tile++) {
      const geometry = source.clone();
      const position = geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        const s = section.start + (tile + THREE.MathUtils.clamp(vertex.z / asset.sourceLength, 0, 1)) * stride;
        // Fence kits reference the road-facing edge. Keep their thickness in metres as the road widens.
        const lat = asset.anchor === "fence"
          ? Math.sign(vertex.x) * (course.fenceInnerEdge(s) + Math.abs(vertex.x) - asset.sourceHalfWidth)
          : vertex.x * course.halfWidth(s) / asset.sourceHalfWidth;
        const point = course.worldPosition(s, lat,
          vertex.y - (asset.baseY ?? 0) + road.height);
        position.setXYZ(i, point.x, point.y, point.z);
      }
      geometry.computeVertexNormals();
      geometries.push(geometry);
    }
    const merged = mergeGeometries(geometries);
    const material = asset.replacesDeck ? surface : object.material;
    if (Array.isArray(material)) {
      const size = source.index?.count ?? source.getAttribute("position").count;
      for (let tile = 0; tile < count; tile++) {
        for (const { start, count, materialIndex } of source.groups) merged.addGroup(tile * size + start, count, materialIndex);
      }
    }
    const mesh = new THREE.Mesh(merged, material);
    mesh.receiveShadow = shadows;
    mesh.castShadow = shadows && !asset.replacesDeck;
    mesh.renderOrder = 1;
    group.add(mesh);
    source.dispose();
    for (const geometry of geometries) geometry.dispose();
  });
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
    if (!course.sections.length && isRailStart && fence.railRanges.some(([a, b]) => s >= a * course.length && end <= b * course.length)) {
      // Reuse the bridge rail profile at the existing fence offset. The road, deck and piers from the kit are left out.
      const geometry = assets.guardrail.geometry.clone();
      const vertex = geometry.getAttribute("position");
      for (let j = 0; j < vertex.count; j++) {
        const localZ = vertex.getZ(j);
        const lat = -Math.sign(localZ) * (course.fenceOffset(s) + (Math.abs(localZ) - 1.96) * 1.8);
        const p = course.worldPosition(s + vertex.getX(j) * fence.railLength / 8, lat, 0.37 + (vertex.getY(j) - 1) * 0.48);
        vertex.setXYZ(j, p.x, p.y, p.z);
      }
      geometry.computeVertexNormals();
      add(steelChunks, chunk, geometry);
      for (let postS = s; postS < end; postS += fence.spacing) {
        const sample = course.sample(postS);
        for (const side of [-1, 1]) {
          course.offsetPosition(sample, side * course.fenceOffset(postS), 0.39, dummy.position);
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
      course.offsetPosition(sample, side * course.fenceOffset(s), 0.43, dummy.position);
      dummy.rotation.set(0, Math.atan2(sample.tangent.x, sample.tangent.z), 0);
      dummy.updateMatrix();
      add(postChunks, chunk, dummy.matrix.clone());
      const nextS = Math.min(course.length, s + fence.spacing);
      const section = course.sectionAt(s);
      const railEnd = Math.min(section?.end ?? nextS, nextS);
      const appendRails = (from: number, to: number) => {
        const start = course.worldPosition(from, side * course.fenceOffset(from));
        const next = course.worldPosition(to, side * course.fenceOffset(to));
        const direction = next.clone().sub(start);
        dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.clone().normalize());
        if (course.sections.length) dummy.scale.z = direction.length() / fence.spacing;
        for (const y of [0.34, 0.70]) {
          dummy.position.copy(start).lerp(next, 0.5);
          dummy.position.y += y;
          dummy.updateMatrix();
          add(railChunks, chunk, dummy.matrix.clone());
        }
        dummy.scale.z = 1;
      };
      const appendFenceSpan = (from: number, to: number) => {
        // Short chords keep sectioned wooden rails behind the shared post face on bends.
        let start = from;
        if (section) {
          for (let j = course.sampleIndex(from) + 1; course.samples[j]?.s < to; j++) {
            const end = course.samples[j].s;
            appendRails(start, end);
            start = end;
          }
        }
        if (start < to) appendRails(start, to);
      };
      if (section?.asset?.anchor !== "fence") appendFenceSpan(s, railEnd);
      if (railEnd < nextS && course.sectionAt(railEnd)?.asset?.anchor !== "fence") {
        appendFenceSpan(railEnd, nextS);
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

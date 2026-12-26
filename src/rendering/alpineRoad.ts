import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ALPINE_ART, FENCE_POST_WIDTH, ROAD_BOUNDARIES } from "../config/rendering";
import type { RaceCourse, TrackSample } from "../race/course";
import type { RoadSurfaceId } from "../race/road";
import type { AlpineAssets } from "./alpineAssets";
import { lerp } from "../shared/math";
import { ROAD_SURFACES, type EnvironmentBlend } from "../content/environments";

const { road, fence, chunkLength } = ALPINE_ART;

type RibbonPoint = { lat: number; edge?: number; getY: (position: THREE.Vector3, snow: number) => number; color?: THREE.Color;
  zoneColor?: (profile: EnvironmentBlend["from"], target: THREE.Color) => THREE.Color };
const deckY = (position: THREE.Vector3) => position.y + road.height;
const paintY = (position: THREE.Vector3) => deckY(position) + 0.027;

function ribbon(
  course: RaceCourse,
  runs: readonly { start: number; end: number; profile: readonly RibbonPoint[] }[],
  roadRoughness = false,
) {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const roughness: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const tint = new THREE.Color();
  const otherTint = new THREE.Color();
  const appendRow = (sample: TrackSample, profile: readonly RibbonPoint[]) => {
    const blend = course.environmentAt(sample.s);
    const snow = blend ? lerp(blend.from.terrain.snowbank, blend.to.terrain.snowbank, blend.mix)
      * (1 + 0.13 * Math.sin(sample.s * 0.43) + 0.08 * Math.cos(sample.s * 0.77)) : 0;
    for (const { lat: offset, edge = 0, getY, color, zoneColor } of profile) {
      const lat = offset + edge * sample.halfWidth;
      course.offsetPosition(sample, lat, 0, point);
      vertices.push(point.x, getY(point, snow), point.z);
      uvs.push((lat + sample.halfWidth) / road.textureMetres, sample.s / road.textureMetres);
      const rowColor = blend && zoneColor
        ? zoneColor(blend.from, tint).lerp(zoneColor(blend.to, otherTint), blend.mix) : color;
      if (rowColor) colors.push(rowColor.r, rowColor.g, rowColor.b);
      if (roadRoughness && blend) roughness.push(lerp(blend.from.road.roughness, blend.to.road.roughness, blend.mix));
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
  if (roughness.length) geo.setAttribute("zoneRoughness", new THREE.Float32BufferAttribute(roughness, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function useZoneRoughness(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = shader => {
    shader.vertexShader = "attribute float zoneRoughness;\nvarying float vZoneRoughness;\n"
      + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvZoneRoughness = zoneRoughness;");
    shader.fragmentShader = "varying float vZoneRoughness;\n" + shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= vZoneRoughness;",
    );
  };
}

function surfaceMaterial(id: RoadSurfaceId, assets: AlpineAssets, zoned: boolean) {
  const style = ROAD_SURFACES[id];
  const asphalt = style.finish === "asphalt";
  const material = new THREE.MeshStandardMaterial({
    color: style.color, vertexColors: zoned,
    map: asphalt ? assets.colorMap : null, roughnessMap: asphalt ? assets.roughnessMap : null,
    roughness: asphalt && assets.roughnessMap ? 1 : style.roughness,
  });
  material.name = id;
  if (zoned) useZoneRoughness(material);
  if (style.finish === "asphalt") return material;

  // Use deck UVs for fine mineral grains and broad wear. Fade subpixel detail
  // into the base colour down the road to avoid sparkling at racing speed.
  const prepare = material.onBeforeCompile.bind(material);
  material.customProgramCacheKey = () => id + (zoned ? "-zoned" : "");
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer);
    shader.vertexShader = "varying vec2 vRoad;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>
       vRoad = uv * ${road.textureMetres.toFixed(1)};`);
    shader.fragmentShader = "varying vec2 vRoad;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec2 cell = floor(vRoad * ${style.scale.toFixed(1)});
      vec3 seed = fract(cell.xyx * vec3(0.1031, 0.11369, 0.13787));
      seed += dot(seed, seed.yzx + 19.19);
      float grain = fract((seed.x + seed.y) * seed.z) - 0.5;
      float footprint = length(fwidth(vRoad));
      float finishTone = grain * ${style.grain} * (1.0 - smoothstep(0.025, 0.11, footprint));
      ${style.finish === "slab" ? `
        float joint = abs(mod(vRoad.y + 2.5, 5.0) - 2.5);
        finishTone -= 0.27 * (1.0 - smoothstep(0.008, 0.03 + footprint, joint)) / (1.0 + 12.0 * footprint);
      ` : `
        float drift = sin(vRoad.y * 0.32) * 0.095 + sin(vRoad.y * 0.83) * 0.035;
        float rut = abs(mod(vRoad.x + drift, 1.65) - 0.825);
        finishTone -= ${style.tracks} * (1.0 - smoothstep(0.05, 0.36, rut));
        finishTone += 0.038 * sin(vRoad.x * 5.1 + drift * 4.0) * cos(vRoad.y * 0.74);
      `}
      ${style.finish === "wind" ? `
        finishTone += 0.055 * sin(vRoad.y * 11.0 + sin(vRoad.x * 2.3) + vRoad.x * 3.0)
          * (1.0 - smoothstep(0.06, 0.21, footprint));` : ""}
      diffuseColor.rgb *= 1.0 + finishTone;
    `);
  };
  return material;
}

export function makeAlpineRoad(
  course: RaceCourse, assets: AlpineAssets, shadows: boolean, terrainHeight: (x: number, z: number) => number,
) {
  const group = new THREE.Group();
  const wholeCourse = { start: 0, end: course.length };
  const roadTint: NonNullable<RibbonPoint["zoneColor"]> = (profile, target) => target.setHex(profile.road.tint);
  const deckProfile = [-1, 1].map(edge => ({ lat: 0, edge, getY: deckY, zoneColor: roadTint }));
  const materials = new Map<RoadSurfaceId, THREE.MeshStandardMaterial>();
  const deckMaterial = (id: RoadSurfaceId) => {
    let material = materials.get(id);
    if (!material) {
      material = surfaceMaterial(id, assets, !!course.environments);
      materials.set(id, material);
    }
    return material;
  };
  const geometry = course.gaps.length ? undefined : ribbon(course, [{ ...wholeCourse, profile: deckProfile }], true);
  const surfaceIds = [...new Set(course.sections.map(section => section.surface))];
  const procedural = geometry
    ? new THREE.Mesh(geometry, surfaceIds.length ? surfaceIds.map(deckMaterial) : deckMaterial("alpine-asphalt")) : undefined;
  if (procedural) {
    procedural.receiveShadow = shadows;
    procedural.renderOrder = 1;
  }
  const deck = !course.sections.length && procedural ? procedural : new THREE.Group();
  if (procedural && deck !== procedural) deck.add(procedural);
  deck.name = "road";
  for (const section of course.sections) {
    if (!section.asset?.replacesDeck && geometry) {
      const start = course.sampleIndex(section.start);
      const end = section.end === course.length ? course.samples.length - 1 : course.sampleIndex(section.end);
      geometry.addGroup(start * 6, (end - start) * 6, surfaceIds.indexOf(section.surface));
    } else if (!section.asset?.replacesDeck) {
      const strip = new THREE.Mesh(ribbon(course, [{ ...section, profile: deckProfile }], true), deckMaterial(section.surface));
      strip.receiveShadow = shadows;
      strip.renderOrder = 1;
      deck.add(strip);
    }
    if (section.asset) deck.add(makeImportedRoad(course, section, assets, shadows, deckMaterial(section.surface)));
  }
  group.add(deck);

  const gravel = new THREE.Color(road.shoulderInner);
  const earth = new THREE.Color(road.shoulderOuter);
  const verge: NonNullable<RibbonPoint["zoneColor"]> = (profile, target) => target.setHex(profile.terrain.verge);
  const roadRuns = course.gaps.length ? course.layout!.spans : [wholeCourse];
  const shoulder = new THREE.Mesh(ribbon(course, [-1, 1].flatMap((side) => {
    const profile = [
      { edge: side, lat: 0, getY: deckY, color: gravel, zoneColor: verge },
      { edge: side, lat: side * road.shoulderFlatWidth, getY: (p: THREE.Vector3, snow: number) => p.y - 0.09 + snow * 0.7, color: gravel, zoneColor: verge },
      ...(course.environments ? [{ edge: side, lat: side * 1.55, getY: (p: THREE.Vector3, snow: number) => p.y - 0.23 + snow * 1.3, zoneColor: verge }] : []),
      { edge: side, lat: side * road.shoulderWidth, getY: (p: THREE.Vector3) => Math.min(p.y - 0.45, terrainHeight(p.x, p.z) - 0.06), color: earth, zoneColor: verge },
    ];
    if (side < 0) profile.reverse();
    return roadRuns.map(run => ({ ...run, profile }));
  })), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.98,
  }));
  shoulder.name = "gravel-shoulders";
  shoulder.receiveShadow = shadows;
  group.add(shoulder);
  if (course.gaps.length) {
    const positions: number[] = [];
    for (const gap of course.gaps) for (const edge of [gap.takeoff, gap.destination]) {
      const left = course.offsetPosition(edge, -edge.halfWidth, 0.06);
      const right = course.offsetPosition(edge, edge.halfWidth, 0.06);
      const base = (p: THREE.Vector3) => p.clone().setY(Math.min(p.y - 0.12, terrainHeight(p.x, p.z) - 0.08));
      const lowerLeft = base(left), lowerRight = base(right);
      for (const p of [left, lowerLeft, right, right, lowerLeft, lowerRight]) positions.push(p.x, p.y, p.z);
    }
    const cap = new THREE.BufferGeometry();
    cap.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    cap.computeVertexNormals();
    const faces = new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ color: earth, roughness: 1, side: THREE.DoubleSide }));
    faces.name = "stage-end-faces";
    faces.receiveShadow = shadows;
    group.add(faces);
  }

  const stripe = (center: number, width: number, edge = 0) => [
    { lat: center - width / 2, edge, getY: paintY }, { lat: center + width / 2, edge, getY: paintY },
  ];
  const painted = course.sections.length ? course.sections.filter(section => ROAD_SURFACES[section.surface].paint) : [wholeCourse];
  const paintRuns = painted.flatMap(({ start, end }) => [-1, 1].map(side => ({
    start, end, profile: stripe(-side * road.edgeInset, road.edgeWidth, side),
  })));
  const center = stripe(0, road.dashWidth);
  for (let start = 6; start + road.dash < course.finishS - 0.5; start += road.dash + road.dashGap) {
    const end = start + road.dash;
    if (!course.ramps.some(ramp => end >= ramp.start && start <= ramp.end)
      && painted.some(span => start >= span.start && end <= span.end)) paintRuns.push({ start, end, profile: center });
  }
  if (!paintRuns.length) return group;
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
  const zoned = course.environments && asset.replacesDeck;
  const tint = new THREE.Color();
  const otherTint = new THREE.Color();
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const source = object.geometry.clone().applyMatrix4(object.matrixWorld).applyMatrix4(rotation);
    const vertex = new THREE.Vector3();
    const geometries: THREE.BufferGeometry[] = [];
    for (let tile = 0; tile < count; tile++) {
      const geometry = source.clone();
      const position = geometry.getAttribute("position");
      const colors = [];
      const roughness = [];
      for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        const s = section.start + (tile + THREE.MathUtils.clamp(vertex.z / asset.sourceLength, 0, 1)) * stride;
        // Fence kits reference the road-facing edge. Keep their thickness in metres as the road widens.
        const height = vertex.y - (asset.baseY ?? 0) + road.height;
        const side = Math.sign(vertex.x);
        const point = asset.anchor === "fence"
          ? course.fencePoint(s, side).addScaledVector(course.sample(s).normal, side * (Math.abs(vertex.x) - asset.sourceHalfWidth))
          : course.worldPosition(s, vertex.x * course.halfWidth(s) / asset.sourceHalfWidth);
        point.y += height;
        position.setXYZ(i, point.x, point.y, point.z);
        const blend = zoned ? course.environmentAt(s) : undefined;
        if (blend) {
          const { from, to, mix } = blend;
          tint.setHex(from.road.tint).lerp(otherTint.setHex(to.road.tint), mix);
          colors.push(tint.r, tint.g, tint.b);
          roughness.push(lerp(from.road.roughness, to.road.roughness, mix));
        }
      }
      if (zoned) {
        geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geometry.setAttribute("zoneRoughness", new THREE.Float32BufferAttribute(roughness, 1));
      }
      geometry.computeVertexNormals();
      geometries.push(geometry);
    }
    const merged = mergeGeometries(geometries);
    const material = asset.replacesDeck ? surface
      : Array.isArray(object.material) ? object.material.map(material => material.clone()) : object.material.clone();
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
  const postMat = new THREE.MeshStandardMaterial({ color: 0x674830, roughness: 0.91,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x976b45, roughness: 0.82 });
  const steelPostMat = new THREE.MeshStandardMaterial({ color: 0x616e73, roughness: 0.82,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const batches = new Map<THREE.MeshStandardMaterial, Map<number, number[]>>();
  const boundaryMaterials = Object.fromEntries(Object.entries(ROAD_BOUNDARIES).map(([id, style]) =>
    [id, new THREE.MeshStandardMaterial({ color: style.color, roughness: style.roughness, metalness: id === "metal" ? 0.45 : 0 })]));
  // Extrude outwards from the shared face. Cross sections meet at identical
  // vertices even on a changing bank, unlike independently oriented boxes.
  const span = (s: number, end: number, side: number, y: number, height: number, width: number,
    mat: THREE.MeshStandardMaterial, variation = 0, mound = false) => {
    let chunks = batches.get(mat);
    if (!chunks) batches.set(mat, chunks = new Map());
    const chunk = Math.floor(s / chunkLength);
    let vertices = chunks.get(chunk);
    if (!vertices) chunks.set(chunk, vertices = []);
    for (const at of [s, end]) {
      const p = course.fencePoint(at, side);
      const outer = p.clone().addScaledVector(course.sample(at).normal, width * side);
      const crest = p.y + y + height + variation * (Math.sin(at * 2.3) * 0.62 + Math.cos(at * 0.87) * 0.38);
      const a = side > 0 ? p : outer, b = side > 0 ? outer : p;
      const topA = mound && side < 0 ? p.y - 0.48 : crest;
      const topB = mound && side > 0 ? p.y - 0.48 : crest;
      vertices.push(a.x, p.y + y, a.z, b.x, p.y + y, b.z,
        b.x, topB, b.z, a.x, topA, a.z);
    }
  };
  const steelChunks = new Map<number, THREE.BufferGeometry[]>();
  for (const s of course.guardrailStarts) {
    const geometry = assets.guardrail.geometry.clone();
    const vertex = geometry.getAttribute("position");
    for (let j = 0; j < vertex.count; j++) {
      const station = s + vertex.getX(j) * fence.railLength / fence.sourceLength;
      const localZ = vertex.getZ(j), side = -Math.sign(localZ);
      const p = course.fencePoint(station, side)
        .addScaledVector(course.sample(station).normal, side * (Math.abs(localZ) - fence.sourceHalfWidth) * 1.8);
      vertex.setXYZ(j, p.x, p.y + 0.37 + (vertex.getY(j) - 1) * 0.48, p.z);
    }
    geometry.computeVertexNormals();
    const chunk = Math.floor(s / chunkLength);
    if (!steelChunks.has(chunk)) steelChunks.set(chunk, []);
    steelChunks.get(chunk)!.push(geometry);
  }
  for (let i = 0; i < course.fenceRows.length - 1; i++) {
    const { s, kit } = course.fenceRows[i];
    const end = course.fenceRows[i + 1].s;
    if (course.gapAt((s + end) / 2)) continue;
    for (const side of [-1, 1]) {
      const kind = course.boundaryAt((s + end) / 2, side);
      if (!kit) {
        if (kind === "invisible") continue;
        if (kind === "timber") {
          for (const y of [0.28, 0.64]) span(s, end, side, y, 0.12, 0.095, railMat);
        } else if (kind === "metal") {
          const { height, width } = ROAD_BOUNDARIES.metal;
          span(s, end, side, 0.61, height, width, boundaryMaterials.metal);
        } else {
          const style = ROAD_BOUNDARIES[kind];
          span(s, end, side, -0.57, style.height + 0.57, style.width, boundaryMaterials[kind],
            style.variation, kind !== "stone");
          continue;
        }
      }
      // Split posts at face vertices too, so a square post cannot cut a taper.
      for (let j = Math.ceil((s - FENCE_POST_WIDTH / 2) / fence.spacing); j * fence.spacing < end + FENCE_POST_WIDTH / 2; j++) {
        const start = Math.max(s, j * fence.spacing - FENCE_POST_WIDTH / 2);
        const stop = Math.min(end, j * fence.spacing + FENCE_POST_WIDTH / 2);
        if (stop > start) {
          const steel = kit || kind === "metal";
          span(start, stop, side, -0.145, steel ? 0.94 : 1.15, FENCE_POST_WIDTH, steel ? steelPostMat : postMat);
        }
      }
    }
  }
  for (const [mat, chunks] of batches) {
    for (const positions of chunks.values()) {
      const geometry = new THREE.BufferGeometry();
      const indices: number[] = [];
      for (let i = 0; i < positions.length / 3; i += 8) {
        for (let j = 0; j < 4; j++) {
          const a = i + j, b = i + (j + 1) % 4;
          indices.push(a, b, a + 4, b, b + 4, a + 4);
        }
        if (mat !== railMat) indices.push(i, i + 2, i + 1, i, i + 3, i + 2,
          i + 4, i + 5, i + 6, i + 4, i + 6, i + 7);
      }
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      mat.flatShading = true;
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.castShadow = shadows && mat !== railMat;
      mesh.receiveShadow = shadows;
      group.add(mesh);
    }
  }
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

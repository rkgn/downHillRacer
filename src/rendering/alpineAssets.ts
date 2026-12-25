import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadGltf } from "./assets";
import asphaltColor from "../assets/alpine/asphalt-color.jpg?url";
import asphaltRoughness from "../assets/alpine/asphalt-roughness.jpg?url";
import pine from "../assets/alpine/pine.glb?url";
import boulder from "../assets/alpine/boulder.glb?url";
import shrub from "../assets/alpine/shrub.glb?url";
import mountain from "../assets/alpine/mountain.glb?url";
import bridgeRail from "../assets/alpine/bridge-rail.glb?url";
import warningSign from "../assets/alpine/warning-sign.glb?url";

export type SceneryPart = Readonly<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }>;
const models = { pine, boulder, shrub, mountain, bridgeRail, warningSign };

export async function loadAlpineAssets(low: boolean, maxAnisotropy: number, roadUrls: readonly string[] = []) {
  const loader = new THREE.TextureLoader();
  const loadSurface = async (url: string, colorSpace: string) => {
    const texture = await loader.loadAsync(url);
    texture.colorSpace = colorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(maxAnisotropy, low ? 4 : 8);
    return texture;
  };
  const [colorMap, roughnessMap, trees, rocks, bushes, peak, guardrail, sign, roadModels] = await Promise.all([
    loadSurface(asphaltColor, THREE.SRGBColorSpace),
    low ? Promise.resolve(null) : loadSurface(asphaltRoughness, THREE.NoColorSpace),
    loadParts("pine"),
    loadParts("boulder"),
    loadParts("shrub"),
    loadParts("mountain"),
    loadParts("bridgeRail"),
    loadParts("warningSign"),
    Promise.all([...new Set(roadUrls)].map(async url => [url, (await loadGltf(url)).scene] as const)),
  ]);

  return { colorMap, roughnessMap, trees, rocks, bushes, peak: mountainPart(peak), guardrail: guardrail[0], sign,
    roadModels: new Map(roadModels) };
}

export type AlpineAssets = Awaited<ReturnType<typeof loadAlpineAssets>>;

async function loadParts(id: keyof typeof models): Promise<SceneryPart[]> {
  const { scene } = await loadGltf(models[id]);
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene);
  const center = bounds.getCenter(new THREE.Vector3());
  const height = bounds.max.y - bounds.min.y;
  const parts: SceneryPart[] = [];
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
    // Keep the bridge kit coordinates for spline placement. Ground other props at y=0 and normalize to unit height.
    if (id !== "bridgeRail") {
      geometry.translate(-center.x, -bounds.min.y, -center.z);
      geometry.scale(1 / height, 1 / height, 1 / height);
    }
    const material = object.material.clone();
    material.metalness = 0;
    material.roughness = id === "bridgeRail" ? 0.64 : 0.93;
    if (id === "bridgeRail") material.color.setHex(0x9ba8ad);
    if (id === "pine" && material.alphaTest > 0) material.color.setHex(0xa8c7a4);
    if (id === "shrub") material.color.setHex(0xc4d4a0);
    parts.push({ geometry, material });
  });
  return parts;
}

function mountainPart(parts: SceneryPart[]): SceneryPart {
  const stone = new THREE.Color(0x8498a3);
  const snow = new THREE.Color(0xf0f5f3);
  const color = new THREE.Color();
  const geometries = parts.map((part) => {
    const { geometry } = part;
    const positions = geometry.getAttribute("position");
    const colors = [];
    for (let i = 0; i < positions.count; i++) {
      const height = positions.getY(i);
      const snowline = 0.57 + Math.sin(positions.getX(i) * 30 + positions.getZ(i) * 19) * 0.075;
      color.copy(stone).lerp(snow, THREE.MathUtils.smoothstep(height, snowline, snowline + 0.075));
      colors.push(color.r, color.g, color.b);
    }
    for (const attribute of Object.keys(geometry.attributes)) {
      if (attribute !== "position" && attribute !== "normal") geometry.deleteAttribute(attribute);
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return geometry;
  });
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, fog: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.ridgeHaze = { value: new THREE.Color(0xabcad9) };
    shader.vertexShader = "varying float ridgeHeight;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nridgeHeight = position.y;",
    );
    shader.fragmentShader = "varying float ridgeHeight;\nuniform vec3 ridgeHaze;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `float groundHaze = 1.0 - smoothstep(0.03, 0.52, ridgeHeight);
      float distanceHaze = mix(0.16, 0.82, smoothstep(100.0, 720.0, length(vViewPosition)));
      outgoingLight = mix(outgoingLight, ridgeHaze, mix(distanceHaze, 0.96, groundHaze));
      #include <opaque_fragment>`,
    );
  };
  return { geometry: mergeGeometries(geometries), material };
}

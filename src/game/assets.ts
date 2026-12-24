import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const gltfCache = new Map<string, Promise<Awaited<ReturnType<GLTFLoader["loadAsync"]>>>>();

export function loadGltf(url: string) {
  let pending = gltfCache.get(url);
  if (!pending) {
    pending = loader.loadAsync(url);
    gltfCache.set(url, pending);
  }
  return pending;
}

export function cloneScene(root: THREE.Object3D): THREE.Object3D {
  return cloneSkinned(root);
}

export function enableShadows(root: THREE.Object3D, cast = true, receive = true): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      mesh.frustumCulled = true;
    }
  });
}

export function findMesh(root: THREE.Object3D, name: string): THREE.Mesh | null {
  let found: THREE.Mesh | null = null;
  root.traverse((obj) => {
    if (!found && (obj as THREE.Mesh).isMesh && obj.name === name) found = obj as THREE.Mesh;
  });
  return found;
}

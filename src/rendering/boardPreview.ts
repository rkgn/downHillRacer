import * as THREE from "three";
import { GARAGE_PREVIEW as ART, RENDERING } from "../config/rendering";
import { clamp } from "../shared/math";
import { loadGltf } from "./assets";

function displayPlatform() {
  const group = new THREE.Group();
  const { radius, sides, top, edge, base, warmLight, coolLight } = ART.platform;
  const pieces: Array<THREE.Mesh<THREE.BufferGeometry, THREE.Material>> = [];
  function piece(geometry: THREE.BufferGeometry, material: THREE.Material, y: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    pieces.push(mesh);
    group.add(mesh);
    return mesh;
  }
  const platform = (upper: number, lower: number, height: number, y: number, color: number) =>
    piece(new THREE.CylinderGeometry(radius * upper, radius * lower, height, sides), new THREE.MeshStandardMaterial({
      color, roughness: 0.55, metalness: 0.3,
    }), y);
  platform(0.94, 1, 0.12, -0.06, top);
  platform(1, 1.03, 0.07, -0.155, edge);
  platform(1.03, 1.01, 0.11, -0.245, base);
  for (const [color, rotation] of [[warmLight, 2.75], [coolLight, 1.3]]) {
    const tube = piece(new THREE.TorusGeometry(radius * 1.026, 0.019, 6, 20, 0.94),
      new THREE.MeshBasicMaterial({ color, toneMapped: false }), -0.182);
    tube.rotation.set(-Math.PI / 2, 0, -rotation);
  }
  const mark = new THREE.Shape([
    new THREE.Vector2(-0.88, -0.04), new THREE.Vector2(0.41, 0.47), new THREE.Vector2(0.16, 0.12),
    new THREE.Vector2(0.86, 0.18), new THREE.Vector2(-0.39, -0.51), new THREE.Vector2(-0.14, -0.12),
  ]);
  const decal = piece(new THREE.ShapeGeometry(mark), new THREE.MeshStandardMaterial({ color: edge }), 0.002);
  decal.rotation.x = -Math.PI / 2;

  // Soft contact under the deck, rendered in the existing pass.
  const shadow = piece(new THREE.PlaneGeometry(1.2, 2.45), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: "varying vec2 uvAt; void main() { uvAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec2 uvAt; void main() { float a = 1.0 - smoothstep(0.05, 0.5, length(uvAt - 0.5)); gl_FragColor = vec4(0.008, 0.039, 0.07, a * 0.72); }",
  }), 0.004);
  shadow.rotation.x = -Math.PI / 2;
  return {
    group, shadow,
    dispose() {
      for (const { material, geometry } of pieces) {
        geometry.dispose();
        material.dispose();
      }
    },
  };
}

export function createBoardPreview(host: HTMLElement) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const fallback = document.createElement("span");
  fallback.className = "garage__preview-message";
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(ART.camera.fov, 1, 0.1, 30);
  const board = new THREE.Group();
  const pose = new THREE.Group();
  board.add(pose);
  const { group, shadow, dispose: disposePlatform } = displayPlatform();
  const { sky, ground, ambient, key, keyIntensity, rim, rimIntensity } = ART.light;
  const keyLight = new THREE.DirectionalLight(key, keyIntensity);
  keyLight.position.set(-3, 5, 3);
  const rimLight = new THREE.DirectionalLight(rim, rimIntensity);
  rimLight.position.set(4, 3, -3);
  scene.add(group, board, new THREE.HemisphereLight(sky, ground, ambient), keyLight, rimLight);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let renderer: THREE.WebGLRenderer | undefined;
  let renderFrame: number | undefined;
  let modelUrl: string | undefined;
  let requested: string | undefined;
  let revision = 0;
  let disposed = false;
  let visible = true;
  let showingModel = false;
  let dragging = false;
  let yaw: number = ART.board.yaw;
  let pitch: number = ART.board.pitch;
  let slideDirection = 1;
  let slideStart = -Infinity;
  let lastFrame = 0;
  let width = 0;
  let height = 0;
  const motion = ART.motion;

  function stop() {
    if (renderFrame !== undefined) cancelAnimationFrame(renderFrame);
    renderFrame = undefined;
    lastFrame = 0;
  }

  function schedule() {
    if (disposed || !showingModel || !visible || document.hidden || !width || !height || renderFrame !== undefined) return;
    renderFrame = requestAnimationFrame(draw);
  }

  function draw(now: number) {
    renderFrame = undefined;
    const elapsed = lastFrame ? now - lastFrame : 0;
    const autoSpin = !reduceMotion.matches && !dragging;
    if (autoSpin && elapsed > 0 && elapsed < 1000 / motion.maxFps - 1) {
      schedule();
      return;
    }
    if (autoSpin) yaw += Math.min(elapsed / 1000, 0.06) * motion.yawPerSecond;
    lastFrame = now;
    const remaining = reduceMotion.matches ? 0 : clamp(1 - (now - slideStart) / (motion.switchSeconds * 1000), 0, 1) ** 3;
    board.position.set(slideDirection * remaining * motion.switchDistance, ART.board.height + remaining * 0.12, 0);
    pose.rotation.set(pitch, yaw + slideDirection * remaining * motion.switchYaw, 0.12, "YXZ");
    shadow.position.x = board.position.x;
    shadow.rotation.z = -yaw;
    renderer?.render(scene, camera);
    if (autoSpin || remaining > 0) schedule();
    else lastFrame = 0;
  }

  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!renderer || !width || !height) return;
    const aspect = width / height;
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const distance = Math.max(ART.camera.minDistance, ART.platform.radius / (Math.tan(halfFov) * aspect * ART.camera.horizontalFill));
    camera.aspect = aspect;
    const elevation = THREE.MathUtils.lerp(ART.camera.elevation, ART.camera.compactElevation, clamp(aspect - 1.5, 0, 1));
    camera.position.set(0, ART.camera.aimHeight + distance * elevation, distance);
    camera.lookAt(0, ART.camera.aimHeight, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    schedule();
  }

  function animateChoice(direction: number) {
    slideDirection = direction || 1;
    slideStart = performance.now();
    yaw = ART.board.yaw;
    pitch = ART.board.pitch;
    schedule();
  }

  const size = new ResizeObserver(resize);
  size.observe(host);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
    else stop();
  });
  visibility.observe(host);
  const refreshMotion = () => { stop(); schedule(); };
  document.addEventListener("visibilitychange", refreshMotion);
  reduceMotion.addEventListener("change", refreshMotion);

  return {
    show(preview: { kind: "model" | "image"; url: string }, direction: number) {
      const { kind, url } = preview;
      if (disposed) return;
      if (kind === "image") {
        revision++;
        requested = undefined;
        showingModel = false;
        stop();
        const image = document.createElement("img");
        image.src = url;
        image.alt = "";
        host.replaceChildren(image);
        return;
      }
      if (showingModel && modelUrl === url) {
        revision++;
        requested = undefined;
        animateChoice(direction);
        return;
      }
      if (requested === url) {
        slideDirection = direction || 1;
        return;
      }
      requested = url;
      slideDirection = direction || 1;
      const request = ++revision;
      if (!showingModel) {
        fallback.textContent = "Loading skateboard…";
        host.replaceChildren(fallback);
      }
      void loadGltf(url).then(({ scene: source }) => {
        if (disposed || revision !== request) return;
        const model = source.clone(true);
        const bounds = new THREE.Box3().setFromObject(model);
        const dimensions = bounds.getSize(new THREE.Vector3());
        const longest = Math.max(dimensions.x, dimensions.y, dimensions.z);
        if (!Number.isFinite(longest) || longest <= 0) throw new Error("Empty skateboard model");
        if (!renderer) {
          renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, RENDERING.dpr.high));
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
        }
        const scale = ART.board.length / longest;
        model.scale.multiplyScalar(scale);
        model.position.multiplyScalar(scale).addScaledVector(bounds.getCenter(new THREE.Vector3()), -scale);
        pose.clear().add(model);
        modelUrl = url;
        requested = undefined;
        showingModel = true;
        host.replaceChildren(canvas);
        resize();
        animateChoice(slideDirection);
      }).catch(() => {
        if (disposed || revision !== request) return;
        requested = undefined;
        showingModel = false;
        stop();
        fallback.textContent = "Skateboard preview unavailable";
        host.replaceChildren(fallback);
      });
    },
    startDrag() { dragging = true; },
    drag(dx: number, dy: number) {
      if (!showingModel) return;
      yaw += dx * motion.radiansPerPixel;
      pitch = clamp(pitch + dy * motion.radiansPerPixel, -ART.board.maxPitch, ART.board.maxPitch);
      schedule();
    },
    endDrag() {
      dragging = false;
      schedule();
    },
    dispose() {
      disposed = true;
      stop();
      size.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", refreshMotion);
      reduceMotion.removeEventListener("change", refreshMotion);
      disposePlatform();
      renderer?.dispose();
      renderer?.forceContextLoss();
      host.replaceChildren();
    },
  };
}


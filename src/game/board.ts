import * as THREE from "three";
import { BOARDS } from "./courses";

export function makeLongboard(boardId: string): THREE.Group {
  const spec = BOARDS.find((b) => b.id === boardId) ?? BOARDS[0];
  const group = new THREE.Group();
  const deckShape = new THREE.Shape();
  const w = 0.16;
  const l = 0.52;
  deckShape.moveTo(-w * 0.72, -l);
  deckShape.quadraticCurveTo(-w, -l * 0.72, -w, -l * 0.2);
  deckShape.lineTo(-w, l * 0.35);
  deckShape.quadraticCurveTo(-w, l, 0, l * 1.05);
  deckShape.quadraticCurveTo(w, l, w, l * 0.35);
  deckShape.lineTo(w, -l * 0.2);
  deckShape.quadraticCurveTo(w, -l * 0.72, w * 0.72, -l);
  deckShape.quadraticCurveTo(0, -l * 1.08, -w * 0.72, -l);

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  deckGeo.rotateX(-Math.PI / 2);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 256, 512);
  grad.addColorStop(0, spec.deck[0]);
  grad.addColorStop(0.5, spec.deck[1]);
  grad.addColorStop(1, spec.deck[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.ellipse(40 + (i % 3) * 70, 50 + i * 64, 28, 16, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(20,20,30,0.35)";
  ctx.font = "bold 42px sans-serif";
  ctx.fillText("DL", 96, 280);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const deck = new THREE.Mesh(
    deckGeo,
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.08 }),
  );
  deck.castShadow = true;
  deck.position.y = 0.09;
  group.add(deck);

  const grip = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.006, 0.78),
    new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.95 }),
  );
  grip.position.y = 0.132;
  group.add(grip);

  const truckMat = new THREE.MeshStandardMaterial({ color: 0xcfd6de, metalness: 0.7, roughness: 0.28 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: spec.wheel, roughness: 0.42, metalness: 0.05 });
  for (const z of [-0.28, 0.28]) {
    const truck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.05), truckMat);
    truck.position.set(0, 0.055, z);
    group.add(truck);
    for (const x of [-0.13, 0.13]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.038, 14), wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.045, z);
      wheel.castShadow = true;
      group.add(wheel);
    }
  }
  group.userData.wheels = group.children.filter((c) => (c as THREE.Mesh).geometry?.type === "CylinderGeometry");
  return group;
}

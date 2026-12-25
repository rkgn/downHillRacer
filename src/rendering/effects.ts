import { RENDERING } from "../config/rendering";
import * as THREE from "three";

type Particle = {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  vel: THREE.Vector3;
  spin: number;
  size: number;
};

export class Effects {
  readonly group = new THREE.Group();
  private readonly pool: Particle[] = [];
  private readonly dustMat = new THREE.MeshBasicMaterial({ color: 0xd9c4a0, transparent: true, opacity: 0.55, depthWrite: false });
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.9, depthWrite: false });
  private readonly woodMat = new THREE.MeshBasicMaterial({ color: 0xc4843a, transparent: true, opacity: 0.95, depthWrite: false });
  private readonly puffMat = new THREE.MeshBasicMaterial({ color: 0xf4f0e6, transparent: true, opacity: 0.7, depthWrite: false });
  private readonly confettiMats = [0xff4d6d, 0xffd23f, 0x4cc9f0, 0x80ed99, 0xc77dff].map(
    (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  private dustCooldown = 0;

  constructor(private readonly low: boolean) {
    const geo = new THREE.SphereGeometry(0.08, 5, 4);
    const count = low ? RENDERING.particles.low : RENDERING.particles.high;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, this.dustMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({ mesh, life: 0, maxLife: 1, vel: new THREE.Vector3(), spin: 0, size: 1 });
    }
  }

  clear(): void {
    this.dustCooldown = 0;
    for (const p of this.pool) {
      p.life = 0;
      p.mesh.visible = false;
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.y -= 4.5 * dt;
      p.mesh.rotation.z += p.spin * dt;
      const t = Math.max(0, p.life / p.maxLife);
      p.mesh.scale.setScalar(p.size * (0.6 + (1 - t) * 1.4));
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = t * 0.85;
      if (p.life <= 0) p.mesh.visible = false;
    }
  }

  dust(position: THREE.Vector3, speed: number): void {
    this.dustCooldown -= 0.016;
    if (this.dustCooldown > 0 || speed < 8) return;
    this.dustCooldown = this.low ? 0.08 : 0.045;
    this.spawn(position, this.dustMat, 0.35, new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.6, (Math.random() - 0.5) * 1.2));
  }

  boost(position: THREE.Vector3): void {
    for (let i = 0; i < (this.low ? 4 : 8); i++) {
      this.spawn(position, this.sparkMat, 0.4, new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2));
    }
  }

  land(position: THREE.Vector3): void {
    for (let i = 0; i < (this.low ? 5 : 9); i++) {
      this.spawn(position, this.puffMat, 0.45, new THREE.Vector3((Math.random() - 0.5) * 2.4, 0.8, (Math.random() - 0.5) * 2.4));
    }
  }

  wipeout(position: THREE.Vector3): void {
    for (let i = 0; i < (this.low ? 10 : 18); i++) {
      this.spawn(
        position,
        i % 2 ? this.woodMat : this.puffMat,
        0.7,
        new THREE.Vector3((Math.random() - 0.5) * 5, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 5),
      );
    }
  }

  confetti(position: THREE.Vector3): void {
    for (let i = 0; i < (this.low ? 16 : 28); i++) {
      const mat = this.confettiMats[i % this.confettiMats.length];
      this.spawn(position, mat, 1.3, new THREE.Vector3((Math.random() - 0.5) * 3, 2.8 + Math.random() * 1.3, (Math.random() - 0.5) * 2), 0.42);
    }
  }

  coin(position: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      this.spawn(position, this.sparkMat, 0.4, new THREE.Vector3((Math.random() - 0.5) * 1.6, 1.2, (Math.random() - 0.5) * 1.6));
    }
  }

  private spawn(position: THREE.Vector3, material: THREE.Material, life: number, vel: THREE.Vector3, size = 1): void {
    const slot = this.pool.find((p) => p.life <= 0);
    if (!slot) return;
    slot.life = life;
    slot.size = size;
    slot.maxLife = life;
    slot.vel.copy(vel);
    slot.spin = (Math.random() - 0.5) * 8;
    slot.mesh.material = material;
    slot.mesh.position.copy(position);
    slot.mesh.position.y += 0.15;
    slot.mesh.visible = true;
    slot.mesh.scale.setScalar(size);
  }
}

export function drawSpeedLines(canvas: HTMLCanvasElement, speed: number, maxSpeed: number): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const { start, opacity } = RENDERING.speedLines;
  const t = THREE.MathUtils.clamp((speed / maxSpeed - start) / (1 - start), 0, 1);
  if (t <= 0.02) return;
  ctx.strokeStyle = `rgba(255,255,255,${t * opacity})`;
  ctx.lineWidth = 2;
  const lines = 10 + Math.floor(t * 10);
  const now = performance.now();
  ctx.beginPath();
  for (let i = 0; i < lines; i++) {
    const offset = (i * 97) % (w * 0.2);
    const x = i % 2 === 0 ? offset : w - offset;
    const y = ((i * 53 + now * 0.4) % h);
    ctx.moveTo(x, y);
    ctx.lineTo(x + (x - w / 2) * 0.04, y + 28 + t * 40);
  }
  ctx.stroke();
}

import * as THREE from "three";

type Particle = {
  alive: boolean;
  life: number;
  max: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  size: number;
  color: THREE.Color;
};

export class Particles {
  readonly points: THREE.Points;
  private pool: Particle[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;

  constructor(count = 420) {
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.pool.push({
        alive: false,
        life: 0,
        max: 1,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        size: 1,
        color: new THREE.Color(),
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(this.sizes, 1));
    const sprite = document.createElement("canvas");
    sprite.width = 64;
    sprite.height = 64;
    const sctx = sprite.getContext("2d")!;
    const grd = sctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    sctx.fillStyle = grd;
    sctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(sprite);
    const mat = new THREE.PointsMaterial({
      size: 0.34,
      map,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  burst(origin: THREE.Vector3, count: number, color: number, speed: number, life: number, up = 2): void {
    let spawned = 0;
    for (const p of this.pool) {
      if (p.alive) continue;
      p.alive = true;
      p.life = life * (0.6 + Math.random() * 0.6);
      p.max = p.life;
      p.pos.copy(origin);
      p.vel.set((Math.random() - 0.5) * speed, Math.random() * up, (Math.random() - 0.5) * speed);
      p.size = 0.18 + Math.random() * 0.28;
      p.color.set(color);
      spawned++;
      if (spawned >= count) break;
    }
  }

  spray(origin: THREE.Vector3, dir: THREE.Vector3, color: number): void {
    this.burst(origin, 3, color, 2.4, 0.45, 1.4);
    void dir;
  }

  update(dt: number): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.alive) {
        this.sizes[i] = 0;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        this.sizes[i] = 0;
        continue;
      }
      p.vel.y -= 9 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const fade = p.life / p.max;
      this.positions[i * 3] = p.pos.x;
      this.positions[i * 3 + 1] = p.pos.y;
      this.positions[i * 3 + 2] = p.pos.z;
      this.colors[i * 3] = p.color.r * fade;
      this.colors[i * 3 + 1] = p.color.g * fade;
      this.colors[i * 3 + 2] = p.color.b * fade;
      this.sizes[i] = p.size;
    }
    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.attributes.size.needsUpdate = true;
  }
}

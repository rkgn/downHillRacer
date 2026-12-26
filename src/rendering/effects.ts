import { COIN_EFFECTS, RENDERING, speedCueRatio } from "../config/rendering";
import * as THREE from "three";
import type { CoinAttraction } from "../race/course";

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
  private readonly speedBoosterMat = new THREE.MeshBasicMaterial({ color: 0x6ef4ff, transparent: true, depthWrite: false });
  private readonly magnetMat = new THREE.MeshBasicMaterial({ color: 0xff517c, transparent: true, depthWrite: false });
  private readonly coinSparks: THREE.InstancedMesh;
  private readonly coinSparkPool: { position: THREE.Vector3; velocity: THREE.Vector3; life: number; size: number }[];
  private readonly coinSparkPose = new THREE.Object3D();
  private nextCoinSpark = 0;
  private readonly coinTrailPositions: THREE.BufferAttribute;
  private readonly coinTrails: THREE.LineSegments;
  private readonly coinTrailTail = new THREE.Vector3();
  private coinTrailCount = 0;
  private readonly magnetField = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 0.92, 24),
    new THREE.MeshBasicMaterial({ color: COIN_EFFECTS.magnet.color, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  private readonly magnetPulse = new THREE.Mesh(this.magnetField.geometry, this.magnetField.material.clone());
  private magnetPulseRemaining = 0;

  constructor(private readonly low: boolean) {
    const trail = COIN_EFFECTS.trail;
    const trailVertices = (low ? trail.low : trail.high) * 2;
    this.coinTrailPositions = new THREE.BufferAttribute(new Float32Array(trailVertices * 3), 3);
    this.coinTrailPositions.setUsage(THREE.DynamicDrawUsage);
    const trailColors = new THREE.BufferAttribute(new Float32Array(trailVertices * 3), 3);
    const headColor = new THREE.Color(trail.color);
    for (let i = 0; i < trailVertices; i += 2) trailColors.setXYZ(i, headColor.r, headColor.g, headColor.b);
    const trailGeometry = new THREE.BufferGeometry();
    trailGeometry.setAttribute("position", this.coinTrailPositions);
    trailGeometry.setAttribute("color", trailColors);
    trailGeometry.setDrawRange(0, 0);
    this.coinTrails = new THREE.LineSegments(trailGeometry, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: trail.opacity, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.coinTrails.frustumCulled = false;
    this.group.add(this.coinTrails);
    this.magnetField.rotation.x = -Math.PI / 2;
    this.magnetField.visible = false;
    this.magnetPulse.rotation.x = -Math.PI / 2;
    this.magnetPulse.visible = false;
    this.group.add(this.magnetField, this.magnetPulse);
    const sparkCount = low ? COIN_EFFECTS.collection.poolLow : COIN_EFFECTS.collection.poolHigh;
    this.coinSparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
      new THREE.MeshBasicMaterial({ color: COIN_EFFECTS.collection.color }), sparkCount);
    this.coinSparks.count = 0;
    this.coinSparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.coinSparks.frustumCulled = false;
    this.coinSparkPool = Array.from({ length: sparkCount }, () => ({
      position: new THREE.Vector3(), velocity: new THREE.Vector3(), life: 0, size: 1,
    }));
    this.group.add(this.coinSparks);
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
    this.commitCoinTrails();
    this.dustCooldown = 0;
    this.magnetPulseRemaining = 0;
    this.magnetPulse.visible = this.magnetField.visible = false;
    this.nextCoinSpark = 0;
    this.coinSparks.count = 0;
    for (const spark of this.coinSparkPool) spark.life = 0;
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
    const sparkSettings = COIN_EFFECTS.collection;
    const pose = this.coinSparkPose;
    let sparkCount = 0;
    for (const spark of this.coinSparkPool) {
      if (spark.life <= 0) continue;
      spark.life = Math.max(0, spark.life - dt);
      if (!spark.life) continue;
      spark.position.addScaledVector(spark.velocity, dt);
      spark.velocity.y -= sparkSettings.gravity * dt;
      const progress = 1 - spark.life / sparkSettings.life;
      pose.position.copy(spark.position);
      pose.rotation.set(progress * 4, progress * 3, progress * 2);
      pose.scale.setScalar(spark.size * Math.min(1, (1 - progress) * 2.4));
      pose.updateMatrix();
      this.coinSparks.setMatrixAt(sparkCount++, pose.matrix);
    }
    this.coinSparks.count = sparkCount;
    if (sparkCount) this.coinSparks.instanceMatrix.needsUpdate = true;
    if (this.magnetPulseRemaining > 0) {
      const { activationSeconds, activationScale } = COIN_EFFECTS.magnet;
      this.magnetPulseRemaining = Math.max(0, this.magnetPulseRemaining - dt);
      const remaining = this.magnetPulseRemaining / activationSeconds;
      this.magnetPulse.scale.setScalar(0.45 + activationScale * (1 - remaining * remaining));
      this.magnetPulse.material.opacity = remaining * 0.85;
      this.magnetPulse.visible = remaining > 0;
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

  speedBooster(position: THREE.Vector3, forward: THREE.Vector3): void {
    for (let i = 0; i < (this.low ? 7 : 13); i++) {
      const velocity = forward.clone().multiplyScalar(-5 - Math.random() * 5);
      velocity.x += (Math.random() - 0.5) * 3;
      velocity.y = 0.5 + Math.random() * 2;
      this.spawn(position, this.speedBoosterMat, 0.42, velocity, 1.5);
    }
  }

  magnet(position: THREE.Vector3): void {
    const count = this.low ? 5 : 8;
    for (let i = 0; i < count; i++) {
      const angle = i * Math.PI * 2 / count;
      this.spawn(position, this.magnetMat, 0.5, new THREE.Vector3(Math.cos(angle) * 3, 1.4, Math.sin(angle) * 3));
    }
    this.magnetPulse.position.copy(position);
    this.magnetPulse.position.y += COIN_EFFECTS.magnet.height;
    this.magnetPulseRemaining = COIN_EFFECTS.magnet.activationSeconds;
    this.magnetPulse.visible = true;
  }

  showMagnetField(position: THREE.Vector3, active: boolean, time: number): void {
    this.magnetField.visible = active;
    if (!active) return;
    const { height, pulseRate, pulseScale } = COIN_EFFECTS.magnet;
    const pulse = (time * pulseRate) % 1;
    this.magnetField.position.copy(position);
    this.magnetField.position.y += height;
    this.magnetField.scale.setScalar(1 + pulse * pulseScale);
    this.magnetField.material.opacity = (1 - pulse) * 0.75;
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

  coin(position: THREE.Vector3, forward: THREE.Vector3, carry: number, airborne: boolean): void {
    const { low, high, life, spread, lift, size, airScale } = COIN_EFFECTS.collection;
    const count = this.low ? low : high;
    for (let i = 0; i < count; i++) {
      const angle = i * Math.PI * 2 / count;
      const spark = this.coinSparkPool[this.nextCoinSpark];
      this.nextCoinSpark = (this.nextCoinSpark + 1) % this.coinSparkPool.length;
      spark.position.copy(position);
      spark.velocity.set(Math.cos(angle) * spread, lift, Math.sin(angle) * spread).addScaledVector(forward, carry);
      spark.life = life;
      spark.size = size * (airborne ? airScale : 1);
    }
  }

  addCoinTrail(head: THREE.Vector3, previous: THREE.Vector3): void {
    if (this.coinTrailCount >= this.coinTrailPositions.count) return;
    const tail = this.coinTrailTail.subVectors(previous, head);
    if (tail.lengthSq() < 1e-5) return;
    tail.multiplyScalar(COIN_EFFECTS.trail.stretch).clampLength(0, COIN_EFFECTS.trail.length).add(head);
    this.coinTrailPositions.setXYZ(this.coinTrailCount++, head.x, head.y, head.z);
    this.coinTrailPositions.setXYZ(this.coinTrailCount++, tail.x, tail.y, tail.z);
  }

  commitCoinTrails(): void {
    this.coinTrails.geometry.setDrawRange(0, this.coinTrailCount);
    this.coinTrailPositions.needsUpdate = this.coinTrailCount > 0;
    this.coinTrailCount = 0;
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

export function poseAttractedCoin(mesh: THREE.Object3D, flight: CoinAttraction, yaw = 0): void {
  const { initialFollow, lift, sweep, fullArcDistance, spinTurns } = COIN_EFFECTS.flight;
  const progress = flight.progress;
  const arc = Math.sin(Math.PI * progress) ** 2 * Math.min(1, flight.initialDistance / fullArcDistance);
  mesh.position.copy(flight.origin).lerp(flight.position, THREE.MathUtils.lerp(initialFollow, 1, progress));
  mesh.position.x += flight.rightX * flight.side * sweep * arc;
  mesh.position.z += flight.rightZ * flight.side * sweep * arc;
  mesh.position.y += lift * arc;
  mesh.rotation.y = yaw + progress * spinTurns * Math.PI * 2;
}

export function drawSpeedLines(canvas: HTMLCanvasElement, speed: number, boosterActive = false): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const { start, opacity, highSpeedGain } = RENDERING.speedLines;
  const speedRatio = speedCueRatio(speed);
  const t = THREE.MathUtils.clamp((speedRatio - start) / (1 - start), boosterActive ? 0.3 : 0, 1)
    + Math.max(0, speedRatio - 1) * highSpeedGain;
  if (t <= 0.02) return;
  ctx.strokeStyle = boosterActive ? `rgba(110,244,255,${t * opacity})` : `rgba(255,255,255,${t * opacity})`;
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

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { COURSES, courseById, BOARDS } from "./courses";
import { Track, inGap, onRamp } from "./track";
import { TUNING, detectQuality, type QualityTier } from "./tuning";
import { clamp, damp, formatSplit } from "./math";
import { Input } from "./input";
import { GameAudio } from "./audio";
import { Rider } from "./rider";
import { Particles } from "./particles";
import { buildWorld, type WorldBits } from "./world";
import { UI } from "./ui";
import { loadSave, writeSave, levelSave, totalStars, todayKey, type GhostSample, type SaveData } from "./save";

type Mode = "map" | "race" | "crash" | "finish" | "fail" | "ghost";

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(TUNING.fovBase, 1, 0.1, 900);
  private composer: EffectComposer | null = null;
  private sun = new THREE.DirectionalLight(0xfff1d2, 2.1);
  private input: Input;
  private audio = new GameAudio();
  private ui: UI;
  private save: SaveData = loadSave();
  private tier: QualityTier = detectQuality();
  private rider: Rider | null = null;
  private ghostRider: Rider | null = null;
  private track: Track | null = null;
  private world: WorldBits | null = null;
  private particles = new Particles();
  private courseId = "meadow";
  private daily = false;
  private mode: Mode = "map";
  private s = 0;
  private lat = 0;
  private latVel = 0;
  private speed = 8;
  private air = 0;
  private vy = 0;
  private time = 0;
  private runCoins = 0;
  private crashAge = 0;
  private lastCrash = "";
  private paused = false;
  private ghostClock = 0;
  private recording: GhostSample[] = [];
  private recordAcc = 0;
  private boostTimer = 0;
  private shake = 0;
  private last = performance.now();
  private fpsAccum = 0;
  private fpsFrames = 0;
  private pixel = 1;
  private bot = new URLSearchParams(location.search).has("bot");

  constructor(
    private canvas: HTMLCanvasElement,
    private lines: HTMLCanvasElement,
    uiRoot: HTMLElement,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.tier !== "low", powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x8ec8f5, 1);
    this.renderer.shadowMap.enabled = this.tier !== "low";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.fog = new THREE.Fog(0xd5ecfa, 120, 420);
    this.scene.add(new THREE.HemisphereLight(0xd7efff, 0x8aa36a, 1.15));
    this.sun.position.set(28, 46, 12);
    this.sun.castShadow = this.tier !== "low";
    this.sun.shadow.mapSize.set(this.tier === "high" ? 2048 : 1024, this.tier === "high" ? 2048 : 1024);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 90;
    this.sun.shadow.camera.left = -28;
    this.sun.shadow.camera.right = 28;
    this.sun.shadow.camera.top = 28;
    this.sun.shadow.camera.bottom = -28;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.scene.add(this.particles.points);
    this.input = new Input(uiRoot);
    this.ui = new UI(uiRoot);
    this.bindUi();
    this.audio.muted = this.save.muted;
    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.setupBloom();
  }

  async start(): Promise<void> {
    this.rider = await Rider.load(this.save.board, false);
    this.ghostRider = await Rider.load(this.save.board, true);
    this.ghostRider.root.visible = false;
    this.scene.add(this.rider.root, this.ghostRider.root);
    this.showMap();
    this.renderer.setAnimationLoop(() => this.frame());
    this.exposeDebug();
  }

  private bindUi(): void {
    this.ui.onPlay = (id, daily) => void this.begin(id, daily);
    this.ui.onRetry = () => void this.begin(this.courseId, this.daily);
    this.ui.onNext = () => {
      const course = courseById(this.courseId);
      const next = COURSES.find((c) => c.index === course.index + 1);
      if (next && totalStars(this.save) >= next.starsRequired) void this.begin(next.id, false);
      else this.showMap();
    };
    this.ui.onMap = () => this.showMap();
    this.ui.onGhost = () => this.watchGhost();
    this.ui.onMute = () => {
      this.save.muted = !this.save.muted;
      this.audio.setMuted(this.save.muted);
      writeSave(this.save);
      this.showMap();
    };
    this.ui.onPause = () => {
      if (this.mode !== "race") return;
      this.paused = true;
      this.ui.showPause();
    };
    this.ui.onResume = () => {
      this.paused = false;
      this.ui.showRace();
    };
    this.ui.onTuck = (held) => this.input.setTuckHeld(held);
    this.ui.onScreen = (screen) => {
      if (screen === "boards") this.ui.showBoards(this.save);
      if (screen === "daily") this.ui.showDaily(this.save);
      if (screen === "shop") this.ui.showShop(this.save);
    };
    this.ui.onBuy = (id) => {
      const board = BOARDS.find((b) => b.id === id);
      if (!board || this.save.ownedBoards.includes(id) || this.save.coins < board.cost) return;
      this.save.coins -= board.cost;
      this.save.ownedBoards.push(id);
      this.save.board = id;
      writeSave(this.save);
      this.rider?.setBoard(id);
      this.ui.showBoards(this.save);
    };
    this.ui.onEquip = (id) => {
      if (!this.save.ownedBoards.includes(id)) return;
      this.save.board = id;
      writeSave(this.save);
      this.rider?.setBoard(id);
      this.ui.showBoards(this.save);
    };
    this.input.onTap = () => {
      this.audio.unlock();
      if ((this.mode === "crash" && this.crashAge > TUNING.crashLock) || this.mode === "fail") {
        void this.begin(this.courseId, this.daily);
      }
    };
  }

  private showMap(): void {
    this.mode = "map";
    this.paused = false;
    if (this.world) this.world.root.visible = false;
    if (this.rider) this.rider.root.visible = false;
    if (this.ghostRider) this.ghostRider.root.visible = false;
    this.ui.showMap(this.save);
    this.camera.position.set(0, 8, 18);
    this.camera.lookAt(0, 2, 0);
  }

  private async begin(courseId: string, daily: boolean): Promise<void> {
    this.audio.unlock();
    this.audio.ui();
    const course = courseById(courseId);
    if (!daily && totalStars(this.save) < course.starsRequired) return;
    this.courseId = courseId;
    this.daily = daily;
    this.track = new Track(course.points);
    if (this.world) this.scene.remove(this.world.root);
    this.world = await buildWorld(course, this.track, this.tier);
    this.scene.add(this.world.root);
    this.s = 4;
    this.lat = 0;
    this.latVel = 0;
    this.speed = 10;
    this.air = 0;
    this.vy = 0;
    this.time = 0;
    this.runCoins = 0;
    this.recording = [];
    this.recordAcc = 0;
    this.boostTimer = 0;
    this.crashAge = 0;
    this.paused = false;
    this.mode = "race";
    this.input.reset();
    this.rider?.resetPose();
    if (this.rider) this.rider.root.visible = true;
    const ghost = levelSave(this.save, courseId).ghost;
    if (this.ghostRider) this.ghostRider.root.visible = !!ghost && !daily;
    this.ui.showRace();
    this.placeRider();
  }

  private watchGhost(): void {
    const ghost = levelSave(this.save, this.courseId).ghost;
    if (!ghost || !this.ghostRider) return;
    this.mode = "ghost";
    this.ghostClock = 0;
    this.ghostRider.root.visible = true;
    if (this.rider) this.rider.root.visible = false;
    this.ui.showRace();
  }

  private frame(): void {
    const now = performance.now();
    let dt = Math.min(0.033, (now - this.last) / 1000);
    this.last = now;
    this.adapt(dt);
    if (this.mode === "map") {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (!this.paused) this.step(dt);
    this.drawSpeedLines();
    if (this.composer && this.tier !== "low") this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private step(dt: number): void {
    if (!this.track || !this.rider) return;
    const course = courseById(this.courseId);
    if (this.mode === "ghost") {
      this.ghostClock += dt;
      this.playGhost(this.ghostClock);
      this.followCamera(dt, true);
      return;
    }
    if (this.mode === "crash") {
      this.crashAge += dt;
      this.tumble(dt);
      this.particles.update(dt);
      this.followCamera(dt, false);
      return;
    }
    if (this.mode !== "race") {
      this.particles.update(dt);
      return;
    }

    this.input.update(dt);
    if (this.bot) this.driveBot();
    const tuck = this.input.tuck;
    const fr = this.track.frameAt(this.s);
    const slope = Math.max(0, -fr.tangent.y);
    const cap = (tuck ? TUNING.maxSpeedTuck : TUNING.maxSpeed) + (this.boostTimer > 0 ? TUNING.boostCap : 0);
    const drag = TUNING.drag * (tuck ? TUNING.tuckDrag : 1);
    this.speed += (TUNING.basePush + slope * TUNING.gravity - drag * this.speed * this.speed) * dt;
    this.speed = clamp(this.speed, 4, cap);
    const grip = TUNING.grip * (tuck ? TUNING.tuckGrip : 1);
    this.latVel += this.input.steer * TUNING.steerAccel * dt;
    this.latVel += fr.curv * this.speed * this.speed * 0.012 * dt;
    this.latVel *= Math.exp(-grip * dt);
    this.lat += this.latVel * dt;
    this.s += this.speed * dt;
    this.time += dt;
    this.boostTimer = Math.max(0, this.boostTimer - dt);

    const grounded = this.air <= 0.02 && this.vy <= 0.1;
    if (grounded && onRamp(course, this.track, this.s, this.lat) && this.vy <= 0.2) {
      this.vy = TUNING.rampLift + this.speed * TUNING.rampBoost * 0.15;
      this.air = 0.05;
      this.audio.jump();
    }
    if (this.air > 0 || this.vy > 0) {
      this.vy -= 22 * dt;
      this.air += this.vy * dt;
      if (this.air <= 0) {
        this.air = 0;
        this.vy = 0;
        if (inGap(course, this.track, this.s)) {
          this.crash("Missed the gap");
          return;
        }
      }
    } else if (inGap(course, this.track, this.s)) {
      this.vy = -1;
      this.air = 0.01;
    }

    if (this.air < TUNING.fallDepth * -1) {
      this.crash("Fell off the mountain");
      return;
    }
    const half = fr.width * 0.5 - TUNING.edgeGrace;
    if (this.air < 0.35 && Math.abs(this.lat) > half) {
      this.crash("Off the road");
      return;
    }
    if (this.hitObstacle(course)) {
      this.crash("Hit an obstacle");
      return;
    }
    this.collectBoost(course);

    if (this.s >= this.track.length - 2) {
      this.finish();
      return;
    }

    this.record(dt);
    this.playGhost(this.time);
    this.placeRider();
    this.rider.update(dt, this.input.steer, tuck, this.air > 0.05, this.speed);
    if (this.ghostRider?.root.visible) this.ghostRider.update(dt, 0, false, false, this.speed);
    this.updateMovers();
    if (Math.abs(this.input.steer) > 0.25 && this.air < 0.05) {
      const p = this.track.point(this.s, this.lat, 0.05);
      this.particles.spray(p, fr.right, 0xf4fbff);
      this.audio.carve(Math.abs(this.input.steer));
    }
    this.particles.update(dt);
    this.audio.setSpeed(this.speed, TUNING.maxSpeedTuck);
    this.followCamera(dt, false);
    this.sun.position.copy(this.rider.root.position).add(new THREE.Vector3(18, 32, 10));
    this.sun.target.position.copy(this.rider.root.position);
    const sky = this.world?.root.children[0];
    if (sky) sky.position.copy(this.camera.position);
    this.paintHud();
  }

  private driveBot(): void {
    if (!this.track) return;
    const course = courseById(this.courseId);
    const track = this.track;
    let target = 0;
    for (const ob of course.obstacles) {
      const os = ob.at * track.length;
      if (os - this.s < 18 && os - this.s > -2) target = ob.lat > 0 ? -1.6 : 1.6;
    }
    for (const mover of course.movers) {
      const os = mover.at * track.length;
      if (os - this.s < 16 && os - this.s > -2) {
        const lat = Math.sin(this.time * mover.speed + mover.phase) * mover.amp;
        target = lat > 0 ? -1.8 : 1.8;
      }
    }
    this.input.steer = clamp((target - this.lat) * 0.45 - this.latVel * 0.08, -1, 1);
    const upcomingGap = course.gaps.some((g) => {
      const gs = g.at * track.length;
      return gs - this.s < 10 && gs - this.s > 0;
    });
    this.input.setTuckHeld(upcomingGap || this.speed < 22);
  }

  private hitObstacle(course: ReturnType<typeof courseById>): boolean {
    if (!this.track || this.air > 0.85) return false;
    for (const ob of course.obstacles) {
      const os = ob.at * this.track.length;
      if (Math.abs(this.s - os) < 1.3 && Math.abs(this.lat - ob.lat) < ob.span) return true;
    }
    if (this.world) {
      for (const mover of this.world.movers) {
        const os = mover.at * this.track.length;
        const lat = Math.sin(this.time * mover.speed + mover.phase) * mover.amp;
        if (Math.abs(this.s - os) < 1.4 && Math.abs(this.lat - lat) < 1.3) return true;
      }
    }
    return false;
  }

  private collectBoost(course: ReturnType<typeof courseById>): void {
    if (!this.track) return;
    for (const boost of course.boosts) {
      const bs = boost.at * this.track.length;
      if (Math.abs(this.s - bs) < 1.8 && Math.abs(this.lat - boost.lat) < 1.5 && this.boostTimer <= 0) {
        this.speed += TUNING.boostAdd;
        this.boostTimer = 0.8;
        this.runCoins += 8;
        this.audio.boost();
        this.particles.burst(this.track.point(this.s, this.lat, 0.4), 16, 0x7af0ff, 4, 0.5, 3);
      }
    }
  }

  private crash(reason: string): void {
    this.mode = "crash";
    this.lastCrash = reason;
    this.crashAge = 0;
    this.shake = 0.55;
    this.audio.crash();
    this.rider?.playCrash();
    if (this.rider && this.track) {
      const p = this.track.point(this.s, this.lat, 0.4);
      this.particles.burst(p, 28, 0xd7a15c, 7, 0.9, 5);
      this.particles.burst(p, 18, 0xffffff, 5, 0.7, 4);
    }
    const course = courseById(this.courseId);
    const pace = this.paceDelta(course.starTimes.two);
    this.ui.showCrash(`${reason} · ${formatSplit(pace)} vs 2 stars`);
  }

  private finish(): void {
    const course = courseById(this.courseId);
    this.rider?.playCelebrate();
    if (this.time > course.starTimes.one) {
      this.mode = "fail";
      const rec = levelSave(this.save, course.id);
      if (rec.bestTime == null || this.time < rec.bestTime) {
        rec.bestTime = this.time;
        rec.ghost = this.recording.slice();
      }
      writeSave(this.save);
      this.ui.showFail(this.time, course.starTimes.one);
      return;
    }
    const stars = this.time <= course.starTimes.three ? 3 : this.time <= course.starTimes.two ? 2 : 1;
    const rec = levelSave(this.save, course.id);
    const isBest = rec.bestTime == null || this.time < rec.bestTime;
    rec.stars = Math.max(rec.stars, stars);
    if (isBest) {
      rec.bestTime = this.time;
      rec.ghost = this.recording.slice();
    }
    const coins = 40 + stars * 35 + this.runCoins;
    this.save.coins += coins;
    if (this.daily) {
      const key = todayKey();
      if (this.save.dailyKey !== key) {
        this.save.dailyKey = key;
        this.save.dailyBest = this.time;
      } else if (this.save.dailyBest == null || this.time < this.save.dailyBest) {
        this.save.dailyBest = this.time;
      }
    }
    writeSave(this.save);
    this.mode = "finish";
    this.audio.star(stars);
    this.ui.showResults({
      level: course.index,
      time: this.time,
      stars,
      best: rec.bestTime,
      isBest,
      coins,
      targets: course.starTimes,
      hasGhost: !!rec.ghost,
    });
  }

  private record(dt: number): void {
    this.recordAcc += dt;
    const step = 1 / TUNING.ghostHz;
    if (this.recordAcc < step) return;
    this.recordAcc -= step;
    this.recording.push([this.s, this.lat, this.air, this.input.steer]);
  }

  private playGhost(time: number): void {
    const ghost = levelSave(this.save, this.courseId).ghost;
    if (!ghost || !this.ghostRider || !this.track || ghost.length < 2) return;
    const idx = clamp(time * TUNING.ghostHz, 0, ghost.length - 1);
    const i = Math.floor(idx);
    const f = idx - i;
    const a = ghost[i];
    const b = ghost[Math.min(ghost.length - 1, i + 1)];
    const s = a[0] + (b[0] - a[0]) * f;
    const lat = a[1] + (b[1] - a[1]) * f;
    const air = a[2] + (b[2] - a[2]) * f;
    const fr = this.track.frameAt(s);
    this.ghostRider.root.position.copy(fr.pos).addScaledVector(fr.right, lat + 0.15).addScaledVector(fr.up, air + 0.02);
    this.ghostRider.root.quaternion.setFromRotationMatrix(basis(fr.tangent, fr.up));
  }

  private placeRider(): void {
    if (!this.track || !this.rider) return;
    const fr = this.track.frameAt(this.s);
    this.rider.root.position.copy(fr.pos).addScaledVector(fr.right, this.lat).addScaledVector(fr.up, this.air + 0.02);
    this.rider.root.quaternion.setFromRotationMatrix(basis(fr.tangent, fr.up));
  }

  private followCamera(dt: number, ghostCam: boolean): void {
    const subject = ghostCam ? this.ghostRider?.root : this.rider?.root;
    if (!subject || !this.track) return;
    const s = ghostCam ? this.track.frames[0].s : this.s;
    const fr = this.track.frameAt(ghostCam ? this.s : this.s);
    void s;
    const back = TUNING.camBack + this.speed * 0.04;
    const desired = subject.position.clone().addScaledVector(fr.tangent, -back).addScaledVector(fr.up, TUNING.camHeight).addScaledVector(fr.right, -1.15 - this.lat * 0.05);
    this.camera.position.lerp(desired, 1 - Math.exp(-6 * dt));
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt);
    }
    const look = subject.position.clone().addScaledVector(fr.tangent, TUNING.camLook).addScaledVector(fr.up, 1.1);
    this.camera.lookAt(look);
    const targetFov = TUNING.fovBase + (this.speed / TUNING.maxSpeedTuck) * TUNING.fovKick;
    this.camera.fov = damp(this.camera.fov, targetFov, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  private tumble(dt: number): void {
    if (!this.rider) return;
    this.rider.root.position.y += (1.2 - this.crashAge) * dt * 2;
    this.rider.root.rotation.x += dt * 4.5;
    this.rider.root.rotation.z += dt * 3.2;
    this.rider.update(dt, 0, false, true, 0);
  }

  private updateMovers(): void {
    if (!this.world || !this.track) return;
    for (const mover of this.world.movers) {
      const lat = Math.sin(this.time * mover.speed + mover.phase) * mover.amp;
      const fr = this.track.frameAt(mover.at * this.track.length);
      mover.mesh.position.copy(fr.pos).addScaledVector(fr.right, lat).addScaledVector(fr.up, 0.05);
    }
  }

  private paintHud(): void {
    const course = courseById(this.courseId);
    const progress = this.track ? this.s / this.track.length : 0;
    const target = this.time <= course.starTimes.three * Math.max(progress, 0.08) ? course.starTimes.three
      : this.time <= course.starTimes.two * Math.max(progress, 0.08) ? course.starTimes.two
      : course.starTimes.one;
    const delta = this.paceDelta(target);
    const label = `${delta <= 0 ? "AHEAD" : "BEHIND"} ${formatSplit(delta)}`;
    const earned = this.time < course.starTimes.three ? 3 : this.time < course.starTimes.two ? 2 : this.time < course.starTimes.one ? 1 : 0;
    const stars = `${"★".repeat(earned)}${"☆".repeat(3 - earned)}<br><small>${formatShort(course.starTimes.three)} · ${formatShort(course.starTimes.two)}</small>`;
    this.ui.updateHud(this.time, this.save.coins + this.runCoins, this.speed, label, delta <= 0 ? "" : "behind", stars);
  }

  private paceDelta(target: number): number {
    if (!this.track) return 0;
    const progress = clamp(this.s / this.track.length, 0.02, 1);
    return this.time - target * progress;
  }

  private drawSpeedLines(): void {
    const ctx = this.lines.getContext("2d");
    if (!ctx) return;
    const w = this.lines.width;
    const h = this.lines.height;
    ctx.clearRect(0, 0, w, h);
    if (this.mode !== "race" || this.speed < 16) return;
    const intensity = clamp((this.speed - 16) / 24, 0, 1);
    ctx.strokeStyle = `rgba(255,255,255,${0.08 + intensity * 0.22})`;
    ctx.lineWidth = 2;
    const cx = w * 0.5;
    const cy = h * 0.42;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + this.time;
      const r0 = Math.min(w, h) * (0.18 + (i % 3) * 0.04);
      const r1 = r0 + 40 + intensity * 90;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cap = TUNING.pixelRatio[this.tier];
    this.pixel = Math.min(cap, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.pixel);
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.lines.width = Math.floor(w * this.pixel);
    this.lines.height = Math.floor(h * this.pixel);
  }

  private adapt(dt: number): void {
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum < 1.2) return;
    const fps = this.fpsFrames / this.fpsAccum;
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    if (fps < 48 && this.pixel > 1) {
      this.pixel = Math.max(1, this.pixel - 0.15);
      this.renderer.setPixelRatio(this.pixel);
      this.composer?.setPixelRatio(this.pixel);
    }
  }

  private setupBloom(): void {
    if (this.tier === "low") return;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.28, 0.6, 0.82);
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());
  }

  private exposeDebug(): void {
    const api = {
      start: (id: string) => this.begin(id, false),
      state: () => ({ mode: this.mode, s: this.s, lat: this.lat, air: this.air, speed: this.speed, time: this.time, course: this.courseId, crash: this.lastCrash }),
      crash: () => this.crash("Debug crash"),
      finish: () => {
        if (this.track) this.s = this.track.length;
        this.time = Math.min(this.time, courseById(this.courseId).starTimes.three - 0.4);
        this.finish();
      },
      unlock: () => {
        for (const c of COURSES) levelSave(this.save, c.id).stars = 3;
        writeSave(this.save);
        this.showMap();
      },
      save: () => this.save,
      bones: () => {
        const out: Record<string, number[]> = {};
        this.rider?.root.traverse((obj) => {
          const bone = obj as THREE.Bone;
          if (bone.isBone) out[bone.name] = bone.quaternion.toArray();
        });
        return out;
      },
    };
    (window as unknown as { __DL: typeof api }).__DL = api;
  }
}

function basis(tangent: THREE.Vector3, up: THREE.Vector3): THREE.Matrix4 {
  const z = tangent.clone().normalize();
  const x = new THREE.Vector3().crossVectors(up, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return new THREE.Matrix4().makeBasis(x, y, z);
}

function formatShort(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

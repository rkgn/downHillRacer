import * as THREE from "three";
import { GameAudio } from "./audio";
import { RaceCourse } from "./course";
import { drawSpeedLines, Effects } from "./effects";
import { RaceHud, starsForTime } from "./hud";
import { RaceInput } from "./input";
import { clamp, damp } from "./math";
import { RaceSim, type Racer } from "./race";
import { RiderView, type RiderClip } from "./rider";
import { homeStateFromSave, loadSave, writeSave, type SaveData } from "./save";
import { RaceWorld } from "./world";

type HomeApi = {
  state: unknown;
  setState: (patch: Record<string, unknown>) => void;
  onPlay: ((level: number) => void) | null;
  onSelectLevel: ((level: number) => void) | null;
  onTabChange: ((tab: string) => void) | null;
};

declare global {
  interface Window {
    DOWNHILL_HOME?: HomeApi;
    __DL?: Record<string, unknown>;
  }
}

const MODEL: Record<string, string> = {
  hero: "./models/hero.glb",
  girl: "./models/rival_girl.glb",
  frost: "./models/rival_frost.glb",
  zip: "./models/rival_zip.glb",
};

const TINT: Record<string, number | null> = {
  hero: null,
  girl: 0xb56bff,
  frost: 0x7ec8ff,
  zip: 0xffd24a,
};

export class Game {
  private readonly debug = new URLSearchParams(location.search).has("debug");
  private save: SaveData = loadSave();
  private readonly audio = new GameAudio();
  private readonly course = new RaceCourse();
  private sim = new RaceSim(this.course);
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 9 / 16, 0.1, 980);
  private world: RaceWorld | null = null;
  private effects: Effects | null = null;
  private riders = new Map<string, RiderView>();
  private input: RaceInput | null = null;
  private hud: RaceHud | null = null;
  private mode: "boot" | "home" | "countdown" | "race" | "pause" | "wipeout" | "lost" | "win" = "boot";
  private countdown = 0;
  private shake = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private last = performance.now();
  private fps = 60;
  private frames = 0;
  private fpsTime = 0;
  private autopilot = false;
  private runCoins = 0;
  private ended = false;

  async start(): Promise<void> {
    this.audio.muted = this.save.muted;
    this.bindHome();
    await this.loadRiders();
    this.buildRaceView();
    this.showHome();
    const boot = document.getElementById("boot-screen");
    if (boot) boot.hidden = true;
    if (this.debug) this.installDebug();
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  private bindHome(): void {
    const home = window.DOWNHILL_HOME;
    if (!home) return;
    home.setState(homeStateFromSave(this.save));
    home.onPlay = () => {
      this.audio.unlock();
      void this.beginRace();
    };
    home.onSelectLevel = () => undefined;
    home.onTabChange = () => undefined;
  }

  private async loadRiders(): Promise<void> {
    const ids = ["hero", "girl", "frost", "zip"] as const;
    await Promise.all(ids.map(async (id) => {
      const rider = new RiderView(id, TINT[id]);
      await rider.load(MODEL[id], "./models/board.glb");
      this.riders.set(id, rider);
      this.scene.add(rider.root);
    }));
  }

  private buildRaceView(): void {
    const stage = document.getElementById("race-stage")!;
    const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
    const lines = document.querySelector<HTMLCanvasElement>("#speedlines")!;
    const ui = document.querySelector<HTMLElement>("#race-ui")!;
    const low = this.save.lowQuality || new URLSearchParams(location.search).get("quality") === "low";
    this.save.lowQuality = low;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !low,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x8ec8f5, 1);

    this.scene.fog = new THREE.Fog(0xc5def2, 48, low ? 160 : 230);
    this.world = new RaceWorld(this.course, { low });
    this.scene.add(this.world.group);
    this.effects = new Effects(low);
    this.scene.add(this.effects.group);

    this.input = new RaceInput(stage);
    this.hud = new RaceHud(ui, {
      onRetry: () => void this.beginRace(),
      onNext: () => this.showHome(),
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onQuality: () => this.toggleQuality(),
    });

    const resize = () => this.resize();
    window.addEventListener("resize", resize);
    this.resize();
    void lines;
  }

  private resize(): void {
    const stage = document.getElementById("race-stage")!;
    const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
    const lines = document.querySelector<HTMLCanvasElement>("#speedlines")!;
    const w = stage.clientWidth || window.innerWidth;
    const h = stage.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(w, h, false);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    lines.width = Math.round(w * dpr);
    lines.height = Math.round(h * dpr);
    lines.style.width = `${w}px`;
    lines.style.height = `${h}px`;
  }

  private showHome(): void {
    this.mode = "home";
    this.ended = false;
    document.body.classList.remove("racing");
    const home = document.getElementById("home-screen");
    const stage = document.getElementById("race-stage");
    if (home) home.hidden = false;
    if (stage) stage.hidden = true;
    this.hud?.hideOverlay();
    this.hud?.setHudVisible(false);
    window.DOWNHILL_HOME?.setState(homeStateFromSave(this.save));
    this.audio.setSpeed(0, 1);
  }

  private async beginRace(): Promise<void> {
    this.sim.reset();
    this.runCoins = this.save.coins;
    this.ended = false;
    this.autopilot = false;
    this.input?.reset();
    this.mode = "countdown";
    this.countdown = 3.2;
    document.body.classList.add("racing");
    const home = document.getElementById("home-screen");
    const stage = document.getElementById("race-stage");
    if (home) home.hidden = true;
    if (stage) stage.hidden = false;
    this.resize();
    this.hud?.hideOverlay();
    this.hud?.setHudVisible(true);
    this.hud?.showCountdown("3");
    for (const rider of this.riders.values()) {
      rider.play("Idle", 0);
      rider.setFace("Determined");
    }
    this.syncViews(0);
    this.snapCamera();
  }

  private pause(): void {
    if (this.mode !== "race") return;
    this.mode = "pause";
    this.hud?.showPause(this.save.lowQuality);
  }

  private resume(): void {
    if (this.mode !== "pause") return;
    this.mode = "race";
    this.hud?.hideOverlay();
  }

  private toggleQuality(): void {
    this.save.lowQuality = !this.save.lowQuality;
    writeSave(this.save);
    location.reload();
  }

  private frame = (now: number): void => {
    const rawDt = (now - this.last) / 1000;
    const dt = clamp(rawDt, 0, 0.05);
    this.last = now;
    this.frames += 1;
    this.fpsTime += rawDt;
    if (this.fpsTime >= 0.5) {
      this.fps = this.frames / this.fpsTime;
      this.frames = 0;
      this.fpsTime = 0;
      document.body.dataset.fps = this.fps.toFixed(1);
    }

    if (this.mode === "countdown") {
      this.countdown -= dt;
      const label = this.countdown > 2.1 ? "3" : this.countdown > 1.1 ? "2" : this.countdown > 0.15 ? "1" : "GO";
      this.hud?.showCountdown(label);
      if (this.countdown <= -0.35) {
        this.hud?.showCountdown(null);
        this.mode = "race";
        this.sim.start();
      }
      this.syncViews(dt);
      this.hud?.update(0, this.sim.placeOf("hero"), this.runCoins);
      this.render(dt);
    } else if (this.mode === "race") {
      const input = this.input?.consume() ?? { steer: 0, jump: false, tuck: false };
      this.sim.update(dt, input, this.autopilot);
      this.handleEvents();
      this.syncViews(dt);
      this.hud?.update(this.sim.time, this.sim.placeOf("hero"), this.runCoins + this.sim.coins);
      this.audio.setSpeed(this.sim.player.speed, 28);
      this.checkEnd();
      this.render(dt);
    } else if (this.mode === "wipeout" || this.mode === "win" || this.mode === "lost" || this.mode === "pause") {
      this.syncViews(dt);
      this.render(dt);
    }

    requestAnimationFrame(this.frame);
  };

  private handleEvents(): void {
    const player = this.sim.player;
    const pose = this.sim.worldOf(player);
    for (const event of this.sim.events) {
      if (event.id !== "hero" && event.type !== "crash") continue;
      if (event.type === "boost") {
        this.audio.boost();
        this.effects?.boost(pose.position);
      } else if (event.type === "land") {
        this.effects?.land(pose.position);
      } else if (event.type === "bump") {
        this.shake = 0.28;
        this.audio.carve(1);
      } else if (event.type === "coin") {
        this.audio.ui();
        this.effects?.coin(pose.position);
      } else if (event.type === "crash" && event.id === "hero") {
        this.audio.crash();
        this.shake = 0.55;
        this.effects?.wipeout(pose.position);
      }
    }
    if (player.speed > 10 && !player.air && !player.crashed) this.effects?.dust(pose.position, player.speed);
  }

  private checkEnd(): void {
    if (this.ended) return;
    const player = this.sim.player;
    if (player.crashed) {
      this.ended = true;
      this.mode = "wipeout";
      const rider = this.riders.get("hero");
      rider?.play("Crash", 0.08);
      rider?.setFace("Surprised");
      const stars = this.save.levels["9"]?.stars ?? 0;
      this.hud?.setHudVisible(false);
      this.hud?.showWipeout(this.sim.time, stars >= 2 ? "Keep the racing line" : "0.8s from 2 stars");
      return;
    }
    if (!player.finished) return;
    this.ended = true;
    const place = this.sim.placeOf("hero");
    if (place === 1) {
      this.mode = "win";
      const stars = starsForTime(player.finishTime);
      const prev = this.save.levels["9"];
      const best = prev.bestTime === null || player.finishTime < prev.bestTime;
      const gained = 40 + stars * 30 + this.sim.coins * 5;
      this.save.coins += gained;
      this.save.levels["9"] = {
        stars: Math.max(prev.stars, stars),
        bestTime: best ? player.finishTime : prev.bestTime,
        status: "completed",
      };
      writeSave(this.save);
      const rider = this.riders.get("hero");
      rider?.play("Celebrate", 0.12);
      rider?.setFace("Excited");
      this.effects?.confetti(this.sim.worldOf(player).position);
      this.audio.star(stars);
      this.hud?.setHudVisible(false);
      this.hud?.showWin(player.finishTime, stars, gained, best);
    } else {
      this.mode = "lost";
      this.riders.get("hero")?.setFace("Disappointed");
      this.hud?.setHudVisible(false);
      this.hud?.showLost(place, player.finishTime);
    }
  }

  private syncViews(dt: number): void {
    for (const racer of this.sim.racers) {
      const view = this.riders.get(racer.id);
      if (!view) continue;
      const pose = this.sim.worldOf(racer);
      view.root.position.copy(pose.position);
      view.root.rotation.y = pose.yaw;
      view.setSteerVisual(racer.steer, racer.tuck ? 1 : 0);
      view.update(dt, racer.crashed ? 0 : racer.speed);
      this.driveClip(view, racer);
    }
    for (const coin of this.course.coins) {
      const mesh = this.scene.getObjectByName(`coin-${this.course.coins.indexOf(coin)}`);
      if (mesh) mesh.visible = !coin.taken;
    }
  }

  private driveClip(view: RiderView, racer: Racer): void {
    if (racer.crashed) {
      view.play("Crash", 0.1);
      view.setFace("Surprised");
      return;
    }
    if (this.mode === "win" && racer.isPlayer) {
      view.play("Celebrate", 0.12);
      view.setFace("Excited");
      return;
    }
    if (this.mode === "countdown") {
      view.play(this.countdown < 0.8 ? "Push" : "Idle", 0.15);
      return;
    }
    if (racer.air) {
      view.play(view.clip === "Jump" && view.busy ? "Jump" : "Air", 0.12);
      return;
    }
    if (racer.landTimer > 0.05) {
      view.play("Land", 0.08);
      return;
    }
    if (racer.push > 0.05) {
      view.play("Push", 0.12);
      return;
    }
    if (racer.tuck) {
      view.play("Tuck", 0.14);
      return;
    }
    if (racer.steer < -0.28) view.play("CarveLeft", 0.14);
    else if (racer.steer > 0.28) view.play("CarveRight", 0.14);
    else view.play("Cruise", 0.16);
    if (this.mode === "lost" && racer.isPlayer) view.setFace("Worried");
    else view.setFace("Determined");
  }

  private snapCamera(): void {
    const player = this.sim.player;
    const pose = this.sim.worldOf(player);
    this.camPos.copy(pose.position).addScaledVector(pose.tangent, -6.4);
    this.camPos.y += 3.15;
    this.camLook.copy(pose.position).addScaledVector(pose.tangent, 8);
    this.camLook.y += 1.1;
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private render(dt: number): void {
    if (!this.renderer || !this.world) return;
    const player = this.sim.player;
    const pose = this.sim.worldOf(player);
    const back = 3.85 + clamp(player.speed, 0, 26) * 0.025;
    const sample = this.course.sample(player.s);
    const desired = pose.position.clone().addScaledVector(pose.tangent, -back).addScaledVector(sample.normal, -0.55);
    desired.y += 2.15 + (player.air ? 0.55 : 0);
    const look = pose.position.clone().addScaledVector(pose.tangent, 8.5);
    look.y += 1.15;
    this.camPos.lerp(desired, 1 - Math.exp(-6 * dt));
    this.camLook.lerp(look, 1 - Math.exp(-7 * dt));
    this.shake = Math.max(0, this.shake - dt);
    const shakeAmt = this.shake * 0.18;
    this.camera.position.copy(this.camPos);
    this.camera.position.x += (Math.random() - 0.5) * shakeAmt;
    this.camera.position.y += (Math.random() - 0.5) * shakeAmt;
    this.camera.lookAt(this.camLook);
    const targetFov = 56 + clamp(player.speed / 28, 0, 1) * 12 + (player.boost > 0 ? 3 : 0);
    this.camera.fov = damp(this.camera.fov, targetFov, 4, dt);
    this.camera.updateProjectionMatrix();
    this.world.follow(this.camera, pose.position);
    this.world.pulseBoosts(performance.now() / 1000);
    this.effects?.update(dt);
    this.renderer.render(this.scene, this.camera);
    const lines = document.querySelector<HTMLCanvasElement>("#speedlines");
    if (lines) drawSpeedLines(lines, player.speed, 28);
  }

  private installDebug(): void {
    window.__DL = {
      fps: () => this.fps,
      mode: () => this.mode,
      start: () => void this.beginRace(),
      autopilot: (on: boolean) => {
        this.autopilot = on;
      },
      state: () => ({
        mode: this.mode,
        time: this.sim.time,
        place: this.sim.placeOf("hero"),
        player: { ...this.sim.player },
        racers: this.sim.racers.map((racer) => {
          const pose = this.sim.worldOf(racer);
          const road = this.course.sample(racer.s).position;
          return { id: racer.id, s: racer.s, lat: racer.lat, crashed: racer.crashed, finished: racer.finished, x: +pose.position.x.toFixed(2), z: +pose.position.z.toFixed(2), roadX: +road.x.toFixed(2), roadZ: +road.z.toFixed(2) };
        }),
        length: this.course.length,
        rampStart: this.course.rampStart,
      }),
      wipeout: () => {
        this.sim.player.crashed = true;
        this.checkEnd();
      },
      finish: (place: number) => {
        const player = this.sim.player;
        player.finished = true;
        player.finishTime = this.sim.time > 20 ? this.sim.time : 51.36;
        this.sim.time = player.finishTime;
        player.s = this.course.finishS + 1;
        this.sim.racers.forEach((racer, index) => {
          if (racer.isPlayer) return;
          if (index < place) {
            racer.finished = true;
            racer.finishTime = player.finishTime - 1;
            racer.s = this.course.finishS + 2;
          } else {
            racer.s = player.s - 12;
          }
        });
        this.ended = false;
        this.mode = "race";
        this.checkEnd();
      },
      riderYaw: () => {
        const view = this.riders.get("hero");
        const rider = view?.boardRoot.children.find((child) => child !== view.boardRoot.children[0]);
        return { board: view?.boardRoot.rotation.y, rider: rider?.rotation.y, kids: view?.boardRoot.children.map((c) => c.type + ":" + c.name) };
      },
      skipTo: (s: number) => {
        this.sim.player.s = s;
        this.sim.running = true;
        this.mode = "race";
        this.hud?.showCountdown(null);
      },
    };
  }
}

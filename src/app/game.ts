import { CAMERA, ENVIRONMENTS, RENDERING } from "../config/rendering";
import * as THREE from "three";
import { RACE_RULES } from "../config/gameplay";
import { homeStateFromSave, type HomeScreen } from "../home/home";
import { GameAudio } from "../audio/audio";
import { RaceCourse } from "../race/course";
import { drawSpeedLines, Effects } from "../rendering/effects";
import { RaceHud } from "../race/hud";
import { starsForTime } from "../race/scoring";
import { RaceInput } from "../race/input";
import { clamp } from "../shared/math";
import { RaceSim, type Racer } from "../race/race";
import { RiderView, type RiderClip } from "../rendering/rider";
import { loadSave, writeSave, type SaveData } from "../persistence/save";
import { RaceWorld } from "../rendering/world";

import { RaceCamera } from "../rendering/camera";
import { FrameDiagnostics, installDebug, type DebugShot } from "./debug";
import { PLAYABLE_LEVEL } from "../content/levels";
import { CHARACTERS, SKATEBOARDS } from "../content/equipment";
import { RACE_ROSTER } from "../content/roster";

export class Game {
  private readonly debug = new URLSearchParams(location.search).has("debug");
  private save: SaveData = loadSave();
  private readonly audio = new GameAudio();
  private readonly course = new RaceCourse(PLAYABLE_LEVEL.course);
  private readonly sim = new RaceSim(this.course);
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private readonly raceCamera = new RaceCamera();
  private world: RaceWorld | null = null;
  private effects: Effects | null = null;
  private riders = new Map<string, RiderView>();
  private input: RaceInput | null = null;
  private hud: RaceHud | null = null;
  private mode: "boot" | "home" | "countdown" | "race" | "pause" | "wipeout" | "lost" | "win" = "boot";
  private countdown = 0;
  private last = performance.now();
  private readonly diagnostics = new FrameDiagnostics();
  private autopilot = false;
  private runCoins = 0;
  private ended = false;
  private readonly debugShot: DebugShot = { locked: false, clip: null };
  private suppressPlayUntil = 0;

  constructor(private readonly home: HomeScreen) {}

  async start(): Promise<void> {
    this.audio.muted = this.save.muted;
    this.bindHome();
    await this.loadRiders();
    this.buildRaceView();
    this.showHome();
    const boot = document.getElementById("boot-screen");
    if (boot) boot.hidden = true;
    if (this.debug) {
      installDebug({
        sim: this.sim,
        course: this.course,
        scene: this.scene,
        camera: this.raceCamera,
        riders: this.riders,
        hud: this.hud,
        shot: this.debugShot,
        fps: () => this.diagnostics.fps,
        mode: () => this.mode,
        beginRace: () => this.beginRace(),
        setAutopilot: (on) => { this.autopilot = on; },
        clearEnded: () => { this.ended = false; },
        enterRace: () => { this.mode = "race"; },
        checkEnd: () => this.checkEnd(),
        syncViews: (dt) => this.syncViews(dt),
        snapCamera: () => this.snapCamera(),
        renderShot: () => this.renderer?.render(this.scene, this.raceCamera.camera),
      });
    }
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  private bindHome(): void {
    this.home.setState(homeStateFromSave(this.save));
    this.home.onPlay = () => {
      // NEXT hides the race overlay and can leave PLAY under the same finger.
      // Swallow that delayed click so returning home does not start another race.
      if (performance.now() < this.suppressPlayUntil) return;
      this.audio.unlock();
      void this.beginRace();
    };
  }

  private async loadRiders(): Promise<void> {
    await Promise.all(RACE_ROSTER.map(async ({ id, character, board }) => {
      const { model, boardTint } = CHARACTERS[character];
      const rider = new RiderView(id, boardTint);
      await rider.load(model, SKATEBOARDS[board].model);
      this.riders.set(id, rider);
      this.scene.add(rider.root);
    }));
  }

  private buildRaceView(): void {
    const stage = document.getElementById("race-stage")!;
    const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
    const ui = document.querySelector<HTMLElement>("#race-ui")!;
    const low = this.save.lowQuality || new URLSearchParams(location.search).get("quality") === "low";
    this.save.lowQuality = low;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !low,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? RENDERING.dpr.low : RENDERING.dpr.high));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = RENDERING.exposure;
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(RENDERING.clearColor, 1);

    const environment = ENVIRONMENTS[PLAYABLE_LEVEL.environment];
    const { color, near, lowFar, highFar } = environment.fog;
    this.scene.fog = new THREE.Fog(color, near, low ? lowFar : highFar);
    this.world = new RaceWorld(this.course, { low }, environment);
    this.scene.add(this.world.group);
    this.effects = new Effects(low);
    this.scene.add(this.effects.group);

    this.input = new RaceInput(stage);
    this.hud = new RaceHud(ui, {
      onRetry: () => void this.beginRace(),
      onNext: () => {
        this.showHome();
        this.suppressPlayUntil = performance.now() + RACE_RULES.nextTapGuardMs;
      },
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onQuality: () => this.toggleQuality(),
    }, this.sim.racers.length);

    const resize = () => this.resize();
    window.addEventListener("resize", resize);
    this.resize();
  }

  private resize(): void {
    const stage = document.getElementById("race-stage")!;
    const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
    const lines = document.querySelector<HTMLCanvasElement>("#speedlines")!;
    const w = stage.clientWidth || window.innerWidth;
    const h = stage.clientHeight || window.innerHeight;
    this.raceCamera.resize(w, h);
    this.renderer?.setSize(w, h, false);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, RENDERING.dpr.speedLines);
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
    this.home.setState(homeStateFromSave(this.save));
    this.audio.setSpeed(0, 1);
  }

  private async beginRace(): Promise<void> {
    this.sim.reset();
    this.runCoins = this.save.coins;
    this.ended = false;
    this.autopilot = false;
    this.debugShot.locked = false;
    this.debugShot.clip = null;
    this.input?.reset();
    this.mode = "countdown";
    this.countdown = RACE_RULES.countdown.start;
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
    this.effects?.clear();
    this.raceCamera.setShake(0);
    for (const rider of this.riders.values()) rider.resetPose();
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
    const dt = clamp(rawDt, 0, RACE_RULES.maxFrameSeconds);
    this.last = now;
    this.diagnostics.update(rawDt);

    if (this.debugShot.locked) {
      this.renderer?.render(this.scene, this.raceCamera.camera);
      requestAnimationFrame(this.frame);
      return;
    }

    if (this.mode === "countdown") {
      this.countdown -= dt;
      const { three, two, one, end } = RACE_RULES.countdown;
      const label = this.countdown > three ? "3" : this.countdown > two ? "2" : this.countdown > one ? "1" : "GO";
      this.hud?.showCountdown(label);
      if (this.countdown <= end) {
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
      this.audio.setSpeed(this.sim.player.speed, RENDERING.maxVisualSpeed);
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
        this.raceCamera.setShake(CAMERA.shake.bump);
        this.audio.carve(1);
      } else if (event.type === "coin") {
        this.audio.ui();
        this.effects?.coin(pose.position);
      } else if (event.type === "crash" && event.id === "hero") {
        this.audio.crash();
        this.raceCamera.setShake(CAMERA.shake.crash);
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
      const stars = this.save.levels[String(PLAYABLE_LEVEL.id)]?.stars ?? 0;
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
      const prev = this.save.levels[String(PLAYABLE_LEVEL.id)];
      const best = prev.bestTime === null || player.finishTime < prev.bestTime;
      const gained = RACE_RULES.reward.finish + stars * RACE_RULES.reward.perStar + this.sim.coins * RACE_RULES.reward.perPickup;
      this.save.coins += gained;
      this.save.levels[String(PLAYABLE_LEVEL.id)] = {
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
      this.hud?.showWin(PLAYABLE_LEVEL.id, player.finishTime, stars, gained, best);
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
      if (this.debugShot.clip) view.play(this.debugShot.clip as RiderClip, 0);
      else this.driveClip(view, racer);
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
    this.raceCamera.snap(this.sim.worldOf(this.sim.player));
  }

  private render(dt: number): void {
    if (!this.renderer || !this.world) return;
    const player = this.sim.player;
    const pose = this.sim.worldOf(player);
    this.raceCamera.track(pose, this.course.sample(player.s).normal, player, dt);
    this.world.follow(this.raceCamera.camera, pose.position);
    this.world.pulseBoosts(performance.now() / 1000);
    this.effects?.update(dt);
    this.renderer.render(this.scene, this.raceCamera.camera);
    const lines = document.querySelector<HTMLCanvasElement>("#speedlines");
    if (lines) drawSpeedLines(lines, player.speed, RENDERING.maxVisualSpeed);
  }
}

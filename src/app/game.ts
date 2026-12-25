import { CAMERA, COIN_EFFECTS, ENVIRONMENTS, RENDERING } from "../config/rendering";
import * as THREE from "three";
import { PHYSICS, RACE_RULES } from "../config/gameplay";
import { homeStateFromSave, type HomeScreen } from "../home/home";
import { GameAudio } from "../audio/audio";
import { RaceCourse } from "../race/course";
import { drawSpeedLines, Effects, poseAttractedCoin } from "../rendering/effects";
import { RaceHud } from "../race/hud";
import { starsForTime } from "../race/scoring";
import { RaceInput } from "../race/input";
import { clamp } from "../shared/math";
import { RaceSim, type Racer } from "../race/race";
import { RiderView, type RiderClip } from "../rendering/rider";
import { changeSpeedBoosterQuantity, loadSave, writeSave, type SaveData } from "../persistence/save";
import { RaceWorld } from "../rendering/world";
import { loadAlpineAssets } from "../rendering/alpineAssets";

import { RaceCamera } from "../rendering/camera";
import { debugPlayerBoard, FrameDiagnostics, installDebug, type DebugShot } from "./debug";
import { PLAYABLE_LEVEL } from "../content/levels";
import { ROAD_DEBUG_COURSE } from "../content/roadDebug";
import { POWER_UP_TEST_COURSE, POWER_UP_TEST_SPEED_BOOSTERS } from "../content/powerUpTest";
import { CHARACTERS, SKATEBOARDS } from "../content/equipment";
import { RACE_ROSTER } from "../content/roster";

export class Game {
  private readonly params = new URLSearchParams(location.search);
  private readonly debug = this.params.has("debug");
  private readonly roadTest = this.debug && this.params.get("course") === "road";
  private readonly powerUpTest = this.debug && !this.roadTest && this.params.has("boosters");
  private save: SaveData = loadSave();
  private readonly audio = new GameAudio();
  private readonly course = new RaceCourse(this.roadTest ? ROAD_DEBUG_COURSE
    : this.powerUpTest ? POWER_UP_TEST_COURSE : PLAYABLE_LEVEL.course);
  private readonly sim = new RaceSim(this.course, debugPlayerBoard(this.params));
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private readonly raceCamera = new RaceCamera();
  private world: RaceWorld | null = null;
  private effects: Effects | null = null;
  private riders = new Map<string, RiderView>();
  private input: RaceInput | null = null;
  private hud: RaceHud | null = null;
  private mode: "boot" | "home" | "countdown" | "race" | "pause" | "lost" | "win" = "boot";
  private countdown: number = RACE_RULES.countdown.end;
  private last = performance.now();
  private readonly diagnostics = new FrameDiagnostics();
  private autopilot = false;
  private runCoins = 0;
  private testSpeedBoosters = 0;
  private readonly coinViews: { mesh: THREE.Object3D; origin: THREE.Vector3; index: number }[] = [];
  private readonly previousCoinPosition = new THREE.Vector3();
  private speedLines: HTMLCanvasElement | null = null;
  private ended = false;
  private readonly debugShot: DebugShot = { locked: false, clip: null };
  private suppressPlayUntil = 0;

  constructor(private readonly home: HomeScreen) {}

  async start(): Promise<void> {
    this.audio.muted = this.save.muted;
    this.bindHome();
    await Promise.all([this.loadRiders(), this.buildRaceView()]);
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
    await Promise.all(RACE_ROSTER.map(async ({ id, character, isPlayer, board }) => {
      const { model, boardTint } = CHARACTERS[character];
      const rider = new RiderView(id, boardTint);
      await rider.load(model, SKATEBOARDS[isPlayer ? this.sim.player.board : board].model);
      this.riders.set(id, rider);
      this.scene.add(rider.root);
    }));
  }

  private async buildRaceView(): Promise<void> {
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
    const roadUrls = this.course.sections.flatMap(section => section.asset ? [section.asset.url] : []);
    const assets = await loadAlpineAssets(low, this.renderer.capabilities.getMaxAnisotropy(), roadUrls);
    this.world = new RaceWorld(this.course, { low }, environment, assets);
    this.scene.add(this.world.group);
    this.course.coins.forEach((_, index) => {
      const mesh = this.world?.group.getObjectByName("coin-" + index);
      if (mesh) this.coinViews.push({ mesh, origin: mesh.position.clone(), index });
    });
    this.speedLines = document.querySelector<HTMLCanvasElement>("#speedlines");
    this.effects = new Effects(low);
    this.scene.add(this.effects.group);

    this.input = new RaceInput(stage, this.activateSpeedBooster);
    this.hud = new RaceHud(ui, {
      onRetry: () => void this.beginRace(),
      onNext: () => {
        this.showHome();
        this.suppressPlayUntil = performance.now() + RACE_RULES.nextTapGuardMs;
      },
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onQuality: () => this.toggleQuality(),
      onSpeedBooster: this.activateSpeedBooster,
    }, this.sim.racers.length, this.roadTest);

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
    if (this.powerUpTest) this.testSpeedBoosters = POWER_UP_TEST_SPEED_BOOSTERS;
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
    this.updatePowerUpHud();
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
    this.input?.reset();
    this.updatePowerUpHud();
    this.audio.setSpeed(0, RENDERING.maxVisualSpeed);
    this.hud?.showPause(this.save.lowQuality);
  }

  private resume(): void {
    if (this.mode !== "pause") return;
    this.mode = "race";
    this.hud?.hideOverlay();
    this.updatePowerUpHud();
  }

  private activateSpeedBooster = (): void => {
    if (this.mode !== "race" || this.debugShot.locked) return;
    if (!this.sim.activateSpeedBooster(this.speedBoosterQuantity, this.spendSpeedBooster)) return;
    const { position, tangent } = this.sim.worldOf(this.sim.player);
    this.effects?.speedBooster(position, tangent);
    this.updatePowerUpHud();
  };

  private get speedBoosterQuantity(): number {
    return this.roadTest ? 0 : this.powerUpTest ? this.testSpeedBoosters : this.save.inventory.speedBoosters;
  }

  private spendSpeedBooster = (): boolean => {
    if (!this.powerUpTest) return changeSpeedBoosterQuantity(this.save, -1);
    this.testSpeedBoosters--;
    return true;
  };

  private updatePowerUpHud(): void {
    const quantity = this.speedBoosterQuantity;
    this.hud?.updatePowerUps(this.sim.player, quantity, this.mode === "race" && this.sim.canActivateSpeedBooster(quantity));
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
      const { three, two, one } = RACE_RULES.countdown;
      const label = this.countdown > three ? "3" : this.countdown > two ? "2" : this.countdown > one ? "1" : "GO";
      this.hud?.showCountdown(label);
      if (this.countdown <= one) {
        this.input?.reset();
        this.mode = "race";
        this.sim.start();
      }
      this.syncViews(dt);
      this.hud?.update(0, this.sim.placeOf("hero"), this.runCoins, this.sim.player);
      this.render(dt);
    } else if (this.mode === "race") {
      if (this.countdown > RACE_RULES.countdown.end) {
        this.countdown -= dt;
        if (this.countdown <= RACE_RULES.countdown.end) this.hud?.showCountdown(null);
      }
      const input = this.input?.consume() ?? { steer: 0 };
      this.sim.update(dt, input, this.autopilot);
      this.handleEvents();
      this.syncViews(dt);
      const player = this.sim.player;
      this.hud?.update(player.finished ? player.finishTime : this.sim.time, player.place, this.runCoins + this.sim.coins, player);
      this.updatePowerUpHud();
      this.audio.setSpeed(this.sim.player.speed, RENDERING.maxVisualSpeed);
      this.checkEnd();
      this.render(dt);
    } else if (this.mode === "win" || this.mode === "lost" || this.mode === "pause") {
      if (this.mode !== "pause") this.syncViews(dt);
      this.render(this.mode === "pause" ? 0 : dt);
    }

    requestAnimationFrame(this.frame);
  };

  private handleEvents(): void {
    const player = this.sim.player;
    const pose = this.sim.worldOf(player);
    let collectedCoin = false;
    for (const event of this.sim.events) {
      if (event.id !== "hero") continue;
      if (event.type === "boost") {
        this.audio.boost();
        this.effects?.boost(pose.position);
      } else if (event.type === "magnet") {
        this.effects?.magnet(pose.position);
      } else if (event.type === "land") {
        this.effects?.land(pose.position);
      } else if (event.type === "bump") {
        this.raceCamera.setShake(CAMERA.shake.bump);
        this.effects?.land(pose.position);
        this.audio.carve(1);
      } else if (event.type === "nearMiss") {
        this.effects?.boost(pose.position);
      } else if (event.type === "finish" && player.place === 1) {
        this.effects?.confetti(pose.position.clone().addScaledVector(pose.tangent, 0.9));
      } else if (event.type === "coin") {
        collectedCoin = true;
        const momentum = pose.tangent.clone().multiplyScalar(event.attracted ? player.speed * COIN_EFFECTS.collection.riderCarry : 0);
        this.effects?.coin(event.position, momentum);
      } else if (event.type === "crash" && event.id === "hero") {
        this.audio.crash();
        this.raceCamera.setShake(CAMERA.shake.crash);
        this.effects?.wipeout(pose.position);
      }
    }
    if (collectedCoin) {
      this.audio.ui();
      this.hud?.flashCoinReward();
    }
    if (player.speed > 10 && !player.air && !player.crashed) this.effects?.dust(pose.position, player.speed);
  }

  private checkEnd(): void {
    if (this.ended) return;
    const player = this.sim.player;
    if (!player.finished || player.finishElapsed < PHYSICS.finish.sequenceSeconds) return;
    this.ended = true;
    const place = player.place;
    this.audio.setSpeed(0, RENDERING.maxVisualSpeed);
    if (place === 1) {
      this.mode = "win";
      const stars = starsForTime(player.finishTime);
      const prev = this.save.levels[String(PLAYABLE_LEVEL.id)];
      const best = prev.bestTime === null || player.finishTime < prev.bestTime;
      const gained = RACE_RULES.reward.finish + stars * RACE_RULES.reward.perStar + this.sim.coins * RACE_RULES.reward.perPickup;
      if (!this.powerUpTest && !this.roadTest) {
        this.save.coins += gained;
        this.save.levels[String(PLAYABLE_LEVEL.id)] = {
          stars: Math.max(prev.stars, stars),
          bestTime: best ? player.finishTime : prev.bestTime,
          status: "completed",
        };
        writeSave(this.save);
      }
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
    if (this.roadTest) {
      const s = this.sim.player.s;
      const section = this.course.sectionAt(s);
      if (section) this.hud?.updateRoad(section.name, this.course.sample(s));
    }
    for (const racer of this.sim.racers) {
      const view = this.riders.get(racer.id);
      if (!view) continue;
      const pose = this.sim.worldOf(racer);
      view.root.position.copy(pose.position);
      view.root.rotation.y = pose.yaw;
      const phase = this.sim.pushPhase(racer);
      const braking = racer.braking === "foot";
      const sectioned = this.course.sections.length > 0;
      const pitch = racer.air
        ? -clamp(racer.vy / Math.max(racer.speed, 5), -RENDERING.rider.airPitch, RENDERING.rider.airPitch)
        : sectioned ? -Math.asin(pose.tangent.y) : Math.atan2(
          this.course.groundHeight(Math.max(0, racer.s - 0.37), racer.lat)
            - this.course.groundHeight(Math.min(this.course.length, racer.s + 0.37), racer.lat), 0.74,
        );
      const steer = racer.crashed ? 0 : racer.steer + racer.impactLean * racer.contactCooldown / PHYSICS.collision.cooldown;
      view.setSteerVisual(steer, racer.braking === "slide", pitch, racer.rampAir, dt, racer.air ? 0 : pose.bank);
      if (this.debugShot.clip) {
        view.play(this.debugShot.clip as RiderClip, 0);
        view.update(dt, racer.speed);
        continue;
      }
      this.driveClip(view, racer, phase);
      if (braking || (phase >= 0 && this.mode !== "countdown" && !racer.crashed)) {
        // Simulation board height sits 1 cm above the rendered road surface.
        const heightAt = (forward: number, lateral: number) => {
          if (!sectioned) return this.course.groundHeight(racer.s + forward, racer.lat + lateral) - 0.01;
          const foot = pose.position.clone().addScaledVector(pose.normal, lateral);
          foot.x += Math.sin(pose.yaw) * forward;
          foot.z += Math.cos(pose.yaw) * forward;
          const { s, lat } = this.course.projectPosition(racer.s, foot);
          return this.course.groundHeight(s, lat) - 0.01;
        };
        const foot = braking ? view.brakeFoot(dt, heightAt) : view.pushFoot(phase, heightAt);
        view.update(dt, racer.speed, foot);
      } else {
        const finish = racer.finished && !racer.air ? { place: racer.place, elapsed: racer.finishElapsed } : undefined;
        view.update(dt, racer.speed, undefined, finish);
      }
    }
    for (const { mesh, origin, index } of this.coinViews) {
      const coin = this.course.coins[index];
      mesh.visible = !coin.taken;
      if (coin.attraction) {
        this.previousCoinPosition.copy(mesh.position);
        poseAttractedCoin(mesh, coin.attraction);
        this.effects?.addCoinTrail(mesh.position, this.previousCoinPosition);
      } else {
        mesh.position.copy(origin);
        mesh.rotation.y = 0;
      }
    }
    this.effects?.commitCoinTrails();
  }

  private driveClip(view: RiderView, racer: Racer, phase: number): void {
    if (racer.crashed && !racer.remounting) {
      view.play("Crash", 0.08);
      view.setFace("Surprised");
      return;
    }
    if (racer.remounting) {
      view.play("Idle", 0.25);
      view.setFace("Worried");
      return;
    }
    if (racer.finished && !racer.air) {
      if (racer.place === 1 || (racer.place === 2 && racer.finishElapsed < 1.15)) {
        view.play("Celebrate", 0.12);
        view.setFace(racer.place === 1 ? "Excited" : "Neutral");
      } else {
        view.play("Cruise", 0.3);
        view.setFace(racer.place === 4 ? "Disappointed" : "Neutral");
      }
      return;
    }
    view.setFace("Determined");
    if (this.mode === "countdown") {
      view.play(this.countdown < 1.1 ? "Tuck" : "Idle", 0.22);
    } else if (racer.air) {
      view.play(racer.jumpTimer > 0 ? "Jump" : "Air", 0.12);
    } else if (racer.landTimer > 0.05) {
      view.play("Land", 0.08);
    } else if (phase >= 0) {
      view.samplePush(phase);
    } else if (racer.braking === "foot") {
      view.samplePush(PHYSICS.launch.contactStart);
    } else if (racer.tuck) {
      view.play("Tuck", 0.18);
    } else if (racer.steer > 0.28) {
      view.play("CarveLeft", 0.14);
    } else if (racer.steer < -0.28) {
      view.play("CarveRight", 0.14);
    } else {
      view.play("Cruise", 0.18);
    }
  }

  private snapCamera(): void {
    this.raceCamera.snap(this.sim.worldOf(this.sim.player));
  }

  private render(dt: number): void {
    if (!this.renderer || !this.world) return;
    const player = this.sim.player;
    const pose = this.sim.worldOf(player);
    this.raceCamera.track(pose, pose.normal, player, dt);
    this.world.follow(this.raceCamera.camera, pose.position);
    this.world.pulseBoosts(performance.now() / 1000);
    this.world.animateMagnets(this.sim.time + Math.max(0, RACE_RULES.countdown.start - this.countdown));
    this.effects?.showMagnetField(pose.position, player.magnet > 0 && !player.crashed, this.sim.time);
    this.effects?.update(dt);
    this.renderer.render(this.scene, this.raceCamera.camera);
    if (this.speedLines) drawSpeedLines(this.speedLines, player.speed, RENDERING.maxVisualSpeed, player.speedBooster > 0);
  }
}

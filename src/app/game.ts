import { CAMERA, COIN_EFFECTS, ENVIRONMENTS, RENDERING } from "../config/rendering";
import * as THREE from "three";
import { PHYSICS, RACE_RULES } from "../config/gameplay";
import { landingFrame } from "../race/stages";
import { homeStateFromSave, type HomeScreen } from "../home/home";
import { GameAudio } from "../audio/audio";
import { RaceCourse } from "../race/course";
import { drawSpeedLines, Effects } from "../rendering/effects";
import { RaceHud } from "../race/hud";
import { starsForPlace } from "../race/scoring";
import { RaceInput } from "../race/input";
import { clamp } from "../shared/math";
import { RaceSim } from "../race/race";
import { RiderView, type RiderClip } from "../rendering/rider";
import { changeSpeedBoosterQuantity, loadSave, withSaveLock, writeSave, type SaveData, type SaveSlot } from "../persistence/save";
import { equippedBoard, transactEquipment } from "../persistence/equipment";
import { RaceWorld } from "../rendering/world";
import { loadAlpineAssets } from "../rendering/alpineAssets";

import { RaceCamera } from "../rendering/camera";
import { debugPlayerSetup, debugRaceSpeedLimit, debugRivalCount, FrameDiagnostics, installDebug, type DebugShot } from "./debug";
import { PLAYABLE_LEVEL } from "../content/levels";
import { ROAD_DEBUG_COURSE, zoneDebugCourse } from "../content/roadDebug";
import { POWER_UP_TEST_COURSE, POWER_UP_TEST_SPEED_BOOSTERS } from "../content/powerUpTest";
import { CHARACTERS, SKATEBOARDS, boardRating, qualifyEquipment, type BoardSetup, type SkateboardId } from "../content/equipment";
import { EQUIPMENT_TEST } from "../content/equipmentTest";

export class Game {
  private readonly params = new URLSearchParams(location.search);
  private readonly debug = this.params.has("debug");
  private readonly roadTest = this.debug && this.params.get("course") === "road";
  private readonly zoneTest = this.debug && this.params.get("course") === "zones";
  private readonly powerUpTest = this.debug && !this.roadTest && (this.zoneTest || this.params.has("boosters"));
  private readonly equipmentTest = this.zoneTest ? this.params.get("equipment") : null;
  private readonly saveSlot: SaveSlot = this.equipmentTest === "soft" || this.equipmentTest === "hard"
    ? (this.params.get("wallet") === "low" ? "equipmentLow" : "equipment") : "production";
  private readonly garageEnabled = !this.debug || this.saveSlot !== "production";
  private readonly qualification = this.equipmentTest === "hard" || this.equipmentTest === "soft"
    ? EQUIPMENT_TEST.qualification[this.equipmentTest] : this.debug ? undefined : PLAYABLE_LEVEL.equipment;
  private save: SaveData = loadSave(this.saveSlot);
  private readonly lowQuality = this.params.get("quality") === "low" || (this.save.lowQuality && !(this.debug && this.params.get("quality") === "high"));
  private readonly audio = new GameAudio();
  private readonly course = new RaceCourse(this.zoneTest ? zoneDebugCourse(debugRivalCount(this.params), this.params.get("stages") === "1") : this.roadTest ? ROAD_DEBUG_COURSE
    : this.powerUpTest ? POWER_UP_TEST_COURSE : PLAYABLE_LEVEL.course);
  private readonly requestedSpeedLimit = debugRaceSpeedLimit(this.params);
  private readonly sim = new RaceSim(this.course, this.selectedBoard(),
    this.course.gaps.some(gap => (this.requestedSpeedLimit ?? Infinity) < gap.definition.speed[0])
      ? undefined : this.requestedSpeedLimit);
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
  private readonly footContact = new THREE.Vector3();
  private speedLines: HTMLCanvasElement | null = null;
  private ended = false;
  private readonly debugShot: DebugShot = { locked: false, clip: null };
  private suppressPlayUntil = 0;
  private startingRace = false;
  private run = 0;

  constructor(private readonly home: HomeScreen) {}

  async start(): Promise<void> {
    this.audio.muted = this.save.muted;
    this.bindHome();
    await Promise.all([this.loadRiders(), this.buildRaceView()]);
    this.showHome();
    const boot = document.getElementById("boot-screen");
    if (boot) boot.hidden = true;
    if (this.garageEnabled) {
      window.addEventListener("storage", event => {
        if (this.mode !== "home" || event.storageArea !== localStorage) return;
        this.save = loadSave(this.saveSlot);
        this.refreshHome();
      });
    }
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
    this.refreshHome();
    if (this.garageEnabled) {
      this.home.onEquipment = async action => {
        const result = await transactEquipment(this.saveSlot, action);
        this.save = result.save;
        this.refreshHome();
        return { ok: result.ok, message: result.message };
      };
    }
    this.home.onPlay = () => {
      // NEXT hides the race overlay and can leave PLAY under the same finger.
      // Swallow that delayed click so returning home does not start another race.
      if (performance.now() < this.suppressPlayUntil) return;
      this.audio.unlock();
      void this.beginRace();
    };
  }

  private selectedBoard(): BoardSetup | undefined {
    return this.garageEnabled ? equippedBoard(this.save) : debugPlayerSetup(this.params);
  }

  private refreshHome(): void {
    this.home.setState(homeStateFromSave(this.save, this.garageEnabled, this.qualification, this.saveSlot !== "production"));
  }

  private async loadRiders(): Promise<void> {
    await Promise.all(this.sim.racers.map(({ id, character, board }) => this.loadRider(id, character, board)));
  }

  private async loadRider(id: string, character: keyof typeof CHARACTERS, board: SkateboardId): Promise<void> {
    const { model, boardTint } = CHARACTERS[character];
    const rider = new RiderView(id, boardTint);
    await rider.load(model, SKATEBOARDS[board].model);
    this.riders.get(id)?.root.removeFromParent();
    this.riders.set(id, rider);
    this.scene.add(rider.root);
  }

  private async buildRaceView(): Promise<void> {
    const stage = document.getElementById("race-stage")!;
    const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
    const ui = document.querySelector<HTMLElement>("#race-ui")!;
    const low = this.lowQuality;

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
    this.world = new RaceWorld(this.course, { low }, environment, assets, this.scene.fog);
    this.scene.add(this.world.group);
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
    if (this.garageEnabled) this.save = loadSave(this.saveSlot);
    document.body.classList.remove("racing");
    const home = document.getElementById("home-screen");
    const stage = document.getElementById("race-stage");
    if (home) home.hidden = false;
    if (stage) stage.hidden = true;
    this.hud?.hideOverlay();
    this.hud?.setHudVisible(false);
    this.refreshHome();
    this.audio.setSpeed(0);
  }

  private async beginRace(): Promise<void> {
    if (this.startingRace) return;
    let setup: BoardSetup | undefined;
    if (this.garageEnabled) {
      this.save = loadSave(this.saveSlot);
      setup = equippedBoard(this.save);
      const rating = boardRating(setup);
      const qualification = qualifyEquipment(rating, this.qualification);
      if (!qualification.allowed) {
        this.refreshHome();
        this.home.notice?.("Upgrade your skateboard or equip a stronger board.");
        return;
      }
    }
    this.startingRace = true;
    try {
      const { player } = this.sim;
      if (setup && this.riders.has(player.id) && SKATEBOARDS[player.board].model !== SKATEBOARDS[setup.board].model) {
        await this.loadRider(player.id, player.character, setup.board);
      }
      this.enterCountdown(setup);
    } catch (error) {
      this.home.notice?.("The race could not start. Try again.");
      console.error(error);
    } finally {
      this.startingRace = false;
    }
  }

  private enterCountdown(setup?: BoardSetup): void {
    this.sim.reset(setup);
    this.run++;
    if (this.debug) this.testSpeedBoosters = this.powerUpTest ? POWER_UP_TEST_SPEED_BOOSTERS : this.save.inventory.speedBoosters;
    this.runCoins = this.debug ? 0 : this.save.coins;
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
    this.home.closeGarage?.();
    if (home) home.hidden = true;
    if (stage) stage.hidden = false;
    this.resize();
    this.hud?.hideOverlay();
    this.hud?.setHudVisible(true);
    this.hud?.showCountdown("3");
    this.updatePowerUpHud();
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
    this.audio.setSpeed(0);
    this.hud?.showPause(this.lowQuality);
  }

  private resume(): void {
    if (this.mode !== "pause") return;
    this.mode = "race";
    this.hud?.hideOverlay();
    this.updatePowerUpHud();
  }

  private activateSpeedBooster = (): void => {
    if (this.mode !== "race" || this.debugShot.locked) return;
    if (this.debug) {
      this.applySpeedBooster();
      return;
    }
    const run = this.run;
    void Promise.resolve(withSaveLock("production", () => {
      if (this.run !== run || this.mode !== "race" || this.debugShot.locked) return;
      this.save = loadSave();
      this.applySpeedBooster();
      this.updatePowerUpHud();
    })).catch(() => this.updatePowerUpHud());
  };

  private applySpeedBooster(): void {
    if (!this.sim.activateSpeedBooster(this.speedBoosterQuantity, this.spendSpeedBooster)) return;
    const { position, tangent } = this.sim.worldOf(this.sim.player);
    this.effects?.speedBooster(position, tangent);
    this.updatePowerUpHud();
  }

  private get speedBoosterQuantity(): number {
    return this.roadTest ? 0 : this.debug ? this.testSpeedBoosters : this.save.inventory.speedBoosters;
  }

  private spendSpeedBooster = (): boolean => {
    if (!this.debug) return changeSpeedBoosterQuantity(this.save, -1);
    this.testSpeedBoosters--;
    return true;
  };

  private updatePowerUpHud(): void {
    const quantity = this.speedBoosterQuantity;
    this.hud?.updatePowerUps(this.sim.player, quantity, this.mode === "race" && this.sim.canActivateSpeedBooster(quantity));
  }

  private async toggleQuality(): Promise<void> {
    if (this.debug) {
      this.params.set("quality", this.lowQuality ? "high" : "low");
      location.search = this.params.toString();
      return;
    }
    try {
      await withSaveLock("production", () => writeSave({ ...loadSave(), lowQuality: !this.lowQuality }));
      location.reload();
    } catch (error) {
      console.error(error);
    }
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
      this.audio.setSpeed(this.sim.player.speed);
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
        const carry = event.attracted ? player.speed * COIN_EFFECTS.collection.riderCarry : 0;
        this.effects?.coin(event.position, pose.tangent, carry, event.airborne);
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
    const { place, finishTime } = player;
    const stars = starsForPlace(place);
    const level = String(PLAYABLE_LEVEL.id);
    const gained = stars > 0
      ? RACE_RULES.reward.finish + stars * RACE_RULES.reward.perStar + this.sim.coins * RACE_RULES.reward.perPickup
      : 0;
    const finish = (persist: boolean) => {
      if (persist) this.save = loadSave();
      const previous = this.save.levels[level];
      const best = previous.bestTime === null || finishTime < previous.bestTime;
      if (persist && (stars > 0 || best)) {
        const nextSave: SaveData = {
          ...this.save,
          coins: Math.min(Number.MAX_SAFE_INTEGER, this.save.coins + gained),
          levels: {
            ...this.save.levels,
            [level]: {
              ...previous,
              stars: Math.max(previous.stars, stars),
              bestTime: best ? finishTime : previous.bestTime,
              status: stars > 0 ? "completed" : previous.status,
            },
          },
        };
        writeSave(nextSave);
        this.save = nextSave;
      }
      this.showResult(place, finishTime, stars, gained, best);
    };
    if (this.debug) finish(false);
    else {
      const retryResult = (error: unknown) => {
        console.error(error);
        this.showResult(place, finishTime, stars, 0, false);
      };
      try {
        void Promise.resolve(withSaveLock("production", () => finish(true))).catch(retryResult);
      } catch (error) {
        retryResult(error);
      }
    }
  }

  private showResult(place: number, finishTime: number, stars: number, gained: number, best: boolean): void {
    this.audio.setSpeed(0);
    this.hud?.setHudVisible(false);
    if (stars > 0) {
      this.mode = "win";
      this.audio.star(stars);
      this.hud?.showWin(PLAYABLE_LEVEL.id, place, finishTime, stars, gained, best);
    } else {
      this.mode = "lost";
      this.riders.get("hero")?.setFace("Disappointed");
      this.hud?.showLost(place, finishTime, best);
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
      const gap = racer.gapFlight?.gap;
      const landing = gap && landingFrame(gap, pose.position);
      const surface = pose.surface ?? (gap && landing
        ? this.course.surfaceSlopes(gap.end + clamp(landing.distance, 0, gap.definition.landing.length), landing.lat, pose.yaw)
        : this.course.surfaceSlopes(racer.s, racer.lat, pose.yaw));
      const riderArt = RENDERING.rider;
      const pitchBlend = racer.rampAir && racer.vy < 0
        ? 1 - THREE.MathUtils.smoothstep(landing?.height ?? racer.y - this.course.groundHeight(racer.s, racer.lat), 0, riderArt.touchdownBlendHeight) : 0;
      const airPitch = racer.air
        ? THREE.MathUtils.lerp(-clamp(racer.vy / Math.max(racer.speed, 5), -riderArt.airPitch, riderArt.airPitch),
          -Math.atan(surface.forward), pitchBlend)
        : null;
      const ramp = this.course.ramps.find(candidate => racer.s >= candidate.start - riderArt.rampApproachMetres && racer.s <= candidate.end);
      const upcoming = this.course.gaps[racer.nextGap];
      const gapPrepare = upcoming && racer.s >= upcoming.rampStart && racer.s <= upcoming.start
        ? THREE.MathUtils.smoothstep(racer.s, upcoming.rampStart, upcoming.start) : 0;
      const prepare = ramp && !racer.air && !racer.crashed && !racer.finished && this.mode !== "countdown"
        && racer.speed > PHYSICS.ramp.minSpeed && this.course.rampSurface(ramp, ramp.end, racer.lat) > 0
        ? THREE.MathUtils.smoothstep(racer.s, Math.max(ramp.start, ramp.end - riderArt.rampApproachMetres), ramp.end) : 0;
      const deflection = (racer.deflection?.lateralSpeed ?? 0) / PHYSICS.collision.deflectionSpeed;
      const impact = racer.impactLean * racer.contactCooldown / PHYSICS.collision.cooldown;
      const steer = racer.crashed ? 0 : clamp(racer.steer + impact + deflection * RENDERING.rider.deflectionLean, -1, 1);
      const fence = gap || (racer.air && !pitchBlend) ? undefined
        : this.course.fenceVector(racer.s, racer.lat, pose.position, riderArt.fenceBrace.start);
      view.setSteerVisual(steer, racer.braking === "slide", airPitch, racer.rampAir, dt, surface, racer.speed, fence);
      if (this.debugShot.clip) {
        view.play(this.debugShot.clip as RiderClip, 0);
        view.update(dt, racer.speed);
        continue;
      }
      const contact = view.driveRace(racer, phase, this.mode === "countdown" ? this.countdown : null, dt,
        racer.air || racer.crashed ? 0 : Math.max(prepare, gapPrepare));
      const heightAt = contact ? (x: number, z: number) => {
        const { s, lat } = this.course.projectPosition(racer.s, this.footContact.set(x, pose.position.y, z));
        // Simulation board height sits 1 cm above the road.
        return this.course.groundHeight(this.course.sameRoadStation(racer.s, s), lat) - 0.01;
      } : undefined;
      const finish = racer.finished && !racer.air && racer.landTimer <= 0
        ? { place: racer.place, elapsed: racer.finishElapsed } : undefined;
      view.update(dt, racer.speed, heightAt, finish);
    }
    this.world?.animateCoins(this.sim.time, this.effects ?? undefined);
  }

  private snapCamera(): void {
    this.raceCamera.snap(this.sim.worldOf(this.sim.player));
  }

  private render(dt: number): void {
    if (!this.renderer || !this.world) return;
    const player = this.sim.player;
    const pose = this.sim.worldOf(player);
    this.raceCamera.track(pose, pose.normal, player, dt, player.gapFlight?.gap ?? this.course.gaps[player.nextGap], this.world.terrainHeight);
    this.world.follow(this.raceCamera.camera, pose.position, player.s);
    this.world.pulseBoosts(performance.now() / 1000);
    this.world.animateMagnets(this.sim.time + Math.max(0, RACE_RULES.countdown.start - this.countdown));
    this.effects?.showMagnetField(pose.position, player.magnet > 0 && !player.crashed, this.sim.time);
    this.effects?.update(dt);
    this.renderer.render(this.scene, this.raceCamera.camera);
    if (this.speedLines) drawSpeedLines(this.speedLines, player.speed, player.speedBooster > 0);
  }
}

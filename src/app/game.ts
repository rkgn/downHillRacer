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
import { campaignForSlot, changeSpeedBoosterQuantity, loadSave, newAttemptId, withSaveLock, writeSave, type SaveData, type SaveSlot } from "../persistence/save";
import { equippedBoard, transactEquipment } from "../persistence/equipment";
import { claimTesterCoins, claimRewardedAd, settleRace, type RaceFinish, type RaceReceipt } from "../persistence/campaign";
import { campaignProgress, nextCampaignLevel } from "../race/progression";
import { pickupCoins, raceRewards } from "../race/rewards";
import { adNotice, debugRewardedAds, unavailableRewardedAds } from "./rewardedAds";
import { RaceWorld } from "../rendering/world";
import { loadAlpineAssets } from "../rendering/alpineAssets";

import { RaceCamera } from "../rendering/camera";
import { ResultsShot } from "../rendering/resultsShot";
import { debugPlayerSetup, debugRaceSpeedLimit, debugResultsPlace, debugRivalCount, FrameDiagnostics, installDebug, type DebugShot } from "./debug";
import { PLAYABLE_LEVEL, type CampaignDefinition, type LevelDefinition } from "../content/levels";
import { ROAD_DEBUG_COURSE, zoneDebugCourse } from "../content/roadDebug";
import { POWER_UP_TEST_COURSE, POWER_UP_TEST_SPEED_BOOSTERS } from "../content/powerUpTest";
import { CHARACTERS, SKATEBOARDS, boardRating, qualifyEquipment, type BoardSetup, type SkateboardId } from "../content/equipment";
import { EQUIPMENT_TEST } from "../content/equipmentTest";

export class Game {
  private readonly params = new URLSearchParams(location.search);
  private readonly debug = this.params.has("debug");
  private readonly campaignTest = this.debug && this.params.get("campaign") === "1";
  private readonly roadTest = this.debug && !this.campaignTest && this.params.get("course") === "road";
  private readonly zoneTest = this.debug && !this.campaignTest && this.params.get("course") === "zones";
  private readonly powerUpTest = this.debug && !this.roadTest && (this.zoneTest || this.params.has("boosters"));
  private readonly equipmentTest = this.zoneTest ? this.params.get("equipment") : null;
  private readonly saveSlot: SaveSlot = this.campaignTest
    ? (this.params.get("progress") === "chapter" ? "campaignChapter" : this.params.get("progress") === "garage" ? "campaignGarage" : "campaign")
    : this.equipmentTest === "soft" || this.equipmentTest === "hard"
      ? (this.params.get("wallet") === "low" ? "equipmentLow" : "equipment")
      : this.debug ? "raceDebug" : import.meta.env.MODE === "tester" ? "tester" : "production";
  private readonly garageEnabled = this.saveSlot !== "raceDebug";
  private readonly persistsRace = !this.debug || this.campaignTest;
  private readonly testReward = this.saveSlot === "tester" || (import.meta.env.DEV && !this.persistsRace)
    || (this.campaignTest && (!this.params.has("ad") || this.params.get("ad") === "completed"));
  private readonly ads = this.campaignTest ? debugRewardedAds(this.params.get("ad")) : unavailableRewardedAds;
  private readonly fixtureQualification = this.equipmentTest === "hard" || this.equipmentTest === "soft"
    ? EQUIPMENT_TEST.qualification[this.equipmentTest] : undefined;
  private save: SaveData = loadSave(this.saveSlot);
  private campaign = this.makeCampaign();
  private selectedLevel = campaignProgress(this.campaign, this.save).current?.id ?? PLAYABLE_LEVEL.id;
  private activeLevel = this.campaign.levels.find(level => level.id === this.selectedLevel) ?? PLAYABLE_LEVEL;
  private readonly lowQuality = this.params.get("quality") === "low" || (this.save.lowQuality && !(this.debug && this.params.get("quality") === "high"));
  private readonly audio = new GameAudio();
  private course = new RaceCourse(this.activeLevel.course);
  private readonly requestedSpeedLimit = debugRaceSpeedLimit(this.params);
  private sim = this.createSim(this.course, this.selectedBoard());
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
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
  private attemptId = "";
  private resultsShot?: ResultsShot;
  private result?: {
    finish: RaceFinish;
    receipt: RaceReceipt;
    adCoins: number;
    adPending?: boolean;
    saving?: boolean;
    saved: boolean;
    notice?: string;
  };

  constructor(private readonly home: HomeScreen) {}

  async start(debugCampaign?: CampaignDefinition): Promise<void> {
    if (import.meta.env.DEV && debugCampaign) {
      if (this.saveSlot !== "raceDebug" || this.persistsRace) throw new Error("Requires isolated race debug mode");
      this.campaign = debugCampaign;
      this.activeLevel = debugCampaign.levels[0];
      this.selectedLevel = this.activeLevel.id;
      this.course = new RaceCourse(this.activeLevel.course);
      this.sim = this.createSim(this.course, this.selectedBoard());
    }
    this.audio.muted = this.save.muted;
    this.bindHome();
    this.buildRaceView();
    await this.loadCourseView(this.activeLevel, this.course, this.sim);
    this.showHome();
    if (this.garageEnabled) {
      window.addEventListener("storage", event => {
        if (this.mode !== "home" || event.storageArea !== localStorage) return;
        this.save = loadSave(this.saveSlot);
        this.refreshHome();
      });
    }
    if (this.debug) {
      const game = this;
      const api = installDebug({
        get sim() { return game.sim; },
        get course() { return game.course; },
        scene: this.scene,
        camera: this.raceCamera,
        riders: this.riders,
        hud: this.hud,
        shot: this.debugShot,
        fps: () => this.diagnostics.fps,
        mode: () => this.mode,
        beginRace: () => this.beginRace(this.selectedLevel),
        campaignFixture: this.campaignTest,
        setAutopilot: (on) => { this.autopilot = on; },
        clearEnded: () => { this.ended = false; },
        enterRace: () => {
          this.endResultsShot();
          this.mode = "race";
        },
        checkEnd: () => this.checkEnd(),
        syncViews: (dt) => this.syncViews(dt),
        snapCamera: () => this.snapCamera(),
        renderShot: () => this.renderer?.render(this.scene, this.raceCamera.camera),
      });
      if (import.meta.env.DEV && debugCampaign) await this.beginRace(this.selectedLevel);
      const place = debugResultsPlace(this.params);
      if (place !== undefined) {
        await this.beginRace(this.campaign.levels[0].id);
        if (this.mode === "countdown") api.finish(place, 2);
      }
    }
    const boot = document.getElementById("boot-screen");
    if (boot) boot.hidden = true;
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
    this.home.onSelectLevel = id => {
      if (this.startingRace || !this.campaign.levels.some(level => level.id === id)) return;
      this.selectedLevel = id;
      this.refreshHome();
    };
    this.home.onChapterAd = async chapterId => {
      const result = await claimRewardedAd(this.saveSlot, this.ads, { kind: "chapter", chapterId });
      this.save = loadSave(this.saveSlot);
      this.refreshHome();
      return result.outcome === "already-claimed" ? "This gate is unavailable." : adNotice[result.outcome];
    };
    this.home.onPlay = levelId => {
      // NEXT hides the race overlay and can leave PLAY under the same finger.
      // Swallow that delayed click so returning home does not start another race.
      if (performance.now() < this.suppressPlayUntil) return;
      this.audio.unlock();
      return this.beginRace(levelId);
    };
  }

  private makeCampaign(): CampaignDefinition {
    const campaign = campaignForSlot(this.saveSlot);
    if (this.zoneTest || this.roadTest || this.powerUpTest) {
      const level = {
        ...PLAYABLE_LEVEL,
        name: this.zoneTest ? "Mountain to Canyon" : this.roadTest ? "Road Benchmark" : PLAYABLE_LEVEL.name,
        course: this.zoneTest ? zoneDebugCourse(debugRivalCount(this.params), this.params.get("stages") === "1")
          : this.roadTest ? ROAD_DEBUG_COURSE : POWER_UP_TEST_COURSE,
      };
      return { ...campaign, levels: [level] };
    }
    return campaign;
  }

  private createSim(course: RaceCourse, setup?: BoardSetup): RaceSim {
    const limit = this.requestedSpeedLimit;
    return new RaceSim(course, setup,
      course.gaps.some(gap => (limit ?? Infinity) < gap.definition.speed[0]) ? undefined : limit);
  }

  private selectedBoard(): BoardSetup | undefined {
    return this.garageEnabled ? equippedBoard(this.save) : debugPlayerSetup(this.params);
  }

  private refreshHome(): void {
    this.home.setState?.(homeStateFromSave(this.save, {
      campaign: this.campaign, selectedLevel: this.selectedLevel, garageEnabled: this.garageEnabled,
      qualification: this.fixtureQualification, isFixture: this.debug || this.saveSlot === "tester",
      canWatchChapter: chapterId => this.ads.available({ kind: "chapter", chapterId }),
    }));
  }

  private async loadRider(id: string, character: keyof typeof CHARACTERS, board: SkateboardId): Promise<RiderView> {
    const { model, boardTint } = CHARACTERS[character];
    const rider = new RiderView(id, boardTint);
    try {
      await rider.load(model, SKATEBOARDS[board].model);
      return rider;
    } catch (error) {
      rider.dispose();
      throw error;
    }
  }

  private async loadCourseView(level: LevelDefinition, course: RaceCourse, sim: RaceSim): Promise<void> {
    if (!this.renderer) return;
    const low = this.lowQuality;
    const environment = ENVIRONMENTS[level.environment];
    const { color, near, lowFar, highFar } = environment.fog;
    const fog = new THREE.Fog(color, near, low ? lowFar : highFar);
    const roadUrls = course.sections.flatMap(section => section.asset ? [section.asset.url] : []);
    const loadWorld = async () => {
      const assets = await loadAlpineAssets(low, this.renderer!.capabilities.getMaxAnisotropy(), roadUrls);
      return new RaceWorld(course, { low }, environment, assets, fog);
    };
    const [world, ...models] = await Promise.allSettled([
      loadWorld(), ...sim.racers.map(({ id, character, board }) => this.loadRider(id, character, board)),
    ] as const);
    const failed = [world, ...models].find(result => result.status === "rejected");
    if (failed?.status === "rejected") {
      if (world.status === "fulfilled") world.value.dispose();
      for (const rider of models) if (rider.status === "fulfilled") rider.value.dispose();
      throw failed.reason;
    }
    if (world.status !== "fulfilled") return;
    this.world?.dispose();
    for (const rider of this.riders.values()) rider.dispose();
    this.riders.clear();
    for (const rider of models) {
      if (rider.status !== "fulfilled") continue;
      this.riders.set(rider.value.id, rider.value);
      this.scene.add(rider.value.root);
    }
    this.scene.fog = fog;
    this.world = world.value;
    this.scene.add(this.world.group);
  }

  private buildRaceView(): void {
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

    this.speedLines = document.querySelector<HTMLCanvasElement>("#speedlines");
    this.effects = new Effects(low);
    this.scene.add(this.effects.group);

    this.input = new RaceInput(stage, this.activateSpeedBooster, () => this.mode === "race" && !this.sim.player.finished);
    this.hud = new RaceHud(ui, {
      onRetry: () => void this.beginRace(this.activeLevel.id),
      onHome: () => {
        if (this.startingRace) return;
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
    this.hud?.results?.invalidateFrame();
    this.renderer?.setSize(w, h, false);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, RENDERING.dpr.speedLines);
    lines.width = Math.round(w * dpr);
    lines.height = Math.round(h * dpr);
    lines.style.width = `${w}px`;
    lines.style.height = `${h}px`;
  }

  private showHome(preferredLevel?: number): void {
    this.endResultsShot();
    this.mode = "home";
    this.ended = false;
    if (this.garageEnabled) this.save = loadSave(this.saveSlot);
    this.selectedLevel = preferredLevel ?? campaignProgress(this.campaign, this.save).current?.id ?? this.activeLevel.id;
    document.body.classList.remove("racing");
    const home = document.getElementById("home-screen");
    const stage = document.getElementById("race-stage");
    if (home) home.hidden = false;
    if (stage) stage.hidden = true;
    this.hud?.hideOverlay();
    this.hud?.setHudVisible(false);
    this.result = undefined;
    this.refreshHome();
    this.home.notice?.("");
    this.audio.setSpeed(0);
  }

  private raceBlock(level: LevelDefinition): string | undefined {
    const access = campaignProgress(this.campaign, this.save).access.get(level.id);
    if (!access?.unlocked) return access?.messages[0] ?? "This race is locked.";
    const qualification = this.fixtureQualification ?? level.equipment;
    if (this.garageEnabled && !qualifyEquipment(boardRating(equippedBoard(this.save)), qualification).allowed) {
      return "Upgrade your skateboard or equip a stronger one.";
    }
  }

  private reportRaceNotice(message: string): void {
    if (this.result) {
      this.result.notice = message;
      this.renderResult();
    } else {
      this.home.notice?.(message);
    }
  }

  private async beginRace(levelId = this.selectedLevel): Promise<void> {
    if (this.startingRace || this.result?.saving) return;
    const level = this.campaign.levels.find(candidate => candidate.id === levelId);
    if (!level) return this.reportRaceNotice("This race is unavailable.");
    this.save = loadSave(this.saveSlot);
    const blocked = this.raceBlock(level);
    if (blocked) {
      this.refreshHome();
      this.reportRaceNotice(blocked);
      return;
    }
    const setup = this.selectedBoard();
    this.startingRace = true;
    try {
      if (level.course !== this.course.definition || level.environment !== this.activeLevel.environment) {
        this.reportRaceNotice(`Loading ${level.name}…`);
        const course = new RaceCourse(level.course);
        const sim = this.createSim(course, setup);
        await this.loadCourseView(level, course, sim);
        this.course = course;
        this.sim = sim;
        this.hud?.setRacerCount(sim.racers.length);
      } else {
        const { player } = this.sim;
        if (setup && this.riders.has(player.id) && SKATEBOARDS[player.board].model !== SKATEBOARDS[setup.board].model) {
          const rider = await this.loadRider(player.id, player.character, setup.board);
          this.riders.get(player.id)?.dispose();
          this.riders.set(player.id, rider);
          this.scene.add(rider.root);
        }
      }
      this.activeLevel = level;
      this.selectedLevel = level.id;
      this.enterCountdown(setup);
    } catch (error) {
      this.reportRaceNotice("The race could not start. Try again.");
      console.error(error);
    } finally {
      this.startingRace = false;
    }
  }

  private enterCountdown(setup?: BoardSetup): void {
    this.endResultsShot();
    this.sim.reset(setup);
    this.run++;
    this.attemptId = this.persistsRace ? newAttemptId() : "";
    this.result = undefined;
    if (this.debug) this.testSpeedBoosters = this.powerUpTest || this.campaignTest ? POWER_UP_TEST_SPEED_BOOSTERS : this.save.inventory.speedBoosters;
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
    if (this.mode !== "race" || this.sim.player.finished) return;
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
    void Promise.resolve(withSaveLock(this.saveSlot, () => {
      if (this.run !== run || this.mode !== "race" || this.debugShot.locked) return;
      this.save = loadSave(this.saveSlot);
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
    if (!this.debug) return changeSpeedBoosterQuantity(this.save, -1, this.saveSlot);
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
      await withSaveLock(this.saveSlot, () => writeSave({ ...loadSave(this.saveSlot), lowQuality: !this.lowQuality }, this.saveSlot));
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
      this.hud?.update(player.finished ? player.finishTime : this.sim.time, player.place,
        this.runCoins + pickupCoins(this.sim.coins), player);
      this.updatePowerUpHud();
      this.audio.setSpeed(this.sim.player.speed);
      this.checkEnd();
      this.render(dt);
    } else if (this.mode === "win" || this.mode === "lost" || this.mode === "pause") {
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
    const player = this.sim.player;
    if (this.ended || !player.finished) return;
    if (!this.result) {
      const finish: RaceFinish = {
        attemptId: this.attemptId, levelId: this.activeLevel.id, place: player.place, field: this.sim.racers.length,
        seconds: player.finishTime, pickups: this.sim.coins,
      };
      this.result = {
        finish, saved: !this.persistsRace, adCoins: 0,
        receipt: { rewards: raceRewards(this.activeLevel.rewards, finish.place, finish.pickups, false, false), best: false },
      };
      if (this.persistsRace) this.saveResult();
    }
    if (player.finishElapsed < PHYSICS.finish.sequenceSeconds) return;
    this.ended = true;
    const stars = starsForPlace(player.place);
    this.mode = stars > 0 ? "win" : "lost";
    this.input?.reset();
    this.audio.setSpeed(0);
    this.hud?.setHudVisible(false);
    this.hud?.showCountdown?.(null);
    if (stars > 0) this.audio.star(stars);
    const hero = this.riders.get(player.id);
    if (hero) {
      this.debugShot.locked = false;
      this.debugShot.clip = null;
      this.resultsShot = new ResultsShot(this.course, hero, player.place, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      for (const rider of this.riders.values()) rider.root.visible = rider === hero;
      this.effects?.clear();
    }
    this.renderResult();
  }

  private endResultsShot(): void {
    if (!this.resultsShot) return;
    for (const rider of this.riders.values()) rider.root.visible = true;
    this.resultsShot = undefined;
  }

  private saveResult(): void {
    const result = this.result;
    if (!result || result.saved || result.saving) return;
    result.saving = true;
    result.notice = "Saving rewards…";
    const fail = (error: unknown) => {
      console.error(error);
      result.saving = false;
      result.notice = "Rewards could not be saved. Try saving again.";
      this.renderResult();
    };
    const complete = (receipt: RaceReceipt | null) => {
      this.save = loadSave(this.saveSlot);
      result.saving = false;
      result.saved = true;
      if (receipt) {
        result.receipt = receipt;
        result.notice = undefined;
      } else {
        result.notice = "Rewards already saved.";
      }
      this.renderResult();
    };
    try {
      const settled = settleRace(this.saveSlot, result.finish);
      if (settled instanceof Promise) {
        this.renderResult();
        void settled.then(complete, fail);
      } else {
        complete(settled);
      }
    } catch (error) {
      fail(error);
    }
  }

  private renderResult(): void {
    const result = this.result;
    if (!result || this.mode !== "win" && this.mode !== "lost") return;
    const { finish, receipt, adCoins, adPending, saving, saved, notice } = result;
    const stars = starsForPlace(finish.place);
    const next = stars > 0 ? nextCampaignLevel(this.campaign, this.activeLevel) : undefined;
    const blocked = next && this.raceBlock(next);
    const nextUnlocked = next && campaignProgress(this.campaign, this.save).access.get(next.id)?.unlocked;
    const adRequest = { kind: "race-coins" as const, attemptId: finish.attemptId };
    const claim = this.save.campaign.raceClaims[finish.attemptId];
    const adOffer = this.testReward && !this.persistsRace ? (adCoins ? 0 : receipt.rewards.total)
      : claim && !claim.adClaimed ? Math.min(claim.adBonus, Number.MAX_SAFE_INTEGER - this.save.coins) : 0;
    this.hud?.showResult?.({
      ...finish, levelNumber: this.activeLevel.order, stars, ...receipt, adCoins, adOffer, adPending, saving, notice,
      nextHint: blocked,
      onNext: saved && next && !blocked ? () => void this.beginRace(next.id) : undefined,
      onUpgrade: this.garageEnabled && (stars === 0 || nextUnlocked && blocked) ? () => {
        if (this.startingRace) return;
        this.showHome(nextUnlocked && blocked ? next.id : this.activeLevel.id);
        this.home.openGarage?.();
      } : undefined,
      testReward: this.testReward,
      onAd: saved && adOffer > 0 && !adPending && (this.testReward || this.ads.available(adRequest))
        ? () => void this.watchRaceAd() : undefined,
      onSave: saved || saving ? undefined : () => this.saveResult(),
    });
  }

  private async watchRaceAd(): Promise<void> {
    const result = this.result;
    if (!result || !result.saved || result.adPending || result.adCoins) return;
    if (this.testReward) {
      result.adPending = true;
      try {
        // Studio and full-race debug previews have no persistent race receipt.
        result.adCoins = this.persistsRace
          ? await claimTesterCoins(this.saveSlot, result.finish.attemptId)
          : result.receipt.rewards.total;
        if (this.persistsRace) this.save = loadSave(this.saveSlot);
        result.notice = result.adCoins ? "Test coins only · No ad" : "Test reward already claimed.";
      } catch {
        result.notice = "Test coins could not be saved.";
      } finally {
        result.adPending = false;
        this.renderResult();
      }
      return;
    }
    result.adPending = true;
    result.notice = undefined;
    this.renderResult();
    const claim = await claimRewardedAd(this.saveSlot, this.ads, { kind: "race-coins", attemptId: result.finish.attemptId });
    this.save = loadSave(this.saveSlot);
    if (this.result !== result) {
      if (this.mode === "home") this.refreshHome();
      return;
    }
    result.adPending = false;
    result.adCoins = claim.coins;
    result.notice = claim.outcome === "already-claimed" ? "Video reward already claimed." : adNotice[claim.outcome];
    this.renderResult();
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
    const results = this.hud?.results;
    const shot = this.resultsShot;
    if (shot && results) {
      shot.update(dt, results.sceneFrame());
      this.world.follow(shot.camera, shot.rider.root.position, shot.station);
      this.renderer.render(this.scene, shot.camera);
      return;
    }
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

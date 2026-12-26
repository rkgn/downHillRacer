import { CHAPTER_MAP, LEVEL_MAP, PLAYABLE_LEVEL } from "../content/levels";
import { SKATEBOARDS, boardRating, qualifyEquipment, type EquipmentQualification } from "../content/equipment";
import { equippedBoard, type EquipmentAction } from "../persistence/equipment";
import { defaultSave, totalStars, type SaveData } from "../persistence/save";
import { initGarage, renderRaceReadiness, type GarageResult } from "./garage";

type HomeTab = 'boards' | 'daily' | 'shop';

type HomeLevel = {
  id: number;
  x: number;
  y: number;
  stars: number;
  maxStars: number;
  starsNeeded: number;
  status: 'completed' | 'current' | 'locked';
  isBoss?: boolean;
};

export type HomeState = {
  totalStars: number;
  coins: number;
  currentLevel: number;
  selectedLevel: number;
  gateLevel: number;
  gateRequiredStars: number;
  activeTab: HomeTab;
  levels: HomeLevel[];
  garage?: { save: SaveData; isFixture: boolean };
  raceEquipment?: ReturnType<typeof qualifyEquipment> & { boardName: string };
};

export type HomeScreen = {
  setState: (state: HomeState) => void;
  onPlay?: (levelId: number) => void;
  onSelectLevel?: (levelId: number, level: HomeLevel) => void;
  onTabChange?: (tab: HomeTab) => void;
  onEquipment?: (action: EquipmentAction) => Promise<GarageResult>;
  closeGarage?: () => void;
  notice?: (message: string) => void;
};


function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing home element #${id}`);
  return element;
}

export function initHome(initialState: HomeState): HomeScreen {
  const state = initialState;
  const garageDialog = requireElement("garage") as HTMLDialogElement;
  const garage = initGarage(garageDialog,
    action => home.onEquipment?.(action) ?? Promise.resolve({ ok: false, message: "Garage is unavailable." }),
    report => startSelectedRace(report),
  );
  let previousTab: HomeTab = "boards";

  function starSvg(earned: boolean, isMid: boolean) {
    const cls = 'level-star' + (isMid ? ' level-star--mid' : '');
    const fill = earned ? 'url(#starGoldGrad)' : 'url(#starGrayGrad)';
    const stroke = earned ? '#6b3800' : '#3a3f46';
    const shine = earned ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.35)';
    return `
      <svg class="${cls}" viewBox="0 0 36 36" aria-hidden="true">
        <path d="M18 3.2l4.3 8.8 9.7 1.4-7 6.8 1.7 9.6L18 25.2l-8.7 4.6 1.7-9.6-7-6.8 9.7-1.4z"
              fill="${fill}" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M18 6.4l2.9 5.9 5.8.9-3.6 3.5c-2.8-1.4-7.1-2-10.6-1.2l2.6-3.2z"
              fill="${shine}"/>
      </svg>`;
  }

  let toastTimer: number | undefined;
  function showToast(msg: string) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.remove('is-visible'), 1700);
  }

  function renderHud() {
    requireElement('hud-stars').textContent = state.totalStars.toLocaleString('en-US');
    requireElement('hud-coins').textContent = state.coins.toLocaleString('en-US');
    requireElement('gate-label').textContent = `${state.gateRequiredStars} stars needed`;
    requireElement('locked-gate').setAttribute('aria-label', `Gate for Level ${state.gateLevel}, ${state.gateRequiredStars} stars needed`);
    const equipment = requireElement("race-equipment");
    renderRaceReadiness(equipment, state.raceEquipment);
    if (equipment.hidden && state.raceEquipment) {
      equipment.hidden = false;
      equipment.classList.remove("is-locked");
      equipment.textContent = state.raceEquipment.boardName;
    }
    const play = requireElement("play-btn");
    if (equipment.hidden) play.removeAttribute("aria-describedby");
    else play.setAttribute("aria-describedby", "race-equipment");
    if (state.raceEquipment && !state.raceEquipment.allowed) play.setAttribute("aria-disabled", "true");
    else play.removeAttribute("aria-disabled");
  }

  function renderNodes() {
    const container = requireElement('nodes-container');
    container.innerHTML = '';

    for (const lvl of state.levels) {
      if (lvl.isBoss) {
        requireElement('boss-num').textContent = String(lvl.id);
        continue;
      }

      if (lvl.id === state.currentLevel) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'current-node';
        btn.dataset.level = String(lvl.id);
        btn.style.left = lvl.x + '%';
        btn.style.top = lvl.y + '%';
        btn.setAttribute('aria-label', `Current Level ${lvl.id}`);
        btn.innerHTML = `
          <div class="portal-aura"></div>
          <div class="portal-ring"></div>
          <div class="portal-rays"></div>
          <div class="hero-sprite-wrap">
            <img class="hero-sprite" src="./home/assets/hero-rider.png" alt="Hero Rider" />
          </div>
          <span class="current-node__num">${lvl.id}</span>
        `;
        btn.addEventListener('click', () => selectLevel(lvl));
        container.appendChild(btn);
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-node' + (state.selectedLevel === lvl.id ? ' is-selected' : '');
      btn.dataset.level = String(lvl.id);
      btn.style.left = lvl.x + '%';
      btn.style.top = lvl.y + '%';
      btn.setAttribute('aria-label', `Level ${lvl.id}, ${lvl.stars} of ${lvl.maxStars} stars`);
      btn.innerHTML = `
        <div class="level-disc">
          <div class="level-disc__face">
            <span class="level-disc__num">${lvl.id}</span>
          </div>
        </div>
        <div class="level-stars">
          ${starSvg(lvl.stars >= 1, false)}
          ${starSvg(lvl.stars >= 2, true)}
          ${starSvg(lvl.stars >= 3, false)}
        </div>
      `;
      btn.addEventListener('click', () => selectLevel(lvl));
      container.appendChild(btn);
    }
  }

  function renderTabs() {
    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab);
    });
  }

  function selectLevel(lvl: HomeLevel) {
    const levelId = lvl.id;
    state.selectedLevel = levelId;
    renderNodes();
    console.log('[DownhillHome] selectLevel', levelId, lvl);
    showToast(lvl.starsNeeded > 0 ? `Collect ${lvl.starsNeeded} more stars to unlock Level ${levelId}.`
      : levelId === state.currentLevel ? `Level ${levelId} — Ready to race!` : `Selected Level ${levelId} (${lvl.stars}/3 stars)`);
    home.onSelectLevel?.(levelId, lvl);
  }

  function startSelectedRace(report: (message: string) => void) {
    const locked = state.levels.find(level => level.id === state.selectedLevel && level.starsNeeded > 0)
      ?? state.levels.find(level => level.id === PLAYABLE_LEVEL.id && level.starsNeeded > 0);
    if (locked) {
      report(`Collect ${locked.starsNeeded} more stars to unlock Level ${locked.id}.`);
      return;
    }
    if (state.raceEquipment && !state.raceEquipment.allowed) {
      report("Upgrade your skateboard or equip a stronger board.");
      return;
    }
    home.onPlay?.(state.selectedLevel);
  }

  function setupInteractions() {
    requireElement('play-btn').addEventListener('click', () => startSelectedRace(showToast));

    requireElement('boss-node').addEventListener('click', () => {
      const needed = Math.max(0, state.gateRequiredStars - state.totalStars);
      showToast(needed > 0 ? `Boss Level ${state.gateLevel} locked — need ${needed} more stars` : `Boss Level ${state.gateLevel} unlocked!`);
    });

    requireElement('locked-gate').addEventListener('click', () => {
      const needed = Math.max(0, state.gateRequiredStars - state.totalStars);
      showToast(needed > 0 ? `Collect ${needed} more stars to open the gate!` : 'Gate unlocked!');
    });

    requireElement('hud-stars-btn').addEventListener('click', () => showToast(`Stars: ${state.totalStars} / ${state.gateRequiredStars} for Boss Gate`));
    requireElement('hud-coins-btn').addEventListener('click', () => showToast(`Coins: ${state.coins.toLocaleString('en-US')}`));
    requireElement('hud-settings-btn').addEventListener('click', () => showToast('Settings'));

    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        if (tab !== 'boards' && tab !== 'daily' && tab !== 'shop') return;
        if (tab === "shop" && state.garage && home.onEquipment) {
          previousTab = state.activeTab;
          garage.open();
        }
        state.activeTab = tab;
        renderTabs();
        console.log('[DownhillHome] tab', state.activeTab);
        home.onTabChange?.(state.activeTab);
      });
    });
    garageDialog.addEventListener("close", () => {
      state.activeTab = previousTab;
      renderTabs();
    });
  }

  /* Subtle alpine falling snow particles */
  function startSnow() {
    const element = document.getElementById('snow-canvas');
    if (!(element instanceof HTMLCanvasElement)) throw new Error('Missing home snow canvas');
    const canvas: HTMLCanvasElement = element;
    const context = canvas.getContext('2d');
    if (!context) return;
    const ctx: CanvasRenderingContext2D = context;
    let w = 0, h = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    const flakes = Array.from({ length: 26 }, (_, i) => ({
      x: ((i * 73.7) % 100) / 100,
      y: ((i * 41.3) % 100) / 100,
      r: 1.1 + (i % 4) * 0.55,
      vy: 0.025 + (i % 5) * 0.009,
      vx: 0.008 + (i % 3) * 0.005,
      phase: i * 1.1,
      alpha: 0.25 + (i % 4) * 0.14
    }));

    let last = performance.now();
    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(now * 0.0012 + f.phase) * 0.008) * dt;
        if (f.y > 0.72) { f.y = -0.02; f.x = (f.x + 0.37) % 1; }
        if (f.x > 1.02) f.x = -0.02;
        if (f.x < -0.02) f.x = 1.02;
        // Fade flakes gently before lower lush grass area
        const fade = f.y > 0.52 ? Math.max(0, 1 - (f.y - 0.52) / 0.20) : 1;
        ctx.beginPath();
        ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${(f.alpha * fade).toFixed(3)})`;
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  const home: HomeScreen = {
    notice: message => garageDialog.open ? garage.notice(message, true) : showToast(message),
    closeGarage: garage.close,
    setState(next) {
      Object.assign(state, garageDialog.open ? { ...next, activeTab: state.activeTab, selectedLevel: state.selectedLevel } : next);
      if (state.garage) garage.setSave(state.garage.save, state.garage.isFixture, state.raceEquipment);
      renderHud();
      renderNodes();
      renderTabs();
    }
  };

  if (state.garage) garage.setSave(state.garage.save, state.garage.isFixture, state.raceEquipment);
  renderHud();
  renderNodes();
  renderTabs();
  setupInteractions();
  startSnow();
  return home;
}

export function homeStateFromSave(
  data: SaveData, garageEnabled = true, qualification = PLAYABLE_LEVEL.equipment, isFixture = false,
): HomeState {
  const stars = totalStars(data);
  const chapterStars = CHAPTER_MAP.unlock?.totalStars ?? 0;
  const levels = LEVEL_MAP.map(({ id, x, y, isBoss, unlock }) => {
    const progress = data.levels[String(id)] ?? defaultSave().levels[String(id)];
    const starsNeeded = Math.max(0, chapterStars - stars, (unlock?.totalStars ?? 0) - stars);
    return {
      id,
      x,
      y,
      stars: progress.stars,
      maxStars: 3,
      starsNeeded,
      status: starsNeeded > 0 ? "locked" as const : progress.status,
      isBoss: isBoss === true,
    };
  });
  const current = levels.find((level) => level.status === "current")?.id ?? PLAYABLE_LEVEL.id;
  const equipment = equippedBoard(data);
  return {
    totalStars: stars,
    coins: data.coins,
    currentLevel: current,
    selectedLevel: current,
    gateLevel: CHAPTER_MAP.boss.id,
    gateRequiredStars: Math.max(chapterStars, CHAPTER_MAP.boss.unlock.totalStars),
    activeTab: "boards",
    levels,
    garage: garageEnabled ? { save: data, isFixture } : undefined,
    raceEquipment: garageEnabled ? { ...qualifyEquipment(boardRating(equipment), qualification), boardName: SKATEBOARDS[equipment.board].name } : undefined,
  };
}

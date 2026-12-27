import { PRODUCTION_CAMPAIGN, type CampaignDefinition } from "../content/levels";
import { SKATEBOARDS, boardRating, qualifyEquipment, type EquipmentQualification } from "../content/equipment";
import { campaignProgress } from "../race/progression";
import { equippedBoard, type EquipmentAction } from "../persistence/equipment";
import type { SaveData } from "../persistence/save";
import { initGarage, renderRaceReadiness, type GarageResult } from "./garage";

type HomeTab = "boards" | "daily" | "shop";

const PATH = [
  [29.2, 72.6], [47.1, 68.3], [66.3, 63.9], [61.8, 56.8], [43.9, 52.0],
  [52.7, 45.5], [63.8, 38.4], [35.0, 27.6], [51.2, 33.4], [71.5, 11.2],
] as const;

type HomeOptions = {
  campaign?: CampaignDefinition;
  selectedLevel?: number;
  garageEnabled?: boolean;
  qualification?: EquipmentQualification;
  isFixture?: boolean;
  canWatchChapter?: (chapterId: string) => boolean;
};

export function homeStateFromSave(data: SaveData, options: HomeOptions = {}) {
  const campaign = options.campaign ?? PRODUCTION_CAMPAIGN;
  const progress = campaignProgress(campaign, data);
  const selected = progress.levelById.get(options.selectedLevel ?? -1) ?? progress.current;
  const equipped = equippedBoard(data);
  const access = progress.access;
  const pageOf = (order: number) => Math.floor((order - 1) / PATH.length);
  const page = pageOf(selected?.order ?? 1);
  const pages = new Map<number, number>();
  for (const l of progress.levels) {
    const index = pageOf(l.order);
    if (!pages.has(index) || l.id === progress.current?.id) pages.set(index, l.id);
  }
  const indices = [...pages.keys()], position = indices.indexOf(page);
  const levels = PATH.map(([x, y], index) => {
    const order = page * PATH.length + index + 1;
    const level = progress.levels.find(level => level.order === order);
    const entry = level && access.get(level.id);
    return {
      id: level?.id, order, x, y, stars: data.levels[level?.id ?? order]?.stars ?? 0,
      unlocked: entry?.unlocked ?? false, requirement: entry?.messages.join(" ") ?? "Race coming soon.",
    };
  });
  const gateLevel = progress.levels.find(level => progress.chapters.get(level.chapterId)?.unlocked === false);
  const gateAccess = gateLevel && progress.chapters.get(gateLevel.chapterId);
  const gate = gateLevel && gateAccess ? {
    levelId: gateLevel.id, requirement: gateAccess.messages.join(" "),
    watchChapter: gateAccess.adEligible && options.canWatchChapter?.(gateLevel.chapterId) ? gateLevel.chapterId : undefined,
  } : undefined;
  const garageEnabled = options.garageEnabled ?? true;
  return {
    totalStars: progress.total, coins: data.coins, currentLevel: progress.current?.id, selectedLevel: selected?.id,
    levels, gate, previousPage: pages.get(indices[position - 1]), nextPage: pages.get(indices[position + 1]),
    garage: garageEnabled ? { save: data, isFixture: !!options.isFixture, campaign } : undefined,
    raceEquipment: garageEnabled && selected ? {
      ...qualifyEquipment(boardRating(equipped), options.qualification ?? selected.equipment),
      boardName: SKATEBOARDS[equipped.board].name,
    } : undefined,
  };
}

export type HomeState = ReturnType<typeof homeStateFromSave>;
type HomeLevel = HomeState["levels"][number];

export type HomeScreen = {
  setState: (state: HomeState) => void;
  onPlay?: (levelId: number) => void | Promise<void>;
  onSelectLevel?: (levelId: number) => void;
  onEquipment?: (action: EquipmentAction) => Promise<GarageResult>;
  onChapterAd?: (chapterId: string) => Promise<string>;
  openGarage?: () => void;
  closeGarage?: () => void;
  notice?: (message: string) => void;
};

function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing home element #${id}`);
  return element;
}

export function initHome(initialState: HomeState): HomeScreen {
  let state = initialState;
  let activeTab: HomeTab = "boards";
  let adPending = false;
  let offeredChapter: string | undefined;
  let unavailableSelection: HomeLevel | undefined;
  const toast = requireElement("toast");
  const watch = requireElement("gate-video") as HTMLButtonElement;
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
  function renderGateAction() {
    watch.hidden = !offeredChapter || offeredChapter !== state.gate?.watchChapter || !home.onChapterAd;
    watch.disabled = adPending;
  }

  function showToast(msg: string, chapterId?: string) {
    clearTimeout(toastTimer);
    offeredChapter = chapterId;
    requireElement("toast-message").textContent = msg;
    toast.classList.toggle("is-visible", !!msg);
    renderGateAction();
    if (msg && watch.hidden) toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 1700);
  }


  function renderHud() {
    requireElement("hud-stars").textContent = state.totalStars.toLocaleString("en-US");
    requireElement("hud-coins").textContent = state.coins.toLocaleString("en-US");
    if (offeredChapter && offeredChapter !== state.gate?.watchChapter) showToast("");
    else renderGateAction();
    const equipment = requireElement("race-equipment");
    const qualification = unavailableSelection ? undefined : state.raceEquipment;
    renderRaceReadiness(equipment, qualification);
    if (equipment.hidden && qualification) {
      equipment.hidden = false;
      equipment.classList.remove("is-locked");
      equipment.textContent = qualification.boardName;
    }
    const play = requireElement("play-btn");
    const selected = unavailableSelection ?? state.levels.find(level => level.id !== undefined && level.id === state.selectedLevel);
    play.setAttribute("aria-label", selected ? `Play Level ${selected.order}` : "Play Level");
    if (equipment.hidden) play.removeAttribute("aria-describedby");
    else play.setAttribute("aria-describedby", "race-equipment");
    play.setAttribute("aria-disabled", String(!selected?.unlocked || state.raceEquipment?.allowed === false || adPending));
  }

  function markerLabel(level: HomeLevel) {
    return `Level ${level.order}, ${level.stars} of 3 stars${level.unlocked ? "" : ", locked"}`;
  }

  function starsMarkup(level: HomeLevel) {
    return `<div class="level-stars">${starSvg(level.stars >= 1, false)}${starSvg(level.stars >= 2, true)}${starSvg(level.stars >= 3, false)}</div>`;
  }

  function renderNodes() {
    const container = requireElement("nodes-container");
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.mapOrder : undefined;
    container.replaceChildren();
    for (const level of state.levels) {
      const boss = level === state.levels.at(-1);
      const current = level.id !== undefined && level.id === state.currentLevel;
      const selected = unavailableSelection ? level.order === unavailableSelection.order
        : level.id !== undefined && level.id === state.selectedLevel;
      const button = boss ? requireElement("boss-node") : document.createElement("button");
      button.setAttribute("aria-label", markerLabel(level));
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("is-locked", !level.unlocked);
      if (boss) {
        requireElement("boss-num").textContent = String(level.order);
        button.onclick = () => selectLevel(level);
        const stars = requireElement("boss-stars");
        stars.innerHTML = level.stars > 0 ? starsMarkup(level) : "";
        continue;
      }
      (button as HTMLButtonElement).type = "button";
      button.dataset.mapOrder = String(level.order);
      button.classList.add(current ? "current-node" : "level-node");
      button.classList.toggle("is-selected", selected);
      button.style.left = `${level.x}%`;
      button.style.top = `${level.y}%`;
      button.innerHTML = current ? `
        <div class="portal-aura"></div>
        <div class="portal-ring"></div>
        <div class="portal-rays"></div>
        <div class="hero-sprite-wrap"><img class="hero-sprite" src="./home/assets/hero-rider.png" alt="" /></div>
        <span class="current-node__num">${level.order}</span>
        ${level.stars > 0 ? starsMarkup(level) : ""}` : `
        <div class="level-disc"><div class="level-disc__face"><span class="level-disc__num">${level.order}</span></div></div>
        ${starsMarkup(level)}`;
      button.onclick = () => selectLevel(level);
      container.append(button);
    }
    if (focused) container.querySelector<HTMLButtonElement>(`[data-map-order="${focused}"]`)?.focus({ preventScroll: true });
  }

  function renderTabs() {
    document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach(button => {
      button.classList.toggle("is-active", button.dataset.tab === activeTab);
    });
  }

  function selectLevel(level: HomeLevel) {
    unavailableSelection = level.id === undefined ? level : undefined;
    if (level.id !== undefined) home.onSelectLevel?.(level.id);
    else {
      renderHud();
      renderNodes();
    }
    showToast(level.unlocked ? `Level ${level.order} selected` : level.requirement);
  }

  function startSelectedRace(report: (message: string) => void) {
    if (adPending) return;
    if (unavailableSelection) return report(unavailableSelection.requirement);
    const level = state.levels.find(level => level.id !== undefined && level.id === state.selectedLevel);
    if (!level?.unlocked || level.id === undefined) return report(level?.requirement ?? "Select an open level.");
    if (state.raceEquipment?.allowed === false) return report("Upgrade your skateboard or equip a stronger board.");
    home.onPlay?.(level.id);
  }

  function setupInteractions() {
    const map = requireElement("home-screen");
    function turnPage(forward: boolean) {
      const id = forward ? state.nextPage : state.previousPage;
      if (id === undefined || garageDialog.open || adPending) return;
      unavailableSelection = undefined;
      home.onSelectLevel?.(id);
      showToast("Levels " + state.levels[0].order + "–" + state.levels.at(-1)!.order);
    }
    map.addEventListener("keydown", event => {
      if (event.key === "PageUp" || event.key === "PageDown") turnPage(event.key === "PageDown");
    });
    let lastWheel = -Infinity;
    map.addEventListener("wheel", event => {
      if (event.ctrlKey || !event.deltaY) return;
      if (event.timeStamp - lastWheel > 300) turnPage(event.deltaY > 0);
      lastWheel = event.timeStamp;
    });
    let start: Touch | undefined;
    map.addEventListener("touchstart", event => {
      start = event.touches.length === 1 ? event.touches[0] : undefined;
    }, { passive: true });
    map.addEventListener("touchend", event => {
      if (!start) return;
      const end = event.changedTouches[0], dy = start.clientY - end.clientY;
      if (Math.abs(dy) > Math.max(55, Math.abs(start.clientX - end.clientX))) turnPage(dy > 0);
      start = undefined;
    });
    requireElement("play-btn").onclick = () => startSelectedRace(showToast);
    requireElement("boss-node").onkeydown = event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        requireElement("boss-node").click();
      }
    };
    requireElement("locked-gate").onclick = () => {
      const gate = state.gate;
      if (!gate) return showToast("Race coming soon.");
      unavailableSelection = undefined;
      home.onSelectLevel?.(gate.levelId);
      showToast(gate.requirement, gate.watchChapter);
    };
    watch.onclick = async () => {
      const chapterId = offeredChapter;
      if (!chapterId || chapterId !== state.gate?.watchChapter || adPending || !home.onChapterAd) return;
      adPending = true;
      renderHud();
      try {
        showToast(await home.onChapterAd(chapterId));
      } finally {
        adPending = false;
        renderHud();
      }
    };
    requireElement("hud-stars-btn").onclick = () => showToast(`Stars: ${state.totalStars}`);
    requireElement("hud-coins-btn").onclick = () => showToast(`Coins: ${state.coins.toLocaleString("en-US")}`);
    requireElement("hud-settings-btn").onclick = () => showToast("Settings");
    document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach(button => {
      button.onclick = () => {
        const tab = button.dataset.tab;
        if (tab === "shop") home.openGarage?.();
        else if (tab === "boards" || tab === "daily") {
          activeTab = tab;
          renderTabs();
        }
      };
    });
    garageDialog.addEventListener("close", () => {
      activeTab = previousTab;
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
    openGarage() {
      if (!state.garage || !home.onEquipment || garageDialog.open || adPending) return;
      showToast("");
      previousTab = activeTab;
      garage.open();
      activeTab = "shop";
      renderTabs();
    },
    closeGarage: garage.close,
    setState(next) {
      state = next;
      if (state.garage) garage.setSave(state.garage.save, state.garage.isFixture, state.raceEquipment, state.garage.campaign);
      renderHud();
      renderNodes();
      renderTabs();
    },
  };

  home.setState(initialState);
  setupInteractions();
  startSnow();
  return home;
}

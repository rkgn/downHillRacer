import { BOARDS, COURSES, dailyCourseId } from "./courses";
import { formatTime } from "./math";
import type { SaveData } from "./save";
import { levelSave, totalStars } from "./save";

export type Screen = "map" | "boards" | "daily" | "shop" | "race" | "pause" | "crash" | "results" | "fail";

export class UI {
  readonly root: HTMLElement;
  screen: Screen = "map";
  onPlay: ((courseId: string, daily: boolean) => void) | null = null;
  onRetry: (() => void) | null = null;
  onNext: (() => void) | null = null;
  onMap: (() => void) | null = null;
  onGhost: (() => void) | null = null;
  onMute: (() => void) | null = null;
  onPause: (() => void) | null = null;
  onResume: (() => void) | null = null;
  onBuy: ((id: string) => void) | null = null;
  onEquip: ((id: string) => void) | null = null;
  onTuck: ((held: boolean) => void) | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.addEventListener("click", (e) => this.handle(e));
    this.root.addEventListener("pointerdown", (e) => {
      const tuck = (e.target as HTMLElement).closest("[data-tuck]");
      if (tuck) this.onTuck?.(true);
    });
    window.addEventListener("pointerup", () => this.onTuck?.(false));
  }

  showMap(save: SaveData): void {
    this.screen = "map";
    const stars = totalStars(save);
    const spots = [
      [50, 78],
      [62, 64],
      [40, 51],
      [58, 38],
      [48, 24],
    ];
    const nodes = COURSES.map((course, i) => {
      const locked = stars < course.starsRequired;
      const rec = levelSave(save, course.id);
      const [x, y] = spots[i];
      return `<button class="node ${locked ? "locked" : ""} ${course.index === 5 ? "crown" : ""}" data-play="${course.id}" style="left:${x}%;top:${y}%" ${locked ? "disabled" : ""}>
        <span class="node-num">${locked ? "🔒" : course.index === 5 ? "👑" : course.index}</span>
        <span class="node-stars">${starRow(rec.stars)}</span>
        <span class="node-name">${course.name}</span>
      </button>`;
    }).join("");
    const nextLock = COURSES.find((c) => stars < c.starsRequired);
    this.root.innerHTML = `
      <div class="map">
        <canvas class="map-art" id="map-art"></canvas>
        <div class="topbar">
          <div class="pill gold">★ ${stars}</div>
          <div class="pill coin">● ${save.coins}</div>
          <button class="icon-btn" data-mute>${save.muted ? "🔇" : "🔊"}</button>
        </div>
        <div class="map-title">Downhill Legends</div>
        ${nextLock ? `<div class="gate">Next gate · ${nextLock.starsRequired} stars</div>` : `<div class="gate open">Summit open</div>`}
        <div class="nodes">${nodes}</div>
        <button class="play" data-play="${firstOpen(save)}">PLAY</button>
        <div class="tabs">
          <button data-screen="boards">Boards</button>
          <button data-screen="daily">Daily</button>
          <button data-screen="shop">Shop</button>
        </div>
      </div>`;
    paintMap(this.root.querySelector("#map-art") as HTMLCanvasElement);
  }

  showBoards(save: SaveData): void {
    this.screen = "boards";
    this.root.innerHTML = sheet(
      "Boards",
      BOARDS.map((b) => {
        const owned = save.ownedBoards.includes(b.id);
        const on = save.board === b.id;
        return `<div class="card"><b>${b.name}</b><span>${owned ? (on ? "Equipped" : "Owned") : b.cost + " coins"}</span>
          <button data-${owned ? "equip" : "buy"}="${b.id}">${owned ? (on ? "Riding" : "Equip") : "Unlock"}</button></div>`;
      }).join(""),
    );
  }

  showDaily(save: SaveData): void {
    this.screen = "daily";
    const id = dailyCourseId();
    const course = COURSES.find((c) => c.id === id)!;
    this.root.innerHTML = sheet(
      "Daily Challenge",
      `<p class="lead">${course.name}</p><p>Today's best: ${save.dailyBest ? formatTime(save.dailyBest) : "—"}</p>
       <button class="play small" data-daily="${id}">RIDE TODAY</button>`,
    );
  }

  showShop(save: SaveData): void {
    this.screen = "shop";
    this.root.innerHTML = sheet(
      "Shop",
      `<p class="lead">Cosmetic boards only. Coins are earned by racing. No payments.</p>
       <p>Wallet: ${save.coins} coins</p>
       <button class="play small" data-screen="boards">SEE BOARDS</button>`,
    );
  }

  showRace(): void {
    this.screen = "race";
    this.root.innerHTML = `
      <div class="hud">
        <button class="icon-btn pause" data-pause>II</button>
        <div class="timer" id="timer">0:00.00</div>
        <div class="pill coin" id="coins">● 0</div>
        <div class="stars-hud" id="starhud"></div>
        <div class="split" id="split">READY</div>
        <div class="speed" id="speed">0</div>
        <button class="tuck" data-tuck>TUCK</button>
        <div class="hint">Drag to steer · hold Tuck for speed</div>
      </div>`;
  }

  updateHud(time: number, coins: number, speed: number, split: string, splitClass: string, starsHtml: string): void {
    const timer = this.root.querySelector("#timer");
    if (!timer) return;
    timer.textContent = formatTime(time);
    const coin = this.root.querySelector("#coins");
    if (coin) coin.textContent = `● ${coins}`;
    const spd = this.root.querySelector("#speed");
    if (spd) spd.textContent = `${Math.round(speed * 3.6)}`;
    const sp = this.root.querySelector("#split");
    if (sp) {
      sp.textContent = split;
      sp.className = `split ${splitClass}`;
    }
    const sh = this.root.querySelector("#starhud");
    if (sh) sh.innerHTML = starsHtml;
  }

  showPause(): void {
    this.screen = "pause";
    this.root.insertAdjacentHTML("beforeend", `<div class="overlay sheet"><h2>Paused</h2><button class="play small" data-resume>RESUME</button><button class="ghostbtn" data-map>MAP</button></div>`);
  }

  showCrash(detail: string): void {
    this.screen = "crash";
    this.root.innerHTML = `
      <div class="crash">
        <div class="wipe">WIPEOUT!</div>
        <div class="crash-sub">${detail}</div>
        <button class="retry" data-retry>↻ TAP TO RETRY</button>
      </div>`;
  }

  showFail(time: number, need: number): void {
    this.screen = "fail";
    this.root.innerHTML = `
      <div class="crash">
        <div class="wipe slow">TOO SLOW</div>
        <div class="crash-sub">${formatTime(time)} · 1 star needs ${formatTime(need)}</div>
        <button class="retry" data-retry>↻ TAP TO RETRY</button>
        <button class="ghostbtn" data-map>MAP</button>
      </div>`;
  }

  showResults(opts: {
    level: number;
    time: number;
    stars: number;
    best: number | null;
    isBest: boolean;
    coins: number;
    targets: { three: number; two: number; one: number };
    hasGhost: boolean;
  }): void {
    this.screen = "results";
    this.root.innerHTML = `
      <div class="results">
        <div class="banner">LEVEL ${opts.level} COMPLETE</div>
        <div class="result-stars">${[1, 2, 3].map((n) => `<span class="${n <= opts.stars ? "on" : ""}">★</span>`).join("")}</div>
        <div class="finish-label">FINISH TIME</div>
        <div class="finish-time">${formatTime(opts.time)}</div>
        ${opts.isBest ? `<div class="ribbon">NEW BEST!</div>` : `<div class="bestline">Best ${opts.best ? formatTime(opts.best) : "—"}</div>`}
        <div class="targets">
          <div>★ 1 UNDER ${formatTime(opts.targets.one)}</div>
          <div>★ 2 UNDER ${formatTime(opts.targets.two)}</div>
          <div>★ 3 UNDER ${formatTime(opts.targets.three)}</div>
        </div>
        <div class="earned">COINS EARNED +${opts.coins}</div>
        <button class="play" data-next>NEXT</button>
        <div class="result-actions">
          <button class="bluebtn" data-retry>RETRY</button>
          <button class="bluebtn" data-ghost ${opts.hasGhost ? "" : "disabled"}>GHOST</button>
        </div>
        <button class="ghostbtn" data-map>MAP</button>
      </div>`;
    if (opts.stars === 3) confetti(this.root);
  }

  private handle(e: Event): void {
    const t = (e.target as HTMLElement).closest("button");
    if (!t) return;
    if (t.dataset.play) this.onPlay?.(t.dataset.play, false);
    if (t.dataset.daily) this.onPlay?.(t.dataset.daily, true);
    if (t.dataset.retry !== undefined) this.onRetry?.();
    if (t.dataset.next !== undefined) this.onNext?.();
    if (t.dataset.map !== undefined) this.onMap?.();
    if (t.dataset.ghost !== undefined) this.onGhost?.();
    if (t.dataset.mute !== undefined) this.onMute?.();
    if (t.dataset.pause !== undefined) this.onPause?.();
    if (t.dataset.resume !== undefined) this.onResume?.();
    if (t.dataset.buy) this.onBuy?.(t.dataset.buy);
    if (t.dataset.equip) this.onEquip?.(t.dataset.equip);
    if (t.dataset.screen === "boards") this.onScreen?.("boards");
    if (t.dataset.screen === "daily") this.onScreen?.("daily");
    if (t.dataset.screen === "shop") this.onScreen?.("shop");
    if (t.dataset.back !== undefined) this.onMap?.();
  }

  onScreen: ((screen: Screen) => void) | null = null;
}

function sheet(title: string, body: string): string {
  return `<div class="overlay sheet"><button class="ghostbtn back" data-back>BACK</button><h2>${title}</h2>${body}</div>`;
}

function starRow(n: number): string {
  return [1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}">★</i>`).join("");
}

function firstOpen(save: SaveData): string {
  const stars = totalStars(save);
  const open = [...COURSES].reverse().find((c) => stars >= c.starsRequired);
  return open?.id ?? COURSES[0].id;
}

function paintMap(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 390;
  const h = canvas.clientHeight || 780;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#3d93e6");
  sky.addColorStop(0.38, "#9fd0f6");
  sky.addColorStop(1, "#c8ebae");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(255,255,255,0.9)";
  cloud(ctx, w * 0.18, h * 0.1, 34);
  cloud(ctx, w * 0.78, h * 0.14, 42);
  cloud(ctx, w * 0.52, h * 0.08, 26);

  ctx.fillStyle = "#8eabc8";
  peak(ctx, w * 0.16, h * 0.28, w * 0.34, h * 0.2);
  peak(ctx, w * 0.86, h * 0.26, w * 0.36, h * 0.22);
  ctx.fillStyle = "#d9e6f2";
  peak(ctx, w * 0.5, h * 0.12, w * 0.5, h * 0.3);
  ctx.fillStyle = "#ffffff";
  peak(ctx, w * 0.5, h * 0.12, w * 0.22, h * 0.12);

  const hill = ctx.createLinearGradient(0, h * 0.34, 0, h);
  hill.addColorStop(0, "#8fd48a");
  hill.addColorStop(1, "#5fbf72");
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.4);
  ctx.bezierCurveTo(w * 0.25, h * 0.32, w * 0.45, h * 0.46, w * 0.7, h * 0.4);
  ctx.bezierCurveTo(w * 0.86, h * 0.36, w, h * 0.44, w, h * 0.44);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fill();

  ctx.fillStyle = "#3aa0d8";
  ctx.beginPath();
  ctx.ellipse(w * 0.18, h * 0.62, w * 0.16, h * 0.045, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#c99555";
  ctx.lineWidth = 34;
  ctx.lineCap = "round";
  const path = [
    [0.5, 0.78],
    [0.62, 0.64],
    [0.4, 0.51],
    [0.58, 0.38],
    [0.48, 0.24],
  ];
  ctx.beginPath();
  ctx.moveTo(w * path[0][0], h * path[0][1]);
  for (let i = 1; i < path.length; i++) ctx.lineTo(w * path[i][0], h * path[i][1]);
  ctx.stroke();
  ctx.strokeStyle = "#f0d7a4";
  ctx.lineWidth = 22;
  ctx.stroke();

  for (let i = 0; i < 22; i++) {
    const x = 12 + ((i * 53) % (w - 24));
    const y = h * 0.46 + ((i * 41) % (h * 0.42));
    pine(ctx, x, y, 18 + (i % 5) * 3);
  }
  cabin(ctx, w * 0.78, h * 0.58);
  cabin(ctx, w * 0.84, h * 0.64);
}

function peak(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y + h);
  ctx.lineTo(x, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.closePath();
  ctx.fill();
}

function pine(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = "#6b4428";
  ctx.fillRect(x - 2, y - 2, 4, 8);
  ctx.fillStyle = "#1f7a4d";
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x - s * 0.42, y);
  ctx.lineTo(x + s * 0.42, y);
  ctx.fill();
  ctx.fillStyle = "#f4fbff";
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x - s * 0.16, y - s * 0.62);
  ctx.lineTo(x + s * 0.16, y - s * 0.62);
  ctx.fill();
}

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, s, s * 0.55, 0, 0, Math.PI * 2);
  ctx.ellipse(x + s * 0.6, y + 4, s * 0.7, s * 0.42, 0, 0, Math.PI * 2);
  ctx.ellipse(x - s * 0.55, y + 3, s * 0.6, s * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
}

function cabin(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = "#c9844a";
  ctx.fillRect(x, y, 28, 18);
  ctx.fillStyle = "#8d3b32";
  ctx.beginPath();
  ctx.moveTo(x - 4, y);
  ctx.lineTo(x + 14, y - 12);
  ctx.lineTo(x + 32, y);
  ctx.fill();
}

function confetti(root: HTMLElement): void {
  const layer = document.createElement("div");
  layer.className = "confetti";
  for (let i = 0; i < 28; i++) {
    const bit = document.createElement("i");
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = ["#ff4d6d", "#ffd60a", "#4cc9f0", "#80ed99", "#c77dff"][i % 5];
    bit.style.animationDelay = `${Math.random() * 0.4}s`;
    layer.appendChild(bit);
  }
  root.appendChild(layer);
}

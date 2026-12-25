import { RACE_RULES } from "../config/gameplay";
import type { Racer } from "./race";
import { formatTime } from "../shared/math";

export type HudHandlers = {
  onRetry: () => void;
  onNext: () => void;
  onPause: () => void;
  onResume: () => void;
  onQuality: () => void;
};

export class RaceHud {
  readonly root: HTMLElement;
  readonly brakeButton: HTMLButtonElement;
  private readonly speed: HTMLElement;
  private readonly ridingStatus: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly place: HTMLElement;
  private readonly coins: HTMLElement;
  private readonly countdown: HTMLElement;
  private readonly overlay: HTMLElement;

  constructor(root: HTMLElement, private readonly handlers: HudHandlers, private readonly racerCount: number) {
    this.root = root;
    const { threeSeconds, twoSeconds, oneSeconds } = RACE_RULES.stars;
    root.innerHTML = `
      <div class="race-hud" id="race-hud">
        <button type="button" class="pause-btn" id="pause-btn" aria-label="Pause">❚❚</button>
        <div class="timer-pill" id="race-timer">0:00.00</div>
        <div class="coin-pill"><span class="coin-dot"></span><span id="race-coins">0</span></div>
        <div class="place-pill" id="race-place">${ordinal(racerCount)}/${racerCount}</div>
        <div class="star-pill" id="race-stars">
          <span>★ ${formatTime(threeSeconds).slice(0, -3)}</span><span>★★ ${formatTime(twoSeconds).slice(0, -3)}</span><span>★★★ ${formatTime(oneSeconds).slice(0, -3)}</span>
        </div>
        <div class="speed-pill">
          <div><span id="race-speed">0</span> <span class="speed-unit">km/h</span></div>
          <span id="riding-status" class="riding-status"></span>
        </div>
        <button type="button" class="brake-btn" title="Hold to brake (Shift or X)">BRAKE</button>
      </div>
      <div class="countdown" id="countdown" hidden>3</div>
      <div class="race-overlay" id="race-overlay" hidden></div>
    `;
    this.speed = root.querySelector("#race-speed")!;
    this.ridingStatus = root.querySelector("#riding-status")!;
    this.brakeButton = root.querySelector(".brake-btn")!;
    this.timer = root.querySelector("#race-timer")!;
    this.place = root.querySelector("#race-place")!;
    this.coins = root.querySelector("#race-coins")!;
    this.countdown = root.querySelector("#countdown")!;
    this.overlay = root.querySelector("#race-overlay")!;
    this.bindTap(root.querySelector("#pause-btn")!, () => handlers.onPause());
  }

  private bindTap(target: Element, handler: () => void): void {
    let armed = false;
    target.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      armed = true;
    });
    target.addEventListener("pointerup", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!armed) return;
      armed = false;
      handler();
    });
    target.addEventListener("pointercancel", () => {
      armed = false;
    });
  }

  setHudVisible(visible: boolean): void {
    (this.root.querySelector("#race-hud") as HTMLElement).hidden = !visible;
  }

  update(time: number, place: number, coins: number, racer: Racer): void {
    // Simulation speed is metres per second.
    const speed = String(Math.round(racer.speed * 3.6));
    const status = racer.crashed ? "RECOVERING" : racer.finished ? "FINISHED"
      : racer.braking === "slide" ? "SLIDE" : racer.braking === "foot" ? "BRAKING"
      : racer.nearMiss > 0 ? "NEAR MISS" : racer.tuck ? "TUCK"
      : racer.drafting ? "DRAFTING" : racer.boost > 0 ? "BOOST" : "";
    if (this.speed.textContent !== speed) this.speed.textContent = speed;
    if (this.ridingStatus.textContent !== status) this.ridingStatus.textContent = status;
    this.brakeButton.disabled = racer.finished;
    this.timer.textContent = formatTime(time);
    this.place.textContent = `${ordinal(place)}/${this.racerCount}`;
    this.coins.textContent = String(coins);
  }

  showCountdown(text: string | null): void {
    if (!text) {
      this.countdown.hidden = true;
      return;
    }
    this.countdown.hidden = false;
    this.countdown.textContent = text;
  }

  hideOverlay(): void {
    this.overlay.hidden = true;
    this.overlay.innerHTML = "";
  }

  showPause(low: boolean): void {
    this.overlay.hidden = false;
    this.overlay.innerHTML = `
      <div class="result-card">
        <h2>PAUSED</h2>
        <button type="button" class="gloss-btn gloss-btn--green" id="resume-btn">RESUME</button>
        <button type="button" class="gloss-btn gloss-btn--blue" id="quality-btn">${low ? "QUALITY: LOW" : "QUALITY: HIGH"}</button>
        <button type="button" class="gloss-btn gloss-btn--blue" id="pause-retry">RETRY</button>
      </div>
    `;
    this.bindTap(this.overlay.querySelector("#resume-btn")!, () => this.handlers.onResume());
    this.bindTap(this.overlay.querySelector("#quality-btn")!, () => this.handlers.onQuality());
    this.bindTap(this.overlay.querySelector("#pause-retry")!, () => this.handlers.onRetry());
  }

  showLost(place: number, time: number): void {
    this.overlay.hidden = false;
    this.overlay.innerHTML = `
      <div class="result-card lost-card">
        <div class="lost-kicker">RACE LOST</div>
        <h2>${ordinal(place)} PLACE</h2>
        <p>Finish 1st to pass the level.</p>
        <div class="finish-time">${formatTime(time)}</div>
        <button type="button" class="gloss-btn gloss-btn--green" id="lost-retry">RETRY</button>
      </div>
    `;
    this.bindTap(this.overlay.querySelector("#lost-retry")!, () => this.handlers.onRetry());
  }

  showWin(levelId: number, time: number, stars: number, coins: number, best: boolean): void {
    this.overlay.hidden = false;
    const { threeSeconds, twoSeconds, oneSeconds } = RACE_RULES.stars;
    const starHtml = [1, 2, 3].map((n) => `<span class="big-star ${n <= stars ? "on" : ""}">★</span>`).join("");
    this.overlay.innerHTML = `
      <div class="complete-card">
        <div class="complete-banner">LEVEL ${levelId} COMPLETE</div>
        <div class="star-row">${starHtml}</div>
        <div class="finish-label">FINISH TIME</div>
        <div class="finish-time">${formatTime(time)}</div>
        ${best ? `<div class="best-flag">NEW BEST!</div>` : ""}
        <div class="target-list">
          <div>★ 1 STAR · UNDER ${formatTime(oneSeconds)}</div>
          <div>★★ 2 STARS · UNDER ${formatTime(twoSeconds)}</div>
          <div>★★★ 3 STARS · UNDER ${formatTime(threeSeconds)}</div>
        </div>
        <div class="coins-earned">COINS EARNED <b>+${coins}</b></div>
        <button type="button" class="gloss-btn gloss-btn--green next-btn" id="next-btn">NEXT →</button>
        <button type="button" class="gloss-btn gloss-btn--blue" id="win-retry">↻ RETRY</button>
      </div>
    `;
    this.bindTap(this.overlay.querySelector("#next-btn")!, () => this.handlers.onNext());
    this.bindTap(this.overlay.querySelector("#win-retry")!, () => this.handlers.onRetry());
  }
}

function ordinal(place: number): string {
  if (place === 1) return "1st";
  if (place === 2) return "2nd";
  if (place === 3) return "3rd";
  return "4th";
}

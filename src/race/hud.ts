import { INPUT, POWER_UPS } from "../config/gameplay";
import { COIN_EFFECTS } from "../config/rendering";
import type { Racer } from "./race";
import type { TrackSample } from "./course";
import { formatTime } from "../shared/math";
import { starsForPlace } from "./scoring";

export type HudHandlers = {
  onRetry: () => void;
  onNext: () => void;
  onPause: () => void;
  onResume: () => void;
  onQuality: () => void;
  onSpeedBooster: () => void;
};

export class RaceHud {
  readonly root: HTMLElement;
  private readonly speed: HTMLElement;
  private readonly ridingStatus: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly place: HTMLElement;
  private readonly positionRating: HTMLElement;
  private readonly coins: HTMLElement;
  private coinPulse?: Animation;
  private readonly countdown: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly booster: HTMLButtonElement;
  private readonly boosterQuantity: HTMLElement;
  private readonly magnetTimer: HTMLElement;
  private readonly roadReadout: HTMLElement | null;

  constructor(root: HTMLElement, private readonly handlers: HudHandlers, private readonly racerCount: number, showRoadReadout = false) {
    this.root = root;
    root.innerHTML = `
      <div class="race-hud" id="race-hud">
        <button type="button" class="pause-btn" id="pause-btn" aria-label="Pause">❚❚</button>
        <div class="timer-pill" id="race-timer">0:00.00</div>
        <div class="coin-pill"><span class="coin-dot"></span><span id="race-coins">0</span></div>
        <div class="place-pill" role="group" aria-label="Race position and current star rating">
          <span id="race-place"></span><span class="position-rating" id="position-rating"></span>
        </div>
        <div class="speed-pill">
          <div><span id="race-speed">0</span> <span class="speed-unit">km/h</span></div>
          <span id="riding-status" class="riding-status"></span>
        </div>
        <div class="power-ups">
          <div class="power-up-time power-up-time--magnet" id="magnet-time" hidden></div>
        </div>
        ${showRoadReadout ? `
          <div class="road-readout" role="group" aria-label="Road geometry">
            <strong data-road-section></strong>
            <span data-road-width></span>
            <span data-road-grade></span>
            <span data-road-bank></span>
          </div>
        ` : ""}
        <button type="button" class="booster-button" id="booster-button" hidden
          aria-label="Speed booster" aria-keyshortcuts="${INPUT.speedBooster.toUpperCase()}"
          title="Speed booster (${INPUT.speedBooster.toUpperCase()})">
          <img class="booster-icon" src="${import.meta.env.BASE_URL}race/speed-booster.webp" alt="" draggable="false">
          <span class="booster-quantity" id="booster-quantity" aria-hidden="true"></span>
        </button>
      </div>
      <div class="countdown" id="countdown" hidden>3</div>
      <div class="race-overlay" id="race-overlay" hidden></div>
    `;
    this.speed = root.querySelector("#race-speed")!;
    this.ridingStatus = root.querySelector("#riding-status")!;
    this.timer = root.querySelector("#race-timer")!;
    this.place = root.querySelector("#race-place")!;
    this.positionRating = root.querySelector("#position-rating")!;
    this.coins = root.querySelector("#race-coins")!;
    this.countdown = root.querySelector("#countdown")!;
    this.overlay = root.querySelector("#race-overlay")!;
    this.booster = root.querySelector("#booster-button")!;
    this.boosterQuantity = root.querySelector("#booster-quantity")!;
    this.magnetTimer = root.querySelector("#magnet-time")!;
    this.roadReadout = root.querySelector(".road-readout");
    this.booster.addEventListener("click", handlers.onSpeedBooster);
    this.booster.addEventListener("pointerdown", (event) => event.stopPropagation());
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

  updateRoad(name: string, { halfWidth, tangent, crossfall }: TrackSample): void {
    if (!this.roadReadout) return;
    const grade = 100 * tangent.y / Math.hypot(tangent.x, tangent.z);
    const bank = Math.atan(crossfall) * 180 / Math.PI;
    const fields = {
      section: name,
      width: `Width ${(halfWidth * 2).toFixed(1)} m`,
      grade: `Grade ${signedDecimal(grade)}%`,
      bank: `Bank ${signedDecimal(bank)}°`,
    };
    for (const [key, text] of Object.entries(fields)) {
      const field = this.roadReadout.querySelector(`[data-road-${key}]`)!;
      if (field.textContent !== text) field.textContent = text;
    }
  }

  flashCoinReward(): void {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { peakScale, peakOffset, durationMs } = COIN_EFFECTS.counter;
    this.coinPulse?.cancel();
    this.coinPulse = this.coins.animate(
      [{ scale: "1" }, { scale: String(peakScale), offset: peakOffset }, { scale: "1" }],
      { duration: durationMs, easing: "ease-out" },
    );
  }

  updatePowerUps(racer: Racer, quantity: number, canActivate: boolean): void {
    const active = racer.speedBooster > 0;
    this.booster.hidden = quantity === 0 && !active;
    this.booster.disabled = !canActivate;
    this.booster.classList.toggle("booster-button--active", active);
    if (active) {
      const remaining = racer.speedBooster / POWER_UPS.speedBooster.duration;
      this.booster.style.setProperty("--booster-remaining", `${remaining * 100}%`);
    }
    const count = String(quantity);
    if (this.boosterQuantity.textContent !== count) {
      this.boosterQuantity.textContent = count;
      this.booster.setAttribute("aria-label", `Speed booster, ${count} remaining`);
    }
    this.showPowerUpTime(this.magnetTimer, "Magnet", racer.magnet);
  }

  private showPowerUpTime(element: HTMLElement, name: string, remaining: number): void {
    element.hidden = remaining <= 0;
    const text = `${name} ${Math.ceil(remaining * 10) / 10}s`;
    if (remaining > 0 && element.textContent !== text) element.textContent = text;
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
    this.timer.textContent = formatTime(time);
    const position = `${ordinal(place)}/${this.racerCount}`;
    if (this.place.textContent !== position) {
      this.place.textContent = position;
      this.positionRating.textContent = `${starsForPlace(place)}★`;
    }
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
        <button type="button" class="gloss-btn gloss-btn--blue" id="pause-map">BACK TO MAP</button>
      </div>
    `;
    this.bindTap(this.overlay.querySelector("#resume-btn")!, () => this.handlers.onResume());
    this.bindTap(this.overlay.querySelector("#quality-btn")!, () => this.handlers.onQuality());
    this.bindTap(this.overlay.querySelector("#pause-retry")!, () => this.handlers.onRetry());
    this.bindTap(this.overlay.querySelector("#pause-map")!, () => this.handlers.onNext());
  }

  showLost(place: number, time: number, best: boolean): void {
    this.overlay.hidden = false;
    this.overlay.innerHTML = `
      <div class="result-card lost-card">
        <div class="lost-kicker">RACE LOST</div>
        <h2>${ordinal(place)} PLACE</h2>
        <p>0 stars. Finish in the top 3 to complete the level.</p>
        <div class="finish-time">${formatTime(time)}</div>
        ${best ? `<div class="best-flag">NEW BEST TIME</div>` : ""}
        <button type="button" class="gloss-btn gloss-btn--green" id="lost-retry">RETRY</button>
        <button type="button" class="gloss-btn gloss-btn--blue" id="lost-map">BACK TO MAP</button>
      </div>
    `;
    this.bindTap(this.overlay.querySelector("#lost-retry")!, () => this.handlers.onRetry());
    this.bindTap(this.overlay.querySelector("#lost-map")!, () => this.handlers.onNext());
  }

  showWin(levelId: number, place: number, time: number, stars: number, coins: number, best: boolean): void {
    this.overlay.hidden = false;
    const starHtml = [1, 2, 3].map((n) => `<span class="big-star ${n <= stars ? "on" : ""}">★</span>`).join("");
    this.overlay.innerHTML = `
      <div class="complete-card">
        <div class="complete-banner">LEVEL ${levelId} COMPLETE</div>
        <div class="star-row" role="img" aria-label="${stars} of 3 stars">${starHtml}</div>
        <div class="finish-label">${ordinal(place)} PLACE</div>
        <div class="finish-time">${formatTime(time)}</div>
        ${best ? `<div class="best-flag">NEW BEST TIME</div>` : ""}
        <div class="coins-earned">COINS EARNED <b>+${coins}</b></div>
        <button type="button" class="gloss-btn gloss-btn--green next-btn" id="next-btn">NEXT →</button>
        <button type="button" class="gloss-btn gloss-btn--blue" id="win-retry">↻ RETRY</button>
      </div>
    `;
    this.bindTap(this.overlay.querySelector("#next-btn")!, () => this.handlers.onNext());
    this.bindTap(this.overlay.querySelector("#win-retry")!, () => this.handlers.onRetry());
  }
}

function signedDecimal(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}`;
}

function ordinal(place: number): string {
  const lastTwo = place % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${place}${suffix}`;
}

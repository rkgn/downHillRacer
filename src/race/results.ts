import { RESULTS } from "../config/results";
import type { ResultsFrame } from "../rendering/resultsShot";
import { formatTime, ordinal } from "../shared/math";
import type { RewardBreakdown } from "./rewards";

export type RaceResultView = {
  levelNumber: number;
  place: number;
  field: number;
  seconds: number;
  stars: number;
  best: boolean;
  rewards: RewardBreakdown;
  adCoins: number;
  testReward?: boolean;
  adOffer?: number;
  notice?: string;
  nextHint?: string;
  onNext?: () => void;
  onUpgrade?: () => void;
  onAd?: () => void;
  onSave?: () => void;
  adPending?: boolean;
  saving?: boolean;
};

const coinText = (value: number) => `+${value.toLocaleString("en-US")}`;
const starPath = "M30 3 38.5 20.5 58 23.3 44 37 47.3 56.5 30 47.3 12.7 56.5 16 37 2 23.3 21.5 20.5Z";

function star(number: number, earned: boolean): string {
  const delay = RESULTS.motion.firstStarMs + (number - 1) * RESULTS.motion.starStaggerMs;
  return `<svg viewBox="0 0 60 60" class="race-result-star${earned ? " is-earned" : ""}"
    style="--star-delay:${delay}ms" aria-hidden="true">
    <path class="race-result-star-edge" d="${starPath}"/>
    <path class="race-result-star-light" d="M30 3 30 31 2 23.3 21.5 20.5Z M30 31 58 23.3 38.5 20.5Z M30 31 47.3 56.5 30 47.3Z"/>
    <path class="race-result-star-shade" d="M30 31 16 37 12.7 56.5Z M30 31 44 37 58 23.3Z"/>
  </svg>`;
}

function confetti(): string {
  return Array.from({ length: RESULTS.confettiCount }, (_, index) => {
    const x = (index * 37 + 5) % 100;
    const drop = 19 + index % 6 * 4;
    const turn = (index % 2 ? -1 : 1) * (155 + index * 17);
    return `<i style="--x:${x}%;--drop:${drop}cqh;--turn:${turn}deg;--wait:${index % 7 * 39}ms"></i>`;
  }).join("");
}

export class RaceResults {
  private frame?: ResultsFrame;
  private coinFrame?: number;
  private coinTarget?: number;
  private displayedCoins = 0;
  private readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(private readonly overlay: HTMLElement, view: RaceResultView, private readonly actions: {
    onHome: () => void;
    onRetry: () => void;
  }) {
    const { place, field, stars, seconds, levelNumber } = view;
    const podium = stars > 0;
    const { titleMs, starMs, actionsMs, confettiMs } = RESULTS.motion;
    overlay.classList.add("race-overlay--result");
    overlay.hidden = false;
    overlay.onscroll = () => this.invalidateFrame();
    overlay.innerHTML = `
      <section class="race-result race-result--${podiumClass(place)}" aria-labelledby="result-title"
        style="--title-ms:${titleMs}ms;--star-ms:${starMs}ms;--actions-ms:${actionsMs}ms;--confetti-ms:${confettiMs}ms">
        <header class="race-result-header">
          <h2 id="result-title" tabindex="-1">${podium ? `${ordinal(place)} Place` : "Race Lost"}</h2>
          <p>${podium ? `of ${field} riders` : `${ordinal(place)} <span>of ${field} riders</span>`}</p>
        </header>
        <div class="race-result-scene" data-result-scene aria-hidden="true">
          ${podium ? `<div class="race-result-confetti">${confetti()}</div>` : ""}
        </div>
        <div class="race-result-plaque">
          <div class="race-result-ribbon">${podium ? `Level ${levelNumber} Complete` : "Top 3 Earn Stars"}</div>
          <div class="race-result-stars" role="img" aria-label="${stars} of 3 stars">
            ${[1, 2, 3].map(number => star(number, number <= stars)).join("")}
          </div>
          <div class="race-result-stats">
            <div class="race-result-stat">
              <span>Finish Time</span>
              <strong>${formatTime(seconds)}</strong>
              <span class="race-result-best" data-result-best hidden>New Personal Best!</span>
            </div>
            <div class="race-result-stat">
              <span data-result-coins-label>Coins Earned</span>
              <strong class="race-result-coins"><svg viewBox="0 0 48 48" aria-hidden="true"><use href="#coin-icon"/></svg>
                <span aria-hidden="true" data-result-counter></span><span class="race-result-sr" data-result-coin-total></span>
              </strong>
            </div>
          </div>
          <dl class="race-result-breakdown" data-result-breakdown></dl>
        </div>
        <footer class="race-result-footer">
          <p class="race-result-note" data-result-next hidden></p>
          <p class="race-result-note" role="status" data-result-notice></p>
          <div class="race-result-actions">
            <button class="race-result-button race-result-primary" type="button" data-result-play-next hidden>Next Level <span aria-hidden="true">➜</span></button>
            <div class="race-result-secondary">
              <button class="race-result-button" type="button" data-result-retry><span aria-hidden="true">↻</span> Retry</button>
              <button class="race-result-button" type="button" data-result-upgrade hidden>Upgrade</button>
              <button class="race-result-button" type="button" data-result-home>Home</button>
            </div>
            <button class="race-result-button race-result-ad" type="button" data-result-ad disabled>
              <span aria-hidden="true">▶</span>
              <span><strong data-result-ad-title></strong><small data-result-ad-detail></small></span>
            </button>
            <button class="race-result-button race-result-ad" type="button" data-result-save hidden>Save Rewards</button>
          </div>
        </footer>
      </section>`;
    this.show(view);
    this.get("#result-title").focus({ preventScroll: true });
  }

  private get<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.overlay.querySelector<T>(selector)!;
  }

  show(view: RaceResultView): void {
    this.invalidateFrame();
    const { rewards, adCoins, adOffer, adPending } = view;
    this.get("[data-result-best]").hidden = !view.best;
    const pending = Boolean(view.saving || view.onSave);
    this.get("[data-result-coins-label]").textContent = pending ? "Coins Pending" : "Coins Earned";
    const breakdown = [
      ["Coins collected", rewards.collected], ["Podium", rewards.podium], ["First clear", rewards.firstCompletion],
      ["Replay", rewards.repeat], ["Ad bonus", adCoins],
    ] as const;
    this.get("[data-result-breakdown]").innerHTML = breakdown.filter(([, value]) => value > 0)
      .map(([label, value]) => `<div><dt>${label}</dt><dd>${coinText(value)}</dd></div>`).join("");
    const nextHint = this.get("[data-result-next]");
    nextHint.textContent = view.nextHint ?? "";
    nextHint.hidden = !view.nextHint;
    this.get("[data-result-notice]").textContent = view.notice ?? "";

    const action = (name: string, handler: (() => void) | undefined, visible = Boolean(handler)) => {
      const button = this.get<HTMLButtonElement>(`[data-result-${name}]`);
      button.hidden = !visible;
      button.disabled = Boolean(view.saving);
      button.onclick = handler ?? null;
      return button;
    };
    const next = action("play-next", view.onNext);
    const retry = action("retry", this.actions.onRetry);
    retry.classList.toggle("race-result-primary", next.hidden);
    action("home", this.actions.onHome);
    action("upgrade", view.onUpgrade);
    action("save", view.onSave);
    const enabled = !!view.onAd && !!adOffer && !pending && !adPending && !adCoins;
    const ad = action("ad", enabled ? view.onAd : undefined, true);
    ad.disabled = !enabled;
    ad.setAttribute("aria-disabled", String(!enabled));
    this.get("[data-result-ad-title]").textContent = "2× Coins";
    this.get("[data-result-ad-detail]").textContent = view.testReward
      ? adCoins ? "Test claimed" : enabled ? `Test only · ${coinText(adOffer!)}` : "Test only"
      : adPending ? "Opening Ad…" : adCoins ? "Claimed"
      : enabled ? `Optional ad · ${coinText(adOffer!)}` : "Unavailable";
    this.countCoins(pending ? undefined : rewards.total + adCoins);
  }

  private countCoins(total?: number): void {
    const counter = this.get("[data-result-counter]");
    if (total === undefined) {
      counter.textContent = "…";
      return;
    }
    if (total === this.coinTarget) return;
    this.coinTarget = total;
    this.get("[data-result-coin-total]").textContent = total.toLocaleString("en-US");
    if (this.coinFrame !== undefined) cancelAnimationFrame(this.coinFrame);
    this.coinFrame = undefined;
    this.coinFrame = undefined;
    const update = (value: number) => { counter.textContent = coinText(this.displayedCoins = value); };
    const initial = this.displayedCoins;
    if (this.reducedMotion || initial === total) {
      update(total);
      return;
    }
    update(initial);
    const started = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / RESULTS.motion.coinMs);
      update(Math.round(initial + (total - initial) * (1 - (1 - t) ** 3)));
      this.coinFrame = t < 1 ? requestAnimationFrame(step) : undefined;
    };
    this.coinFrame = requestAnimationFrame(step);
  }

  invalidateFrame(): void { this.frame = undefined; }

  sceneFrame(): ResultsFrame {
    if (!this.frame) {
      const stage = this.overlay.getBoundingClientRect();
      const scene = this.get("[data-result-scene]").getBoundingClientRect();
      this.frame = { width: Math.max(1, stage.width), height: Math.max(1, stage.height),
        top: scene.top - stage.top, opening: Math.max(1, scene.height) };
    }
    return this.frame;
  }

  dispose(): void {
    if (this.coinFrame !== undefined) cancelAnimationFrame(this.coinFrame);
    this.overlay.onscroll = null;
  }
}

function podiumClass(place: number): string {
  return place === 1 ? "gold" : place === 2 ? "silver" : place === 3 ? "bronze" : "loss";
}

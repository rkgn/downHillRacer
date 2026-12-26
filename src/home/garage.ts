import { GARAGE_PREVIEW } from "../config/rendering";
import {
  BOARD_ATTRIBUTES, BOARD_ATTRIBUTE_KEYS, SKATEBOARDS, SKATEBOARD_IDS, upgradePrice,
  type BoardAttribute, type SkateboardId, type qualifyEquipment,
} from "../content/equipment";
import { purchaseRequirements, type EquipmentAction } from "../persistence/equipment";
import type { SaveData } from "../persistence/save";
import type { CampaignDefinition } from "../content/levels";
import { createBoardPreview } from "../rendering/boardPreview";

type Qualification = ReturnType<typeof qualifyEquipment>;
export type GarageResult = Readonly<{ ok: boolean; message: string }>;

const ICONS: Record<BoardAttribute, string> = {
  maxNormalSpeed: "speed", acceleration: "acceleration", handling: "handling",
  stability: "stability", recovery: "recovery", landingControl: "landing",
};
const coins = new Intl.NumberFormat("en-US");
const coinText = (value: number) => `${coins.format(value)} coins`;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(id: string, viewBox: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const use = document.createElementNS(ns, "use");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `#${id}`);
  svg.append(use);
  return svg;
}

function performanceMeter(current: number, target: number, label: string) {
  const meter = element("progress", "equipment-meter");
  meter.max = 1;
  meter.value = target > 0 ? Math.min(1, current / target) : 1;
  meter.setAttribute("aria-label", label);
  return meter;
}

export function renderRaceReadiness(host: HTMLElement, qualification?: Qualification): void {
  const target = qualification?.allowed ? qualification.recommendedPR ?? qualification.minimumPR : qualification?.minimumPR;
  host.replaceChildren();
  host.hidden = !qualification || target === undefined;
  if (!qualification || target === undefined) return;
  host.classList.toggle("is-locked", !qualification.allowed);
  host.append(
    element("span", "", !qualification.allowed ? "Upgrade your skateboard" : qualification.belowRecommended ? "Upgrades recommended" : "Ready to race"),
    performanceMeter(qualification.rating, target, qualification.allowed ? "Race preparation" : "Progress toward race entry"),
  );
}

export function swipeBoardDirection(dx: number, dy: number, elapsed: number, width: number): -1 | 0 | 1 {
  const { minDistance, maxDistance, widthFactor, axisRatio, maxMs } = GARAGE_PREVIEW.swipe;
  const threshold = Math.min(maxDistance, Math.max(minDistance, width * widthFactor));
  return elapsed <= maxMs && Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * axisRatio ? (dx < 0 ? 1 : -1) : 0;
}

export function initGarage(
  dialog: HTMLDialogElement, transact: (action: EquipmentAction) => Promise<GarageResult>,
  onRace: (report: (message: string) => void) => void,
) {
  const wallet = dialog.querySelector<HTMLElement>("#garage-wallet")!;
  const amount = dialog.querySelector<HTMLElement>("#garage-coins")!;
  const fixture = dialog.querySelector<HTMLElement>("#garage-fixture")!;
  const catalog = dialog.querySelector<HTMLElement>("#garage-catalog")!;
  const previewHost = dialog.querySelector<HTMLElement>("#garage-preview")!;
  const title = dialog.querySelector<HTMLElement>("#garage-board-name")!;
  const status = dialog.querySelector<HTMLElement>("#garage-status")!;
  const upgrades = dialog.querySelector<HTMLElement>("#garage-upgrades")!;
  const requirementsPanel = dialog.querySelector<HTMLDetailsElement>("#garage-requirements")!;
  const goals = dialog.querySelector<HTMLElement>("#garage-goals")!;
  const actionSlot = dialog.querySelector<HTMLElement>("#garage-action")!;
  const race = dialog.querySelector<HTMLButtonElement>("#garage-race")!;
  const readiness = dialog.querySelector<HTMLElement>("#garage-readiness")!;
  const message = dialog.querySelector<HTMLElement>("#garage-message")!;
  const back = dialog.querySelector<HTMLButtonElement>("#garage-back-button")!;
  const scroll = dialog.querySelector<HTMLElement>(".garage__scroll")!;
  let save: SaveData;
  let campaign: CampaignDefinition | undefined;
  let selected: SkateboardId;
  let qualification: Qualification | undefined;
  let preview: ReturnType<typeof createBoardPreview> | undefined;
  let pending = false;
  let session = 0;
  let lastCoins: number | undefined;
  let messageTimer: number | undefined;
  let pointer: { id: number; x: number; y: number; lastX: number; lastY: number; time: number } | undefined;

  function clearNotice() {
    window.clearTimeout(messageTimer);
    message.replaceChildren();
  }

  function notice(text: string, warning = false) {
    if (!dialog.open) return;
    clearNotice();
    message.classList.toggle("is-warning", warning);
    message.append(element("span", "garage__feedback", text));
    messageTimer = window.setTimeout(clearNotice, GARAGE_PREVIEW.motion.feedbackMs);
  }

  function select(board: SkateboardId, direction: number) {
    if (board === selected) return;
    selected = board;
    requirementsPanel.open = false;
    scroll.scrollTop = 0;
    clearNotice();
    preview?.show(SKATEBOARDS[selected].preview, direction);
    render();
  }

  function step(delta: number) {
    const next = (SKATEBOARD_IDS.indexOf(selected) + delta + SKATEBOARD_IDS.length) % SKATEBOARD_IDS.length;
    select(SKATEBOARD_IDS[next], delta);
  }

  async function submit(action: EquipmentAction, button: HTMLButtonElement) {
    if (pending) return;
    const thisSession = session;
    pending = true;
    button.setAttribute("aria-disabled", "true");
    try {
      const result = await transact(action);
      const changed = result.ok && action.board === selected && thisSession === session ? action : undefined;
      if (dialog.open && thisSession === session) notice(result.message, !result.ok);
      if (dialog.open) render(changed);
    } catch {
      if (dialog.open && thisSession === session) notice("Couldn't update your skateboard. Try again.", true);
      if (dialog.open) render();
    } finally {
      pending = false;
    }
  }

  function afford(price: number) {
    if (save.coins >= price) return true;
    notice(`You need ${coins.format(price - save.coins)} more coins.`, true);
    return false;
  }

  function renderOffer(owned: boolean, unlocked: boolean) {
    actionSlot.replaceChildren();
    actionSlot.hidden = save.equipment.equipped === selected;
    if (actionSlot.hidden) return;
    const definition = SKATEBOARDS[selected];
    const button = element("button", "garage__button garage__offer");
    button.type = "button";
    button.dataset.garageFocus = "board-action";
    if (owned) {
      button.classList.add("garage__offer--equip");
      button.textContent = "Equip";
      button.setAttribute("aria-label", `Equip ${definition.name}`);
      button.onclick = () => void submit({ kind: "equip", board: selected }, button);
    } else {
      button.classList.toggle("is-unavailable", !unlocked || save.coins < definition.price);
      if (unlocked && save.coins < definition.price) button.setAttribute("aria-disabled", "true");
      button.append(element("span", "", unlocked ? "Buy" : "Locked"), icon("coin-icon", "0 0 48 48"), element("span", "", coins.format(definition.price)));
      button.setAttribute("aria-label", unlocked ? `Buy ${definition.name} for ${coinText(definition.price)}` : `View unlock requirements for ${definition.name}, ${coinText(definition.price)}`);
      button.onclick = () => {
        if (!unlocked) {
          requirementsPanel.open = true;
          const panelTop = requirementsPanel.getBoundingClientRect().top;
          const viewportTop = scroll.getBoundingClientRect().top;
          scroll.scrollTop += panelTop - viewportTop;
          requirementsPanel.querySelector("summary")?.focus({ preventScroll: true });
        } else if (afford(definition.price)) void submit({ kind: "buy", board: selected }, button);
      };
    }
    actionSlot.append(button);
  }

  function render(changed?: EquipmentAction) {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.garageFocus;
    const { owned, equipped } = save.equipment;
    const definition = SKATEBOARDS[selected];
    const purchased = owned[selected];
    const requirements = purchaseRequirements(save, selected, campaign);
    const unlocked = requirements.every(check => check.met);
    const boardStatus = selected === equipped ? "Equipped" : purchased ? "Owned" : unlocked ? "For sale" : "Locked";
    const equippedName = SKATEBOARDS[equipped].name;

    wallet.setAttribute("aria-label", coinText(save.coins));
    if (lastCoins !== save.coins || !amount.childElementCount) {
      amount.replaceChildren(element("span", lastCoins !== undefined && lastCoins !== save.coins ? "is-updated" : "", coins.format(save.coins)));
      lastCoins = save.coins;
    }
    catalog.replaceChildren(...SKATEBOARD_IDS.map((id, i) => {
      const button = element("button", "garage__dot");
      button.type = "button";
      button.dataset.garageFocus = `board-${id}`;
      button.setAttribute("aria-label", SKATEBOARDS[id].name);
      button.setAttribute("aria-pressed", String(id === selected));
      button.onclick = () => select(id, Math.sign(i - SKATEBOARD_IDS.indexOf(selected)));
      return button;
    }));
    title.textContent = definition.name;
    status.replaceChildren(element("span", changed?.kind === "buy" || changed?.kind === "equip" ? "is-confirmed" : "",
      boardStatus === "Equipped" ? "✓ Equipped" : boardStatus));
    status.dataset.status = boardStatus;
    requirementsPanel.hidden = !!purchased || !requirements.length || unlocked;
    goals.replaceChildren(...(requirementsPanel.hidden ? [] : requirements.map(({ label, met, performance }) => {
      const item = element("li", met ? "is-met" : "");
      item.append(element("span", "garage__goal-mark", met ? "✓" : "○"), element("span", "", label));
      if (performance && !met) item.append(performanceMeter(performance.current, performance.target, "Progress toward board unlock"));
      return item;
    })));
    renderOffer(!!purchased, unlocked);

    upgrades.replaceChildren(...BOARD_ATTRIBUTE_KEYS.map(attribute => {
      const name = BOARD_ATTRIBUTES[attribute];
      const { maxTier } = definition.upgrades[attribute];
      const count = purchased?.[attribute] ?? 0;
      const price = upgradePrice(selected, attribute, count + 1);
      const improved = changed?.kind === "upgrade" && changed.attribute === attribute;
      const row = element("div", "garage__upgrade");
      row.dataset.garageFocus = `stat-${attribute}`;
      row.tabIndex = -1;
      const label = element("span", "garage__attribute", name);
      label.prepend(icon(`garage-${ICONS[attribute]}`, "0 0 32 32"));
      const bar = element("div", "garage__segments");
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", `${name}, ${count} of ${maxTier} upgrades`);
      for (let i = 0; i < maxTier; i++) {
        const segment = element("span", "garage__segment");
        segment.classList.toggle("is-filled", i < count);
        segment.classList.toggle("is-new", improved && i === count - 1);
        bar.append(segment);
      }
      row.append(label, bar);
      if (price === undefined) {
        row.append(element("span", `garage__button garage__max${improved ? " is-confirmed" : ""}`, "Max"));
      } else {
        const button = element("button", "garage__button garage__price");
        button.type = "button";
        button.dataset.garageFocus = `upgrade-${attribute}`;
        button.append(icon("coin-icon", "0 0 48 48"), element("span", "", coins.format(price)));
        button.classList.toggle("is-unavailable", !purchased || save.coins < price);
        const shortfall = purchased && save.coins < price ? `, need ${coins.format(price - save.coins)} more coins` : "";
        button.setAttribute("aria-label", `Upgrade ${name} for ${coinText(price)}${shortfall}`);
        button.disabled = !purchased;
        if (!purchased) button.title = "Buy this skateboard to upgrade it";
        if (purchased && save.coins < price) button.setAttribute("aria-disabled", "true");
        button.onclick = () => {
          if (afford(price)) void submit({ kind: "upgrade", board: selected, attribute, expectedTier: count }, button);
        };
        row.append(button);
      }
      return row;
    }));
    race.setAttribute("aria-label", `Race with ${equippedName}`);
    const raceBoard = race.querySelector("small");
    raceBoard?.remove();
    if (selected !== equipped) race.append(element("small", "", equippedName));
    renderRaceReadiness(readiness, qualification);
    if (readiness.hidden) race.removeAttribute("aria-describedby");
    else race.setAttribute("aria-describedby", "garage-readiness");
    if (qualification && !qualification.allowed) race.setAttribute("aria-disabled", "true");
    else race.removeAttribute("aria-disabled");

    if (focused) {
      const selector = (name: string) => dialog.querySelector<HTMLElement>(`[data-garage-focus="${name}"]`);
      const target = selector(focused);
      if (target && !target.matches(":disabled")) target.focus({ preventScroll: true });
      else if (focused.startsWith("upgrade-")) selector(focused.replace("upgrade-", "stat-"))?.focus({ preventScroll: true });
      else race.focus({ preventScroll: true });
    }
  }

  dialog.querySelector<HTMLButtonElement>("#garage-prev")!.onclick = () => step(-1);
  dialog.querySelector<HTMLButtonElement>("#garage-next")!.onclick = () => step(1);
  race.onclick = () => { if (!pending) onRace(text => notice(text, true)); };
  dialog.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
  });
  previewHost.addEventListener("pointerdown", event => {
    if (pointer || !event.isPrimary || event.button !== 0) return;
    previewHost.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, time: event.timeStamp };
    previewHost.classList.add("is-dragging");
    preview?.startDrag();
  });
  previewHost.addEventListener("pointermove", event => {
    if (pointer?.id !== event.pointerId) return;
    preview?.drag(event.clientX - pointer.lastX, event.clientY - pointer.lastY);
    pointer.lastX = event.clientX;
    pointer.lastY = event.clientY;
  });
  function finishDrag(event: PointerEvent, canSwipe: boolean) {
    if (pointer?.id !== event.pointerId) return;
    const delta = canSwipe && event.pointerType !== "mouse"
      ? swipeBoardDirection(event.clientX - pointer.x, event.clientY - pointer.y, event.timeStamp - pointer.time, previewHost.clientWidth)
      : 0;
    pointer = undefined;
    previewHost.classList.remove("is-dragging");
    preview?.endDrag();
    if (delta) step(delta);
  }
  previewHost.addEventListener("pointerup", event => finishDrag(event, true));
  previewHost.addEventListener("pointercancel", event => finishDrag(event, false));
  previewHost.addEventListener("lostpointercapture", event => finishDrag(event, false));

  function disposePreview() {
    if (pointer && previewHost.hasPointerCapture(pointer.id)) previewHost.releasePointerCapture(pointer.id);
    pointer = undefined;
    previewHost.classList.remove("is-dragging");
    preview?.dispose();
    preview = undefined;
  }

  function close() {
    if (!dialog.open) return;
    disposePreview();
    dialog.close();
  }
  back.onclick = close;
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    disposePreview();
    clearNotice();
  });

  return {
    setSave(next: SaveData, isFixture: boolean, raceQualification?: Qualification, nextCampaign?: CampaignDefinition) {
      save = next;
      campaign = nextCampaign;
      qualification = raceQualification;
      fixture.hidden = !isFixture;
      if (dialog.open && !pending) render();
    },
    open() {
      if (dialog.open) return;
      session++;
      selected = save.equipment.equipped;
      lastCoins = save.coins;
      amount.replaceChildren();
      clearNotice();
      requirementsPanel.open = false;
      scroll.scrollTop = 0;
      dialog.showModal();
      preview = createBoardPreview(previewHost);
      preview.show(SKATEBOARDS[selected].preview, 0);
      render();
    },
    close, notice,
  };
}

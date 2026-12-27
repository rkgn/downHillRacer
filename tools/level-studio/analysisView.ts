import type { Report } from "./analysis";
import type { Draft } from "./draft";
import { button, card, more, node, row } from "./inspector";

const reports = new Map<string, { snapshot: string; report: Report }>();
export function displayAnalysis(parent: HTMLElement, d: Draft) {
  const match = reports.get(d.key);
  if (match?.snapshot === JSON.stringify(d)) display(parent, match.report, true);
  else node(parent, "p", "Level " + d.level.order + " · no analysis for this version in this session.");
}

const average = (value: number | null) => value === null ? "—" : value.toFixed(1);
function display(parent: HTMLElement, report: Report, batch: boolean) {
  const { errors, warnings, data } = report;
  const status = errors.length ? errors.length + " errors" : warnings.length ? warnings.length + " warnings" : "No flags";
  const finish = data?.runs.filter(r => r.place).length;
  const headline = "Level " + report.level + " · " + status + (data ? " · " + finish + "/" + data.runs.length
    + " finished · " + average(data.seconds) + " s · " + Math.round(data.podium * 100) + "% podium · "
    + average(data.economy.pickups) + " pickups" : " · Races skipped");
  if (batch) {
    const entry = more(parent, headline);
    entry.ontoggle = () => {
      if (!entry.open) return;
      entry.ontoggle = null;
      display(entry, report, false);
    };
    return;
  }
  const box = card(parent);
  node(box, "h3", headline);
  for (const e of errors) node(box, "p", e, "error");
  if ("counts" in report && report.counts) node(box, "p", "Placed / authored · " + report.counts.join(" · "));
  if (warnings.length) {
    const notes = more(box, "Warnings and suggested changes (" + warnings.length + ")");
    notes.open = !batch;
    for (const w of warnings) node(notes, "p", w, "warn");
  }
  if (!data) return;
  node(box, "h3", "Difficulty and recovery");
  node(box, "p", data.density.toFixed(1) + " obstacles/km · " + data.rivals + " rivals · "
    + data.sections.filter(s => s.includes("Difficult")).length + " demanding sections · "
    + data.sections.filter(s => s.includes("Recovery")).length + " recovery sections");
  node(box, "p", data.access.map(a => (a.air ? "Air" : "Ground") + " coins collected across runs and trials " + a.seen + "/" + a.total).join(" · ")
    + ". Missed coins may still be reachable. Magnet estimate " + data.duration + " s at " + (data.range / data.duration).toFixed(1) + " m/s.");
  const roads = more(box, "Road sections from the start line");
  for (const line of data.sections) node(roads, "p", line);
  if (data.jumps.length) {
    const jumps = more(box, "Solo jump trials · centred, neutral steering");
    for (const j of data.jumps) {
      const trials = more(jumps, j.kind + " at " + Math.round(j.lip) + " m · " + j.trials.filter(t => t.safe).length + "/" + j.trials.length + " safe");
      for (const t of j.trials) node(trials, "p", t.board + " · " + t.speed + " m/s · "
        + (t.safe ? "landed " + t.distance + " m beyond " + (j.kind === "Cinematic" ? "gap" : "lip") : "unsafe"));
    }
  }
  node(box, "h3", "Race and equipment estimates");
  node(box, "p", "Same grid per run. Upgraded starter has tier 3 speed, acceleration and handling. No manual boosters. Podium share includes timeouts. Averages use finishers.");
  for (const r of data.runs) node(box, "p", r.skill + " · " + r.board + " · "
    + (r.place ? "#" + r.place + " in " + average(r.seconds) + " s" : "Timed out at " + average(r.elapsed) + " s")
    + " · " + r.coins + " coins · " + r.hits.obstacle + " obstacle and " + r.hits.boundary + " boundary hits · "
    + r.landed + " landed, " + r.missed + " missed or outside zone, " + r.skipped + " bypassed");
  const e = data.economy;
  node(box, "h3", "Replay earnings");
  node(box, "p", "Average " + average(e.base) + " coins including " + average(e.pickups) + " pickups · victory "
    + average(e.victory) + " · defeat " + average(e.defeat) + (e.ads ? " · with confirmed eligible 2× Coins " + average(e.doubled) : " · no 2× reward configured")
    + ". Each pickup pays one coin. No first completion bonus. A dash means no estimate.");
  const prices = more(box, "Races from zero balance · prices only, excluding unlocks");
  for (const item of e.prices) node(prices, "p", item.name + " · " + item.price + " coins · "
    + (item.races ?? "—") + " races · " + (item.withAds ?? "—") + " with eligible ads");
}

export function analyzeDrafts(drafts: Draft[], peers: Draft[]) {
  const dialog = node(document.body, "dialog");
  const bar = row(dialog), status = node(bar, "b", "Preparing analysis");
  const close = button(bar, "Stop and close", () => dialog.close());
  node(dialog, "p", "Deterministic simulations and layout estimates. Verify with human playtesting before publication.");
  const results = node(dialog, "div");
  const worker = new Worker(new URL("./analysis.worker.ts", import.meta.url), { type: "module" });
  dialog.onclose = () => { worker.terminate(); dialog.remove(); };
  dialog.showModal();
  let index = 0;
  function next() {
    status.textContent = "Analyzing " + (index + 1) + " of " + drafts.length;
    worker.postMessage({ draft: drafts[index], peers });
  }
  function finish(label: string) {
    status.textContent = label;
    worker.terminate();
    close.textContent = "Close";
  }
  worker.onerror = () => finish("Analysis stopped. Check the Studio server and retry.");
  worker.onmessage = ({ data }: MessageEvent<{ report?: Report; progress?: string }>) => {
    if (data.progress) status.textContent = "Level " + (index + 1) + "/" + drafts.length + " · " + data.progress;
    if (!data.report) return;
    const draft = drafts[index];
    reports.delete(draft.key);
    if (reports.size >= 100) reports.delete(reports.keys().next().value!);
    reports.set(draft.key, { snapshot: JSON.stringify(draft), report: data.report });
    display(results, data.report, drafts.length > 1);
    if (++index < drafts.length) next();
    else finish("Analyzed " + index + " of " + drafts.length);
  };
  next();
}

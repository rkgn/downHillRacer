import { PRODUCTION_CAMPAIGN } from "../../src/content/levels";
import { copy, duplicate, nextNumber, numberLevel, originals, readDraft, saved, saveDraft, wrap, type Draft } from "./draft";
import { applyDifficulty, batch, batchNumbers, generate, newLevel, preset } from "./generate";
import { button, card, environment, more, node, number, row, select, toggle, type Editor } from "./inspector";
import { objectForm, type PlacementState } from "./objectForm";
import { difficulties, difficulty, environments, limits, metres, randomSeed, styles } from "./options";
import { summary } from "./preview";
import { rewardForm, rivalForm } from "./raceForms";
import { roadForm } from "./roadForm";
import { changeEnvironment, spans } from "./roads";
import { check, schema } from "./schema";
import { friendly, validate } from "./validate";
import { analyzeDrafts } from "./analysisView";
import { editPublished } from "./publication";
import { prepare } from "./publicationView";

const el = (id: string) => document.getElementById(id)!;
const library = el("library") as HTMLSelectElement, panel = el("panel"), play = el("play") as HTMLButtonElement;
const tabs = ["Level Details", "Roads", "Obstacles & Collectibles", "Rivals", "Unlock & Rewards", "Generate & Playtest"];
const peers = () => saved(localStorage);
let d = newLevel(nextNumber(peers())), dirty = false, source = "", tab = 0, selected = 0, state: PlacementState = {};
let recipe = preset("Easy", d.level.id), size = 3, progressive = true, multiple = false, running = false, stop = false, speed = 0;
let results: ReturnType<typeof generate>[] = [];
function warn(err: unknown) { el("notice").textContent = friendly(err); }
function edit(action: () => void, message = "") {
  const old = copy(d);
  try {
    action();
    if (d.roadOptions && d.level.course.stages) d.level.setting = spans(d).map(r => styles[r.environment].name).join(" / ");
    check(schema, d); dirty = true; draw(); el("notice").textContent = message;
  }
  catch (err) { d = old; draw(); warn(err); }
}
function choose(i: number) { selected = i; draw(); }
function details() {
  const b = card(panel), line = row(b);
  if (d.update) node(line, "b", "Replacing published Level " + d.update.number + " · duplicate to assign a new number");
  else number(line, "Level Number", d.level.id, v => edit(() => numberLevel(d, v)), 1, Number.MAX_SAFE_INTEGER);
  number(line, "Road Length (m)", d.target, v => edit(() => d.target = v), limits.minRoad, limits.length, "any");
  select(line, "Difficulty", difficulty(d.difficulty), difficulties, v => {
    if (!d.level.course.stages) return edit(() => d.difficulty = v);
    if (confirm("Apply " + v + " presets? This replaces unlocked road shapes, placed objects and rival tuning. Cancel keeps your current settings.")) {
      edit(() => applyDifficulty(d, v));
    } else draw();
  });
  environment(line, "Default Environment", d.defaultEnvironment ?? spans(d)[0].environment, v => edit(() => {
    d.defaultEnvironment = v;
    const first = d.level.course.stages?.stages[0];
    if (first && d.level.course.stages!.stages.length === 1 && d.starterObjects) changeEnvironment(d, first, v);
  }));
  node(b, "p", "The default environment applies to new roads and the initial starter road. Change the target here, then use Fit Roads to Target or set individual lengths in Roads.");
  const roads = spans(d), diff = d.target - roads.reduce((n, r) => n + r.length, 0);
  node(b, "b", Math.abs(diff) < 0.01 ? "Roads match the target." : diff > 0 ? metres(diff) + " left to configure" : metres(-diff) + " over target");
  const actions = row(b);
  button(actions, "Edit Roads", () => navigate(1));
  button(actions, "Save & Playtest ↗", () => { if (save()) launch(); }, true).disabled = play.disabled;
  node(panel, "p", "A new level is ready to race with starter objects and rivals. Save Draft stores it in this browser. Export a backup to take it elsewhere.");
}
function generator() {
  const r = recipe;
  const test = card(panel);
  node(test, "h3", "Playtest current draft");
  node(test, "p", "Opens the real game in a separate debug tab. Close that tab to return. Test rewards stay in this run. Playtesting never changes production coins, stars or progression.");
  button(test, "Playtest ↗", launch, true).disabled = play.disabled;
  number(more(test, "Playtest Settings"), "Speed limit (km/h, 0 for normal)", speed, v => speed = v, 0, 126);
  const box = card(panel), switches = row(box);
  for (const [i, label] of ["Generate One Level", "Generate Multiple Levels"].entries())
    button(switches, label, () => { multiple = !!i; draw(); }).classList.toggle("active", multiple === !!i);
  const form = row(box);
  number(form, multiple ? "Starting Level Number" : "Level Number", r.number, v => r.number = v, 1, Number.MAX_SAFE_INTEGER);
  if (multiple) {
    node(box, "p", "Count only new levels. Published numbers are skipped automatically · " + PRODUCTION_CAMPAIGN.levels.map(l => l.order).join(", "));
    number(form, "Number of Levels", size, v => size = v, 1, limits.batch);
    select(form, "Difficulty Progression", progressive ? "Increase each level" : "Keep the same", ["Increase each level", "Keep the same"], v => progressive = v === "Increase each level");
  }
  number(form, "Road Length (m)", r.target, v => r.target = v, 20, limits.length, "any");
  select(form, multiple ? "Starting Difficulty" : "Difficulty", r.difficulty, difficulties, v => {
    if (confirm("Apply recommended object and rival counts for " + v + "? Cancel keeps your counts.")) {
      const defaults = preset(v, r.number, r.target);
      for (const key of ["coins", "obstacles", "ramps", "magnets", "pads", "rivals"] as const) r[key] = defaults[key];
    }
    r.difficulty = v; draw();
  });
  number(form, "Number of Roads", r.roads, v => r.roads = v, 1, limits.roads);
  const single = environments.filter(k => r.weights[k] > 0).length === 1 ? environments.find(k => r.weights[k] === 100) : undefined;
  select(form, "Environment", single ?? "mix", ["mix", ...environments] as const, v => {
    r.weights = v === "mix" ? preset(r.difficulty).weights : { ...r.weights };
    if (v !== "mix") for (const k of environments) r.weights[k] = k === v ? 100 : 0;
    draw();
  }, v => v === "mix" ? "Environment Mix" : styles[v].name);
  if (!single) {
    const weights = row(box);
    for (const k of environments) number(weights, styles[k].name + " (%)", r.weights[k], v => r.weights[k] = v, 0, 100, "any");
    node(box, "p", "Use 100% in total. Set unused environments to zero. Each selected environment needs at least one road.");
  }
  const counts = row(box);
  for (const [k, label, max] of [["obstacles", "Obstacles", 500], ["coins", "Coins", limits.coins], ["magnets", "Magnets", 500],
  ["ramps", "Ramps", 60], ["jumps", "Cinematic Jumps", 63], ["pads", "Speed Pads", 500], ["rivals", "Rivals", limits.rivals]] as const)
    number(counts, "Number of " + label, r[k], v => r[k] = v, 0, max);
  toggle(box, "Place Magnet Before Multi-Row Coin Trail", r.magnetBeforeLines, v => r.magnetBeforeLines = v);
  const actions = row(box);
  button(actions, multiple ? "Generate Levels" : "Generate", () => void run(), true).disabled = running;
  if (running) button(actions, "Stop", () => stop = true);
  if (!running && results.length > 1) button(actions, "Analyze Batch", () => analyzeDrafts(results.map(r => r.draft), peers()));
  if (results.length && !multiple) button(actions, "Generate Another Layout", () => void run());
  if (results.length) node(panel, "h3", results.length + " generated · save each draft to keep it");
  for (const result of results) {
    const box = card(panel), draft = result.draft, t = result.counts;
    node(box, "b", "Level " + draft.level.id + " · " + draft.difficulty + " · " + metres(draft.target));
    if (t) node(box, "p", spans(draft).length + " roads · " + t.jumps + " jumps · " + t.obstacles + " obstacles · " + (t.ground + t.air) + " coins · " + t.magnets + " magnets · " + t.ramps + " ramps · " + t.rivals + " rivals");
    for (const issue of [...result.errors, ...result.warnings]) node(box, "p", issue, "warn");
    button(box, "Open Draft", () => { if (discard()) openDraft(copy(draft)); });
  }
}
function taken(n: number) { return PRODUCTION_CAMPAIGN.levels.some(l => l.id === n) || peers().some(p => p.level.id === n); }
async function run() {
  if (running || (!multiple && !discard())) return;
  const many = multiple, count = many ? size : 1;
  const published = new Set(many ? PRODUCTION_CAMPAIGN.levels.map(l => l.id) : []);
  try {
    const used = new Set(peers().map(p => p.level.id));
    if (!many) for (const l of PRODUCTION_CAMPAIGN.levels) used.add(l.id);
    for (const n of batchNumbers(recipe.number, count, published)) if (used.has(n)) return warn("Level " + n + " is already used. Choose another number.");
    running = true; stop = false; results = []; recipe.seed = randomSeed(); draw();
    const input = copy(recipe);
    for await (const result of batch(input, count, many && progressive, published)) {
      if (stop) break;
      results.push(result);
      if (!many) {
        openDraft(copy(result.draft), "", true, 5);
        el("notice").textContent = ["Generated an editable draft. Save to keep it.", ...result.warnings].join(" ");
      } else if (tab === 5) draw();
    }
  } catch (err) { warn(err); }
  finally { running = false; if (tab === 5) draw(); }
}
function navigate(i: number) {
  tab = i; el("notice").textContent = ""; draw(); panel.parentElement!.scrollTop = 0;
}
function refresh() {
  const report = validate(d, peers()), roads = spans(d), total = roads.reduce((a, r) => a + r.length, 0);
  if (selected >= roads.length) selected = 0;
  if (!d.update && taken(d.level.id) && !peers().some(p => p.key === d.key && p.level.id === d.level.id)) report.errors.unshift("Level " + d.level.id + " is already used. Choose another number in Level Details.");
  play.disabled = !!report.errors.length;
  el("status").textContent = ["Level " + d.level.id, "Configured " + metres(total) + " / Target " + metres(d.target), difficulty(d.difficulty), dirty ? "Unsaved changes" : source ? "Saved" : "New draft"].join("   ·   ");
  const message = el("validation");
  message.className = report.errors.length ? "error" : report.warnings.length ? "warn" : "";
  message.textContent = [...report.errors.map(s => "Blocked · " + s), ...report.warnings.map(s => "Warning · " + s)].join("\n") || "Ready for playtest";
  summary(el("layout"), roads, selected, i => { selected = i; navigate(tab === 2 ? 2 : 1); }, report.course);
  return report;
}
function draw() {
  if (tab !== 2) state = {};
  const open = Array.from(panel.querySelectorAll("details"), b => b.open), same = panel.dataset.tab === String(tab);
  panel.dataset.tab = String(tab);
  panel.replaceChildren();
  if (!same) {
    el("tabs").replaceChildren();
    for (const [i, label] of tabs.entries()) button(el("tabs"), label, () => navigate(i)).classList.toggle("active", i === tab);
  }
  const report = refresh();
  node(panel, "h2", tabs[tab]);
  const ctx: Editor = { d, panel, course: report.course, selected, edit, draw, select: choose };
  [details, () => roadForm(ctx), () => objectForm(ctx, state), () => rivalForm(ctx), () => rewardForm(ctx, peers()), generator][tab]();
  if (same) panel.querySelectorAll("details").forEach((b, i) => b.open = !!open[i]);
}
function libraryOptions() {
  library.replaceChildren(new Option("Working draft", ""));
  for (const l of PRODUCTION_CAMPAIGN.levels) library.add(new Option("Edit published · Level " + l.order + " · " + l.name, "published:" + l.order));
  originals.forEach((l, i) => library.add(new Option("Copy · " + l.name, "original:" + i)));
  for (const p of peers()) library.add(new Option((p.update ? "Replacement draft" : "Draft") + " · Level " + p.level.id + " · " + difficulty(p.difficulty), "saved:" + p.key));
  library.value = source;
}
function discard() { return !dirty || confirm("Leave this draft and discard unsaved edits?"); }
function openDraft(next: Draft, origin = "", unsaved = true, screen = 0) {
  check(schema, next);
  const report = validate(next, peers());
  if (!report.course && !next.level.course.stages) throw Error(report.errors[0]);
  d = next; source = origin; dirty = unsaved; selected = 0; state = {}; panel.dataset.tab = "";
  if (!screen) recipe = preset(difficulty(d.difficulty), taken(d.level.id) ? nextNumber(peers()) : d.level.id, d.target);
  libraryOptions(); navigate(screen);
}
library.onchange = () => {
  const value = library.value;
  if (!value || !discard()) { library.value = source; return; }
  try {
    if (value.startsWith("published:")) openDraft(editPublished(Number(value.slice(10))));
    else if (value.startsWith("original:")) openDraft(duplicate(wrap(originals[Number(value.slice(9))]), nextNumber(peers())));
    else openDraft(peers().find(p => "saved:" + p.key === value)!, value, false);
  } catch (err) { warn(err); library.value = source; }
};
window.onbeforeunload = e => { if (dirty) { e.preventDefault(); e.returnValue = true; } };
function save() {
  try {
    check(schema, d); readDraft(JSON.stringify(d));
    if (!d.update && (PRODUCTION_CAMPAIGN.levels.some(l => l.id === d.level.id) || peers().some(p => p.key !== d.key && p.level.id === d.level.id)))
      throw Error("Choose an unused level number.");
    if (source !== "saved:" + d.key && peers().some(p => p.key === d.key) && !confirm("Replace the existing local draft with this version?")) return false;
    saveDraft(localStorage, d); source = "saved:" + d.key; dirty = false; libraryOptions(); refresh();
    el("notice").textContent = "Draft saved · Level " + d.level.id + " in this browser only. The published campaign is unchanged.";
    if (recipe.number === d.level.id) recipe.number = nextNumber(peers());
    if (tab === 5) draw();
    return true;
  } catch (err) { warn(err); return false; }
}
function launch() {
  if (refresh().errors.length) return;
  el("notice").textContent = "Playtest · Production coins, stars and progression stay unchanged.";
  const token = crypto.randomUUID();
  try {
    sessionStorage.setItem(token, JSON.stringify(d));
    if (!window.open("/?debug=1&studio=" + token + (speed ? "&maxSpeed=" + speed : ""), "_blank")) throw Error("Allow pop-ups for Level Studio to open the game.");
  } catch (err) { warn(err); } finally { sessionStorage.removeItem(token); }
}
el("new").onclick = () => { if (discard()) openDraft(newLevel(nextNumber(peers()))); };
el("duplicate").onclick = () => { if (discard()) openDraft(duplicate(d, nextNumber([...peers(), d]))); };
el("save").onclick = save;
el("play").onclick = launch;
el("analyze").onclick = () => analyzeDrafts([d], peers());
el("prepare").onclick = () => { try { prepare(d, peers()); } catch (err) { warn(err); } };
const file = el("file") as HTMLInputElement;
el("import").onclick = () => file.click();
file.onchange = async () => {
  try {
    if (file.files?.[0] && discard()) openDraft(readDraft(await file.files[0].text()));
  } catch (err) { warn(err); } finally { file.value = ""; }
};
el("export").onclick = () => {
  try {
    check(schema, d);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: "application/json" }));
    a.download = "level-" + d.level.id + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (err) { warn(err); }
};
openDraft(d, "", false);

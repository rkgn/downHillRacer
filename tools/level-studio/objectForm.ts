import { copy } from "./draft";
import { button, card, more, node, number, row, select, toggle, type Editor } from "./inspector";
import { airborne, airTrail, coinCount, footprint, itemName, items, makeRamp, offsets, patterns, place, rampTypes, request, writeItems, type Item, type ObjectRequest } from "./objects";
import { limits, metres, obstacleNames, obstacles } from "./options";
import { spans, title, type Jump } from "./roads";
import { countText } from "./preview";

export type PlacementState = { road?: string; request?: ObjectRequest };
export function objectForm(e: Editor, state: PlacementState) {
  const { d, panel, edit, selected, course } = e, roads = spans(d), list = items(d), road = roads[selected];
  const own = list.filter(o => o.road === road.id).sort((a, b) => a.distance - b.distance);
  const choices = row(panel);
  for (const [i, r] of roads.entries()) {
    const b = button(choices, title(r, i), () => e.select(i));
    b.classList.toggle("active", i === selected);
    node(b, "small", course ? countText(course, r) : list.filter(o => o.road === r.id).length + " placements");
  }
  node(panel, "h3", title(road, selected) + " · " + metres(road.length));
  node(panel, "p", "Distances start at this road’s beginning. Automatic placement skips occupied areas and protects takeoffs and landings.");
  if (state.road !== road.id || !state.request) {
    state.road = road.id; state.request = request(road, "Obstacle");
  }
  const p = state.request;
  function update(action: () => void) {
    edit(() => { action(); d.starterObjects = false; writeItems(d, list); });
  }
  const box = card(panel), line = row(box);
  select(line, "Object", p.kind, ["Obstacle", "Coins", "Magnet", "Ramp", "Speed Pad"] as const, v => {
    state.request = request(road, v);
    if (v === "Ramp" && list.some(o => o.kind === "Ramp")) state.request.ramp = rampTypes[1];
    e.draw();
  });
  select(line, "Placement", p.automatic ? "Automatic Placement" : "Manual Placement", ["Automatic Placement", "Manual Placement"], v => {
    p.automatic = v === "Automatic Placement"; p.bySpacing = false;
    if (!p.automatic && p.type === "Mix") p.type = "rock";
    if (!p.automatic && p.lane === "Alternate") p.lane = "Centre";
    if (p.kind === "Coins") p.quantity = p.automatic ? 12 : 1;
    e.draw();
  });
  if (p.kind === "Obstacle") select(line, "Obstacle Type", p.type, p.automatic ? ["Mix", ...obstacles] as const : obstacles,
    v => p.type = v, v => v === "Mix" ? "Mixed obstacles" : obstacleNames[v]);
  if (p.kind === "Ramp") select(line, "Ramp Type", p.ramp, rampTypes, v => p.ramp = v);
  if (p.kind === "Speed Pad") select(line, "Pad Type", "Speed Pad", ["Speed Pad"], () => { });
  const range = row(box);
  const multiple = p.automatic || p.kind === "Coins";
  number(range, multiple ? "Start (m)" : "Distance (m)", p.start, v => p.start = v, 0, road.length, "any");
  if (multiple) {
    number(range, "End (m)", p.end, v => p.end = v, 0, road.length, "any");
    select(range, "Place by", p.bySpacing ? "Spacing" : "Quantity", ["Quantity", "Spacing"], v => { p.bySpacing = v === "Spacing"; e.draw(); });
    if (p.bySpacing) number(range, "Spacing (m)", p.spacing, v => p.spacing = v, 1, limits.length, "any");
    else number(range, p.kind === "Coins" ? "Total coins" : "Quantity", p.quantity, v => p.quantity = v, 1, p.kind === "Coins" ? limits.coins : limits.objects);
  }
  if (p.kind === "Coins") {
    const pattern = row(box);
    select(pattern, "Parallel trails", String(p.lines), ["1", "2", "3"], v => { p.lines = +v; e.draw(); });
    select(pattern, "Pattern", p.pattern, patterns, v => p.pattern = v);
    if (p.lines > 1) toggle(box, "Place Magnet Before Multi-Row Coin Trail", p.before, v => p.before = v);
    node(box, "p", "For airborne coins and magnets, open Over Ramp or Across Jump below.");
  }
  if (p.kind !== "Ramp" && (p.kind !== "Coins" || p.lines === 1)) {
    select(range, "Position", p.lane, p.automatic && p.kind !== "Coins" ? ["Left", "Centre", "Right", "Alternate"] as const : ["Left", "Centre", "Right"] as const, v => { p.lane = v; delete p.precise; });
    if (!p.automatic && p.kind !== "Coins") number(more(box), "Exact sideways distance (m, right is positive)", p.precise ?? 0, v => p.precise = v, -12, 12, "any");
  }
  button(box, p.kind === "Coins" ? "Place Ground Coins" : "Place " + p.kind, () => {
    if (!course) return alert("Fix the road or remove the invalid object before placing more.");
    try {
      const planned = copy(list);
      const result = place(course, road, planned, p);
      edit(() => { d.starterObjects = false; writeItems(d, planned); }, result);
    } catch (err) { alert((err as Error).message); }
  }, true);
  function flight(host: HTMLElement, target: Item | Jump) {
    const jump = target.kind === "airborne", t = jump ? target.pickups : airTrail(target);
    const area = more(host, jump ? "Across Jump" : "Over Ramp · airborne coins and magnet");
    const fields = row(area);
    let lines = t?.offsets.length ?? 3, n = t?.count ?? (jump ? 8 : 6);
    let magnet = !!(t && ("airMagnet" in t ? t.airMagnet : "magnet" in t && t.magnet));
    select(fields, "Trails", String(lines), ["1", "2", "3"], v => lines = +v);
    number(fields, "Coins per trail", n, v => n = v, 1, 30);
    toggle(area, "Airborne magnet", magnet, v => magnet = v);
    if (jump && target.pickups) toggle(area, "Magnet on approach", !!target.pickups.approachMagnet, v => update(() => {
      if (v) target.pickups!.approachMagnet = 15; else delete target.pickups!.approachMagnet;
    }));
    button(area, t ? "Update airborne trail" : "Add airborne trail", () => update(() => airborne(target, lines, n, magnet)));
    if (t) button(area, "Remove airborne trail", () => update(() => {
      if (target.kind === "airborne") delete target.pickups;
      else if (target.kind === "Ramp") delete target.trails;
      else if (target.kind === "Tilt") delete target.shape.trails;
    }));
  }
  const link = d.level.course.stages?.connections[selected];
  if (link?.kind === "airborne") flight(panel, link);
  node(panel, "h3", "Placed objects");
  if (!own.length) node(panel, "p", "No ground objects on this road yet.");
  else button(panel, "Clear this road’s ground objects and ramps", () => {
    if (confirm("Remove all listed objects and their ramp trails from this road?")) update(() => {
      for (const o of own) list.splice(list.indexOf(o), 1);
    });
  });
  for (const o of own) {
    const [a, b] = footprint(o), box = card(panel), line = row(box), t = airTrail(o);
    const x = o.kind === "Coins" ? o.trail.offsets[0] : o.x;
    node(line, "b", itemName(o));
    node(line, "span", metres(o.distance) + " · " + (o.kind === "Coins" ? coinCount(o) + " coins" : x ? x < 0 ? "Left" : "Right" : "Centre"));
    if (t) node(line, "small", t.count * t.offsets.length + " airborne coins" + (t.magnet ? " + magnet" : ""));
    if (a < 0 || b > road.length) node(line, "strong", "Move earlier or lengthen road", "error");
    const detail = more(box, "Edit placement"), f = row(detail);
    number(f, "Distance (m)", o.distance, v => update(() => {
      if (o.kind === "Coins") o.end += v - o.distance;
      o.distance = v;
    }), 0, road.length, "any");
    if (o.kind === "Obstacle") select(f, "Obstacle Type", o.type, obstacles, v => update(() => o.type = v), v => obstacleNames[v]);
    if (o.kind === "Coins") {
      if (o.trail.offsets.length > 1) button(detail, "Place Magnet Before This Trail", () => {
        if (!course) return alert("Correct the road geometry first.");
        const planned = copy(list);
        const magnet = { ...request(road, "Magnet"), automatic: false, start: o.distance - 6 };
        try {
          place(course, road, planned, magnet);
          edit(() => { d.starterObjects = false; writeItems(d, planned); }, "Placed a magnet 6 m before the trail.");
        } catch { alert("Leave 6 m of clear road before this trail for a magnet."); }
      });
      number(f, "End (m)", o.end, v => update(() => o.end = v), o.distance + 0.001, road.length, "any");
      number(f, "Spacing (m)", o.trail.spacing, v => update(() => o.trail.spacing = v), 0.25, limits.length, "any");
      select(f, "Trails", String(o.trail.offsets.length), ["1", "2", "3"], v => update(() => o.trail.offsets = offsets(+v)));
      select(f, "Pattern", o.trail.curve ? "Curved" : o.trail.stagger ? "Staggered" : "Straight", patterns, v => update(() => {
        delete o.trail.curve; delete o.trail.stagger;
        if (v === "Curved") o.trail.curve = { amplitude: 0.28, wavelength: 55 };
        if (v === "Staggered") o.trail.stagger = o.trail.spacing / o.trail.offsets.length;
      }));
      if (o.trail.offsets.length === 1) select(f, "Position", x < 0 ? "Left" : x > 0 ? "Right" : "Centre", ["Left", "Centre", "Right"], v => update(() => o.trail.offsets = [v === "Left" ? -0.45 : v === "Right" ? 0.45 : 0]));
    } else if (o.kind === "Tilt" || o.kind === "Ramp") {
      select(f, "Ramp Type", itemName(o) as typeof rampTypes[number], rampTypes, v => update(() => {
        const replacement = makeRamp(o.road, o.distance, v);
        if (replacement.kind === "Ramp" && t) replacement.trails = t;
        if (replacement.kind === "Tilt" && t) replacement.shape.trails = t;
        list[list.indexOf(o)] = replacement;
      }));
      flight(box, o);
    } else {
      select(f, "Position", x < 0 ? "Left" : x > 0 ? "Right" : "Centre", ["Left", "Centre", "Right"], v => update(() => o.x = v === "Left" ? -1.5 : v === "Right" ? 1.5 : 0));
      number(f, "Sideways (m, right is positive)", o.x, v => update(() => o.x = v), -12, 12, "any");
    }
    select(f, "Move to", o.road, roads.map(r => r.id), v => update(() => o.road = v), v => { const i = roads.findIndex(r => r.id === v); return title(roads[i], i); });
    if (o.kind !== "Ramp") button(line, "Duplicate", () => update(() => {
      const next = copy(o), shift = Math.max(8, b - a + 4); next.distance += shift;
      if (next.kind === "Coins") next.end += shift;
      if (next.kind === "Tilt") next.shape.id = crypto.randomUUID();
      list.push(next);
    }));
    button(line, "Remove", () => update(() => list.splice(list.indexOf(o), 1)));
  }
}

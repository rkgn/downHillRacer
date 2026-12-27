import { copy, fit } from "./draft";
import { starterObjects } from "./generate";
import { button, card, environment, more, node, number, row, select, toggle, type Editor } from "./inspector";
import { items, writeItems, type Item } from "./objects";
import { curves, edges, limits, metres, slopes, styles, surfaces } from "./options";
import { addRoad, changeEnvironment, configure, connection, jumps, locked, moveRoad, options, relink, resize, setLock, shape, spans, title } from "./roads";
import type { RoadBoundary, RoadSurfaceId } from "../../src/race/road";

export function roadForm(e: Editor) {
  const { d, panel, edit, selected } = e, c = d.level.course, layout = c.stages, roads = spans(d);
  const actual = roads.reduce((a, r) => a + r.length, 0), remaining = d.target - actual;
  node(panel, "p", "Actual Road Length " + metres(actual) + " · " + (remaining < 0 ? "Over target " + metres(-remaining) : "Remaining Length " + metres(remaining)));
  if (!layout) {
    node(panel, "p", "This copy uses a legacy route. Its original curves and scenery stay intact when you save. Edit objects and rivals directly, or convert the route for road editing.");
    if ("roadHalf" in c) number(row(panel), "Road Width (m)", 2 * c.roadHalf, v => edit(() => {
      c.fenceOffset += v / 2 - c.roadHalf; c.roadHalf = v / 2;
    }), 6, 24, "any");
    button(panel, c.road ? "Convert to editable roads" : "Replace original curves with editable roads", () => {
      if (!confirm("Convert this copy? Scenery will use road defaults. Original spline bends cannot be retained.")) return;
      edit(() => {
        const list = items(d);
        const { road, environments, ...rest } = c;
        const next = {
          ...rest, stages: {
            id: d.key, seed: c.raceGrid?.seed ?? 1, origin: road?.origin ?? [0, 100, 0] as [number, number, number],
            initial: road?.initial ?? { halfWidth: 4.15, grade: -0.04, bank: 0 }, stages: [], connections: []
          }, fenceClearance: "fenceClearance" in c ? c.fenceClearance : 0.4
        };
        for (const key of ["spline", "bends", "roadHalf", "fenceOffset"]) Reflect.deleteProperty(next, key);
        d.level.course = next;
        for (const span of roads) {
          const created = addRoad(d, span.length, span.environment, span.id);
          if (road) {
            let s = 0;
            const group = road.sections.filter(section => {
              const at = s; s += section.length; return at >= span.start - 0.001 && at < span.start + span.length - 0.001;
            });
            if (group.length) { created.sections = group; delete configure(d, created).curve; configure(d, created).automatic = false; }
          }
        }
        if (road) next.stages.initial = road.initial;
        writeItems(d, list);
      });
    });
    return;
  }
  function update(action: (list: Item[]) => void, reflow = false) {
    edit(() => {
      const list = items(d);
      action(list);
      relink(d);
      if (reflow && d.starterObjects) starterObjects(d);
      else writeItems(d, list);
    });
  }
  const bar = row(panel);
  button(bar, "Add Road", () => {
    const length = remaining >= limits.minRoad ? Math.min(200, remaining) : 200;
    update(() => { addRoad(d, length); }, true);
    e.select(Math.max(0, spans(e.d).length - 1));
  }, true);
  button(bar, "Fit Roads to Target", () => update(() => fit(d), true));
  node(panel, "p", "Add Road uses up to 200 m of remaining space. Fit redistributes unlocked lengths. " + (d.starterObjects ? "Starter objects adjust with lengths until you edit objects." : "Objects keep their distances from the beginning of each road."));
  let drag = -1;
  const move = (i: number, j: number) => {
    if (i === j || i < 0) return;
    update(() => moveRoad(d, i, j)); e.select(j);
  };
  for (const [i, road] of layout.stages.entries()) {
    const box = card(panel), line = row(box);
    box.classList.toggle("chosen", selected === i);
    box.draggable = true;
    box.ondragstart = ev => { drag = i; ev.dataTransfer?.setData("text/plain", String(i)); };
    box.ondragend = () => drag = -1;
    box.ondragover = ev => ev.preventDefault();
    box.ondrop = ev => { ev.preventDefault(); move(drag, i); };
    button(line, "⠿ Road " + (i + 1), () => e.select(i)).classList.toggle("active", selected === i);
    environment(line, "Environment", road.environment, v => edit(() => changeEnvironment(d, road, v)));
    number(line, "Length (m)", roads[i].length, v => update(() => resize(d, i, v), true), 20, limits.length, "any").disabled = locked(d, road);
    toggle(line, "Lock length", locked(d, road), v => edit(() => setLock(d, road, v)));
    const actions = row(box);
    button(actions, "Move Up", () => move(i, i - 1)).disabled = !i;
    button(actions, "Move Down", () => move(i, i + 1)).disabled = i === roads.length - 1;
    button(actions, "Duplicate Road", () => {
      const standard = items(d).some(o => o.road === road.id && o.kind === "Ramp");
      if (standard && !confirm("Only one standard ramp is supported. Duplicate the road without that ramp?")) return;
      // Insert after the entire jump sequence so the original keeps its landing.
      let at = i + 1;
      while (layout.connections[at - 1]?.kind === "airborne") at++;
      update(list => {
        if (roads.length >= limits.roads) throw Error("Maximum of 64 roads reached.");
        const clone = copy(road); clone.id = crypto.randomUUID(); delete clone.initial;
        clone.sections.forEach((s, j) => s.id = clone.id + "-" + (j + 1));
        const launch = layout.connections[i];
        if (launch?.kind === "airborne") clone.sections.at(-1)!.length += launch.ramp.length;
        layout.stages.splice(at, 0, clone);
        Object.assign(configure(d, clone), options(d, road), { id: clone.id });
        for (const o of list.filter(o => o.road === road.id)) {
          const x = copy(o); x.road = clone.id;
          if (x.kind === "Tilt") x.shape.id = crypto.randomUUID();
          if (x.kind === "Ramp") continue;
          list.push(x);
        }
        d.starterObjects = false;
      }); e.select(at);
    });
    button(actions, "Remove Road", () => {
      if (!confirm("Remove Road " + (i + 1) + " and all its objects?")) return;
      update(list => {
        layout.stages.splice(i, 1); setLock(d, road, false);
        d.roadOptions = d.roadOptions?.filter(o => o.id !== road.id);
        for (let j = list.length - 1; j >= 0; j--)if (list[j].road === road.id) list.splice(j, 1);
      });
    }).disabled = roads.length === 1 || locked(d, road) || layout.connections[i]?.kind === "airborne" || layout.connections[i - 1]?.kind === "airborne";
    if (selected !== i) continue;
    function profile(key: "halfWidth" | "grade" | "bank", value: number) {
      for (const s of road.sections) for (const p of s.profile) p[key] = value;
      if (i === 0) layout!.initial[key] = value;
      if (road.initial) road.initial[key] = value;
    }
    const first = road.sections[0], p = first.profile.at(-1)!, opt = options(d, road), fields = row(box);
    number(fields, "Road Width (m)", p.halfWidth * 2, v => edit(() => profile("halfWidth", v / 2)), 6, 24, "any");
    select(fields, "Surface", first.surface, Object.keys(surfaces) as RoadSurfaceId[], v => edit(() => road.sections.forEach(s => s.surface = v)), v => surfaces[v]);
    const slope = Object.entries(slopes).find(([, n]) => Math.abs(n + p.grade * 100) < 0.001)?.[0] ?? "Custom";
    select(fields, "Downhill Steepness", slope, [...Object.keys(slopes), ...(slope === "Custom" ? ["Custom"] : [])],
      v => edit(() => profile("grade", -slopes[v as keyof typeof slopes] / 100)), v => v === "Custom" ? (-100 * p.grade).toFixed(1) + "%" : v);
    const curve = opt?.curve ?? "Custom";
    select(fields, "Curves", curve, curve === "Custom" ? [...curves, "Custom"] as const : curves, v => {
      if (v === "Custom") return;
      if (curve === "Custom" && !confirm("Replace custom bends and width changes on this road?")) return e.draw();
      edit(() => shape(d, i, v));
    }).disabled = locked(d, road);
    const boundary = first.boundary ?? "timber", sides: RoadBoundary[] = typeof boundary === "string" ? [boundary, boundary] : [...boundary];
    const choices = Object.keys(edges) as RoadBoundary[];
    select(fields, "Road Edge", opt?.automatic ? "Automatic" : sides[0], ["Automatic", ...choices] as const, v => edit(() => {
      configure(d, road).automatic = v === "Automatic";
      for (const s of road.sections) s.boundary = v === "Automatic" ? styles[road.environment].edge : v;
    }), v => v === "Automatic" ? v : edges[v]);
    const advanced = more(box), detail = row(advanced);
    number(detail, "Downhill (%)", -100 * p.grade, v => edit(() => profile("grade", -v / 100)), 0, 30, "any");
    number(detail, "Road Tilt (°)", p.bank, v => edit(() => profile("bank", v)), -12, 12, "any");
    node(advanced, "p", "Positive tilt raises the right side. Changing it sets one tilt across this road.");
    for (const side of [0, 1]) select(detail, side ? "Right edge" : "Left edge", sides[side], choices, v => edit(() => {
      configure(d, road).automatic = false; sides[side] = v;
      road.sections.forEach(s => s.boundary = [sides[0], sides[1]]);
    }), v => edges[v]);
    node(advanced, "h3", "Edit bends");
    node(advanced, "p", "Lengths add up to the full road. A new bend splits the longest available stretch.");
    const fixed = (j: number) => j === 0 && layout.connections[i - 1]?.kind === "airborne" ||
      j === road.sections.length - 1 && layout.connections[i]?.kind === "airborne";
    const custom = () => delete configure(d, road).curve;
    for (const [j, s] of road.sections.entries()) {
      if (fixed(j) || s.controls) continue;
      const b = row(advanced);
      select(b, "Stretch " + (j + 1), !s.turn ? "Straight" : s.turn.degrees < 0 ? "Turn Left" : "Turn Right", ["Straight", "Turn Left", "Turn Right"], v => edit(() => {
        custom(); if (v === "Straight") delete s.turn; else s.turn = { degrees: (v === "Turn Left" ? -1 : 1) * Math.abs(s.turn?.degrees ?? 15), ease: 0.3 };
      }));
      if (s.turn) number(b, "Curve Angle (°)", Math.abs(s.turn.degrees), v => edit(() => { custom(); s.turn!.degrees = Math.sign(s.turn!.degrees) * v; }), 1, 180, "any");
      number(b, s.turn ? "Curve Length (m)" : "Straight Length (m)", s.length, v => update(() => { custom(); s.length = v; }), 10, limits.length, "any").disabled = locked(d, road);
    }
    button(advanced, "Add Curve", () => edit(() => {
      const s = road.sections.filter((s, j) => !fixed(j) && !s.controls && s.length >= 40).sort((a, b) => b.length - a.length)[0];
      if (!s) throw Error("Provide a stretch of at least 40 m before adding a bend.");
      custom(); s.length /= 2;
      road.sections.splice(road.sections.indexOf(s) + 1, 0, { ...copy(s), id: crypto.randomUUID(), turn: { degrees: -10, ease: 0.3 } });
    })).disabled = locked(d, road);
    const link = layout.connections[i];
    if (link) {
      const line = row(box);
      const change = (j?: number) => {
        const remove = j === undefined && link.kind === "airborne" && link.pickups ? " This also removes the airborne trail." : "";
        if (!confirm("Prepare the approach and landing on both roads? This replaces their curves with compatible presets and keeps the total length." + remove)) return e.draw();
        update(() => connection(d, i, j === undefined ? undefined : jumps[j]), true);
      };
      select(line, "Connection", link.kind === "airborne" ? "Cinematic Jump" : "Continue directly", ["Continue directly", "Cinematic Jump"], v => change(v === "Cinematic Jump" ? 0 : undefined));
      if (link.kind === "airborne") {
        node(box, "p", "Landing Road · " + title(roads[i + 1], i + 1) + ". Jumps always land on the next road. Choose Continue directly before removing either road.");
        const fields = row(box);
        for (const [j, preset] of jumps.entries()) button(fields, metres(preset.forward) + " gap / " + metres(preset.drop) + " drop", () => change(j));
        const geometry = row(box);
        number(geometry, "Gap Distance (m)", link.forward, v => update(() => link.forward = v), 3, 100, "any");
        number(geometry, "Vertical Drop (m)", link.drop, v => edit(() => link.drop = v), 1, 100, "any");
        number(geometry, "Landing Area Length (m)", link.landing.length, v => edit(() => link.landing.length = v), 3, 500, "any");
        number(geometry, "Landing Area Width (m)", 2 * link.landing.halfWidth, v => edit(() => link.landing.halfWidth = v / 2), 2, 24, "any");
      }
    }
  }
}

// Small typed form primitives. Each screen explicitly chooses its controls.
import type { Draft } from "./draft";
import type { RaceCourse } from "../../src/race/course";
import { environments, styles, type Environment } from "./options";
export type Editor = {
  d: Draft; panel: HTMLElement; course?: RaceCourse; selected: number;
  edit: (action: () => void, message?: string) => void; draw: () => void; select: (i: number) => void;
};
export function node<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = "", className = "") {
  const el = document.createElement(tag); el.textContent = text; el.className = className; parent.append(el); return el;
}
export const row = (parent: HTMLElement) => node(parent, "div", "", "row");
export const card = (parent: HTMLElement) => node(parent, "article");
export function more(parent: HTMLElement, label = "Advanced Options") {
  const el = node(parent, "details"); node(el, "summary", label); return el;
}
export function button(parent: HTMLElement, text: string, run: () => void, primary = false) {
  const b = node(parent, "button", text, primary ? "primary" : "");
  b.onclick = run; return b;
}
export function number(parent: HTMLElement, name: string, value: number, set: (v: number) => void, min = 0, max = 100000000, step: number | "any" = 1) {
  const el = node(node(parent, "label", name), "input");
  el.type = "number"; el.min = String(min); el.max = String(max); el.step = String(step); el.required = true;
  el.value = String(+value.toFixed(5));
  el.onchange = () => {
    if (!el.reportValidity()) { el.value = String(+value.toFixed(5)); return; }
    set(el.valueAsNumber);
  };
  return el;
}
export function select<T extends string>(parent: HTMLElement, name: string, value: T, choices: readonly T[], set: (v: T) => void, label: (v: T) => string = x => x) {
  const el = node(node(parent, "label", name), "select");
  for (const v of choices) el.add(new Option(label(v), v));
  el.value = value; el.onchange = () => set(el.value as T);
  return el;
}
export function toggle(parent: HTMLElement, name: string, checked: boolean, set: (v: boolean) => void) {
  const l = node(parent, "label", "", "switch"), el = node(l, "input");
  el.type = "checkbox"; el.setAttribute("role", "switch"); el.checked = checked;
  el.onchange = () => set(el.checked); l.append(name);
}
export const environment = (parent: HTMLElement, name: string, value: Environment, set: (v: Environment) => void) =>
  select(parent, name, value, environments, set, k => styles[k].name);

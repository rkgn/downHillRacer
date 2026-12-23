import { TUNING } from "./tuning";
import { clamp } from "./math";

export class Input {
  steer = 0;
  tuck = false;
  private keys = new Set<string>();
  private pointerId: number | null = null;
  private originX = 0;
  private dragging = false;
  onTap: (() => void) | null = null;

  constructor(private readonly target: HTMLElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("pointerdown", this.onPointerDown);
    target.addEventListener("pointermove", this.onPointerMove);
    target.addEventListener("pointerup", this.onPointerUp);
    target.addEventListener("pointercancel", this.onPointerUp);
  }

  update(dt: number): void {
    if (this.dragging) return;
    let key = 0;
    if (this.keys.has("ArrowLeft") || this.keys.has("a") || this.keys.has("A")) key -= 1;
    if (this.keys.has("ArrowRight") || this.keys.has("d") || this.keys.has("D")) key += 1;
    if (key !== 0) this.steer = clamp(this.steer + key * TUNING.keySteerRate * dt, -1, 1);
    else this.steer = Math.abs(this.steer) < 0.04 ? 0 : this.steer * Math.exp(-8 * dt);
    this.tuck = this.keys.has("Shift") || this.keys.has(" ") || this.tuckHeld;
  }

  setTuckHeld(held: boolean): void {
    this.tuckHeld = held;
  }

  reset(): void {
    this.steer = 0;
    this.dragging = false;
    this.pointerId = null;
    this.tuckHeld = false;
  }

  private tuckHeld = false;

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.key);
    if (["ArrowLeft", "ArrowRight", " ", "ArrowUp", "ArrowDown"].includes(e.key)) e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key);
  };

  private onPointerDown = (e: PointerEvent): void => {
    const el = e.target as HTMLElement;
    if (el.closest("button, .panel, .sheet, a")) return;
    this.pointerId = e.pointerId;
    this.originX = e.clientX;
    this.dragging = true;
    this.target.setPointerCapture(e.pointerId);
    this.onTap?.();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging || e.pointerId !== this.pointerId) return;
    this.steer = clamp((e.clientX - this.originX) / TUNING.steerPixels, -1, 1);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.dragging = false;
    this.pointerId = null;
    this.steer = 0;
  };
}

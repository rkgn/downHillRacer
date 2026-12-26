import { INPUT } from "../config/gameplay";
import { clamp } from "../shared/math";

export type InputState = {
  steer: number;
};

export class RaceInput {
  private steer = 0;
  private keys = new Set<string>();
  private pointerId: number | null = null;
  private startX = 0;
  private dragDistance = 1;

  constructor(private readonly target: HTMLElement, private readonly onSpeedBooster: () => void, private readonly racing: () => boolean) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    target.addEventListener("pointerdown", this.onPointerDown);
    target.addEventListener("pointermove", this.onPointerMove);
    target.addEventListener("pointerup", this.onPointerUp);
    target.addEventListener("pointercancel", this.onPointerUp);
    target.addEventListener("lostpointercapture", this.onPointerUp);
  }

  private onBlur = (): void => this.reset();

  consume(): InputState {
    const keySteer = (INPUT.right.some((key) => this.keys.has(key)) ? 1 : 0)
      - (INPUT.left.some((key) => this.keys.has(key)) ? 1 : 0);
    const steer = keySteer !== 0 ? keySteer : this.steer;
    return { steer };
  }

  reset(): void {
    this.keys.clear();
    if (this.pointerId !== null && this.target.hasPointerCapture(this.pointerId)) {
      this.target.releasePointerCapture(this.pointerId);
    }
    this.steer = 0;
    this.pointerId = null;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.target.removeEventListener("pointerdown", this.onPointerDown);
    this.target.removeEventListener("pointermove", this.onPointerMove);
    this.target.removeEventListener("pointerup", this.onPointerUp);
    this.target.removeEventListener("pointercancel", this.onPointerUp);
    this.target.removeEventListener("lostpointercapture", this.onPointerUp);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.racing()) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === INPUT.speedBooster && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {
      this.onSpeedBooster();
    }
    if (![...INPUT.left, ...INPUT.right].some((steeringKey) => steeringKey === key)) return;
    this.keys.add(key);
    if (key === "ArrowLeft" || key === "ArrowRight") event.preventDefault();
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (!this.racing() || this.pointerId !== null || event.button !== 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest("button, .race-overlay, #race-hud")) return;
    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.dragDistance = Math.max(1, this.target.clientWidth * INPUT.dragFraction);
    this.target.setPointerCapture(event.pointerId);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    const drag = (event.clientX - this.startX) / this.dragDistance;
    const magnitude = clamp((Math.abs(drag) - INPUT.dragDeadzone) / (1 - INPUT.dragDeadzone), 0, 1);
    this.steer = Math.sign(drag) * magnitude;
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.steer = 0;
  };
}

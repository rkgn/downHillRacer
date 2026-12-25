import { INPUT } from "../config/gameplay";

export type InputState = {
  steer: number;
  jump: boolean;
  tuck: boolean;
  brake: boolean;
};

export class RaceInput {
  private steer = 0;
  private jumpQueued = false;
  private brakePointer: number | null = null;
  private brakeButton: HTMLButtonElement | null = null;
  private keys = new Set<string>();
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private dragging = false;
  private tuckUntil = 0;

  constructor(private readonly target: HTMLElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    target.addEventListener("pointerdown", this.onPointerDown);
    target.addEventListener("pointermove", this.onPointerMove);
    target.addEventListener("pointerup", this.onPointerUp);
    target.addEventListener("pointercancel", this.onPointerUp);
    target.addEventListener("lostpointercapture", this.onPointerUp);
  }

  bindBrake(button: HTMLButtonElement): void {
    this.brakeButton = button;
    button.addEventListener("pointerdown", this.onBrakeDown);
    button.addEventListener("lostpointercapture", this.onBrakeUp);
  }

  private onBrakeDown = (event: PointerEvent): void => {
    if (this.brakePointer !== null) return;
    this.brakePointer = event.pointerId;
    this.brakeButton?.setPointerCapture(event.pointerId);
  };

  private onBrakeUp = (event: PointerEvent): void => {
    if (this.brakePointer === event.pointerId) this.brakePointer = null;
  };

  private onBlur = (): void => this.reset();

  consume(): InputState {
    const keySteer = (INPUT.right.some((key) => this.keys.has(key)) ? 1 : 0)
      - (INPUT.left.some((key) => this.keys.has(key)) ? 1 : 0);
    const steer = keySteer !== 0 ? keySteer : this.steer;
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    const tuck = performance.now() < this.tuckUntil
      || INPUT.tuck.some((key) => this.keys.has(key));
    const brake = this.brakePointer !== null || INPUT.brake.some((key) => this.keys.has(key));
    return { steer, jump, tuck, brake };
  }

  reset(): void {
    this.keys.clear();
    this.brakePointer = null;
    this.steer = 0;
    this.jumpQueued = false;
    this.tuckUntil = 0;
    this.dragging = false;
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
    this.brakeButton?.removeEventListener("pointerdown", this.onBrakeDown);
    this.brakeButton?.removeEventListener("lostpointercapture", this.onBrakeUp);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    this.keys.add(key);
    if (INPUT.preventDefault.some((key) => key === event.key)) event.preventDefault();
    if (!event.repeat && (INPUT.jump.some((jumpKey) => jumpKey === key) || key === INPUT.extraJumpKey)) this.jumpQueued = true;
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (this.pointerId !== null) return;
    const target = event.target;
    if (target instanceof Element && target.closest("button, .race-overlay, #race-hud")) return;
    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.dragging = true;
    this.target.setPointerCapture(event.pointerId);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging || event.pointerId !== this.pointerId) return;
    const dx = event.clientX - this.startX;
    this.steer = Math.max(-1, Math.min(1, dx / INPUT.dragDistance));
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;
    if (event.type === "pointerup" && Math.abs(dy) > INPUT.swipeDistance && Math.abs(dy) > Math.abs(dx) * INPUT.swipeDominance) {
      if (dy < 0) this.jumpQueued = true;
      else this.tuckUntil = performance.now() + INPUT.tuckMs;
    }
    this.dragging = false;
    this.pointerId = null;
    this.steer = 0;
  };
}

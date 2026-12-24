import { INPUT } from "../config/gameplay";

export type InputState = {
  steer: number;
  jump: boolean;
  tuck: boolean;
};

export class RaceInput {
  steer = 0;
  jumpQueued = false;
  tuck = false;
  private keys = new Set<string>();
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private dragging = false;
  private tuckUntil = 0;

  constructor(private readonly target: HTMLElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("pointerdown", this.onPointerDown);
    target.addEventListener("pointermove", this.onPointerMove);
    target.addEventListener("pointerup", this.onPointerUp);
    target.addEventListener("pointercancel", this.onPointerUp);
  }

  consume(): InputState {
    const keySteer = (INPUT.right.some((key) => this.keys.has(key)) ? 1 : 0)
      - (INPUT.left.some((key) => this.keys.has(key)) ? 1 : 0);
    const steer = keySteer !== 0 ? keySteer : this.steer;
    const jump = this.jumpQueued || INPUT.jump.some((key) => this.keys.has(key));
    this.jumpQueued = false;
    const tuck = this.tuck || performance.now() < this.tuckUntil
      || INPUT.tuck.some((key) => this.keys.has(key));
    return { steer, jump, tuck };
  }

  reset(): void {
    this.steer = 0;
    this.jumpQueued = false;
    this.tuck = false;
    this.tuckUntil = 0;
    this.dragging = false;
    this.pointerId = null;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.key);
    if (INPUT.preventDefault.some((key) => key === event.key)) event.preventDefault();
    if (INPUT.jump.some((key) => key === event.key) || event.key === INPUT.extraJumpKey) this.jumpQueued = true;
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key);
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
    if (Math.abs(dy) > INPUT.swipeDistance && Math.abs(dy) > Math.abs(dx) * INPUT.swipeDominance) {
      if (dy < 0) this.jumpQueued = true;
      else this.tuckUntil = performance.now() + INPUT.tuckMs;
    }
    this.dragging = false;
    this.pointerId = null;
    this.steer = 0;
  };
}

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
  private lastX = 0;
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
    const keySteer = (this.keys.has("ArrowRight") || this.keys.has("d") || this.keys.has("D") ? 1 : 0)
      - (this.keys.has("ArrowLeft") || this.keys.has("a") || this.keys.has("A") ? 1 : 0);
    const steer = keySteer !== 0 ? keySteer : this.steer;
    const jump = this.jumpQueued || this.keys.has("ArrowUp") || this.keys.has("w") || this.keys.has("W");
    this.jumpQueued = false;
    const tuck = this.tuck || performance.now() < this.tuckUntil
      || this.keys.has("ArrowDown") || this.keys.has("s") || this.keys.has("S");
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
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
    if (event.key === "ArrowUp" || event.key === "w" || event.key === "W" || event.key === " ") this.jumpQueued = true;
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
    this.lastX = event.clientX;
    this.dragging = true;
    this.target.setPointerCapture(event.pointerId);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging || event.pointerId !== this.pointerId) return;
    const dx = event.clientX - this.startX;
    this.steer = Math.max(-1, Math.min(1, dx / 78));
    this.lastX = event.clientX;
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;
    if (Math.abs(dy) > 46 && Math.abs(dy) > Math.abs(dx) * 1.15) {
      if (dy < 0) this.jumpQueued = true;
      else this.tuckUntil = performance.now() + 1600;
    }
    this.dragging = false;
    this.pointerId = null;
    this.steer = 0;
    void this.lastX;
  };
}

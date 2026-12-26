import { speedCueRatio } from "../config/rendering";

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private wind: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  muted = false;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    this.master.connect(ctx.destination);

    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.7;
    this.wind = ctx.createGain();
    this.wind.gain.value = 0;
    noise.connect(this.windFilter);
    this.windFilter.connect(this.wind);
    this.wind.connect(this.master);
    noise.start();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.03);
  }

  setSpeed(speed: number): void {
    if (!this.wind || !this.windFilter || !this.ctx) return;
    const t = speedCueRatio(speed);
    this.wind.gain.setTargetAtTime(0.02 + t * 0.16, this.ctx.currentTime, 0.08);
    this.windFilter.frequency.setTargetAtTime(380 + t * 1400, this.ctx.currentTime, 0.08);
  }

  carve(amount: number): void {
    if (amount < 0.35) return;
    this.burst(180, 0.04, 0.03 + amount * 0.04, "bandpass");
  }

  boost(): void {
    this.tone(420, 0.12, 0.08, "sawtooth");
    this.tone(680, 0.16, 0.06, "triangle");
  }

  jump(): void {
    this.tone(240, 0.1, 0.05, "triangle");
  }

  crash(): void {
    this.burst(90, 0.28, 0.22, "lowpass");
    this.tone(70, 0.22, 0.16, "square");
  }

  star(count: number): void {
    const notes = [523, 659, 784, 1046];
    for (let i = 0; i < count; i++) {
      window.setTimeout(() => this.tone(notes[i], 0.16, 0.08, "triangle"), i * 110);
    }
  }

  ui(): void {
    this.tone(640, 0.06, 0.04, "sine");
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType): void {
    if (!this.ctx || !this.master || this.muted) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = gain;
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  private burst(freq: number, dur: number, gain: number, type: BiquadFilterType): void {
    if (!this.ctx || !this.master || this.muted) return;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start();
  }
}

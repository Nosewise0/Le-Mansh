// slower than ~50 fps
const LATE_MS = 20;
// late adds 2, on time takes 1
const HIGH = 60;
const PATIENCE = 90;
const SETTLE = 12;
const TIMED = 40;
// smallest gain worth keeping
const WORTH_IT = 0.1;
const MAX_FAILED = 3;
const STEPS = [1, 0.85, 0.7, 0.55];

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];

// Lowers the pixel ratio when frames are late, and goes back if that didn't help.
export class Resolution {
  private step = 0;
  private count = 0;
  private waited = 0;
  private failed = 0;
  private recent: number[] = [];
  private trial: { before: number; settle: number; times: number[] } | null = null;
  private scenes = "";

  constructor(private max: number) {}

  get ratio() {
    return this.max * STEPS[this.step];
  }

  sample(deltaMs: number, scenes: string, moving: boolean): boolean {
    if (scenes !== this.scenes) {
      this.scenes = scenes;
      return this.restart();
    }
    // hidden tab or a hiccup
    if (this.failed >= MAX_FAILED || deltaMs > 250) return false;
    if (this.trial) return this.judge(this.trial, deltaMs);

    this.recent.push(deltaMs);
    if (this.recent.length > TIMED) this.recent.shift();
    this.count = Math.max(0, this.count + (deltaMs > LATE_MS ? 2 : -1));
    if (this.count < HIGH || this.step === STEPS.length - 1) {
      this.waited = 0;
      return false;
    }
    // wait for a still page, it shows less
    if (moving && this.waited++ < PATIENCE) return false;

    this.trial = { before: median(this.recent), settle: SETTLE, times: [] };
    this.step++;
    return true;
  }

  private judge(trial: NonNullable<typeof this.trial>, deltaMs: number): boolean {
    if (trial.settle-- > 0) return false;
    trial.times.push(deltaMs);
    if (trial.times.length < TIMED) return false;

    const helped = median(trial.times) <= trial.before * (1 - WORTH_IT);
    this.trial = null;
    this.restart();
    if (helped) return false;
    this.failed++;
    this.step--;
    return true;
  }

  restart(): boolean {
    const undo = this.trial !== null;
    if (undo) this.step--;
    this.trial = null;
    this.recent = [];
    this.count = 0;
    this.waited = 0;
    return undo;
  }
}

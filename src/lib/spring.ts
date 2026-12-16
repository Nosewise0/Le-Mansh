export class Spring {
  speed = 0;

  constructor(
    public value: number,
    public target: number,
    public stiffness: number,
    private damping: number,
  ) {}

  move(seconds: number) {
    const drag = 2 * this.damping * Math.sqrt(this.stiffness);
    // small steps keep it stable
    for (let left = seconds; left > 0; left -= 1 / 240) {
      const step = Math.min(left, 1 / 240);
      this.speed += ((this.target - this.value) * this.stiffness - this.speed * drag) * step;
      this.value += this.speed * step;
    }
  }

  settled(near: number) {
    return Math.abs(this.target - this.value) < near && Math.abs(this.speed) < near * 20;
  }

  stop() {
    this.value = this.target;
    this.speed = 0;
  }
}

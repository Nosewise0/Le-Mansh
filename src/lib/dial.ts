import { FILMS } from "@/content/films";
import { Spring } from "./spring";

// The rev counter. Values are in 1000 r/min, film 1 covers 0.5 to 1.5.
// Angles go clockwise from the left end.

export const COUNT = FILMS.length;
const LOW = 0.5;
const HIGH = COUNT + 0.5;
const IDLE = 0.8;
export const LAST = COUNT;

// where the scroll can rest: idle, then each film
const valueAt = (stop: number) => (stop < 1 ? IDLE + (1 - IDLE) * stop : stop);

const SWEEP = { up: 0.75, hold: 0.12, all: 1.9 };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const inOut = (t: number) => t * t * (3 - 2 * t);

export type Layout = {
  x: number;
  y: number;
  radius: number;
  inner: number;
  // how far the open slice stands out
  pop: number;
  open: number;
  closed: number;
  // phones: the needle stays on top and the dial turns
  turning: boolean;
};

const needle = new Spring(LOW, LOW, 150, 0.4);
const fans = FILMS.map(() => new Spring(0, 0, 110, 0.62));
let sweep: number | null = null;

export const dial = {
  value: LOW,
  // index of the film under the needle
  film: 0,
  sweeping: false,
  moving: true,
  // 0 to 1 per film
  opens: FILMS.map(() => 0),
  // COUNT + 1 edges
  edges: [] as number[],
};

// The needle holds on a film, leans a little, then jumps to the next.
export function lean(at: number) {
  const stop = Math.round(clamp(at, 0, LAST));
  const off = clamp(at, 0, LAST) - stop;
  const push = Math.max(0, Math.abs(off) - 0.25) * Math.sign(off);
  return valueAt(stop) + push * (off < 0 && stop === 1 ? 0.2 : 0.9);
}

export function startSweep() {
  sweep = 0;
}

export function angleOf(value: number) {
  const i = clamp(Math.floor(value - LOW), 0, COUNT - 1);
  const [from, to] = [dial.edges[i], dial.edges[i + 1]];
  return from + (value - LOW - i) * (to - from);
}

export function moveDial(seconds: number, target: number, { open, closed, turning }: Layout, still: boolean) {
  needle.target = clamp(target, LOW, HIGH);
  if (sweep !== null) {
    sweep += seconds;
    if (sweep < SWEEP.up) needle.target = LOW + (HIGH - LOW) * inOut(sweep / SWEEP.up);
    else if (sweep < SWEEP.up + SWEEP.hold) needle.target = HIGH;
    if (sweep > SWEEP.all || still) sweep = null;
  }
  dial.sweeping = sweep !== null;

  if (still) needle.stop();
  else needle.move(seconds);
  // the stops at both ends
  if (needle.value < LOW || needle.value > HIGH) {
    needle.value = clamp(needle.value, LOW, HIGH);
    needle.speed *= -0.3;
  }
  if (needle.settled(0.002)) needle.stop();
  dial.value = needle.value;
  dial.film = clamp(Math.round(needle.value), 1, COUNT) - 1;

  let moving = dial.sweeping || needle.value !== needle.target;
  fans.forEach((fan, i) => {
    fan.target = i === dial.film ? 1 : 0;
    if (still) fan.stop();
    else fan.move(seconds);
    if (fan.settled(0.001)) fan.stop();
    else moving = true;
    dial.opens[i] = Math.max(0, fan.value);
  });
  dial.moving = moving;

  const widths = dial.opens.map((share) => closed + share * (open - closed));
  const all = closed * (COUNT - 1) + open;
  const fit = all / widths.reduce((sum, width) => sum + width, 0);
  let edge = (Math.PI - all) / 2;
  dial.edges = [edge, ...widths.map((width) => (edge += width * fit))];
  if (turning) {
    const turn = Math.PI / 2 - angleOf(dial.value);
    dial.edges = dial.edges.map((at) => at + turn);
  }
}

export const pointAt = ({ x, y }: Layout, angle: number, radius: number) =>
  [x - Math.cos(angle) * radius, y - Math.sin(angle) * radius] as const;

export function filmAt(layout: Layout, px: number, py: number) {
  const [dx, dy] = [layout.x - px, layout.y - py];
  const far = Math.hypot(dx, dy);
  if (far < layout.inner || far > layout.radius + layout.pop) return -1;
  const angle = Math.atan2(dy, dx);
  return dial.edges.findIndex((edge, i) => i < COUNT && angle >= edge && angle < dial.edges[i + 1]);
}

import { STUNTS } from "@/content/stunts";
import { Spring } from "./spring";

// The line of cards. Lengths are in card heights, places along the road in cards.

export const COUNT = STUNTS.length;
// same shape as in scripts/photos/photos.py
export const SHAPE = 390 / 570;
export const STEP = 500 / 570;
// road below the cards' feet
export const VERGE = 162 / 570;
export const WAVE = 0.085;
// cards lean a little less than the road, or neighbours touch
export const TILT = 0.8;

// cards per second
const FASTEST = 13;
// seconds a throw takes to die down
const ROLL = 0.62;
const MOST_TAIL = 0.72;

const TURN = (2 * Math.PI) / COUNT;

// whole numbers of waves, so the road meets itself
export function roadAt(at: number) {
  const a = 4 * TURN * at - 1.9;
  const b = 3 * TURN * at + 0.4;
  const height = WAVE * (0.8 * Math.sin(a) + 0.35 * Math.sin(b));
  const climb = (WAVE * TURN * (3.2 * Math.cos(a) + 1.05 * Math.cos(b))) / STEP;
  return { height, slope: Math.atan(climb) };
}

const clamp = (value: number, most: number) => Math.min(most, Math.max(-most, value));
const wrap = (i: number) => ((i % COUNT) + COUNT) % COUNT;

const rolling = new Spring(0, 0, 20, 1);
let held: { from: number; pulled: number } | null = null;

type Card = { at: number; tail: Spring; height: number; slope: number };

export const slide = {
  // the place in the middle of the screen, never wrapped
  at: 0,
  speed: 0,
  cards: STUNTS.map((_, i): Card => {
    // a little quicker or slower than the neighbours
    const own = 0.5 + 0.5 * Math.sin(i * 2.4 + 1);
    return { at: i, tail: new Spring(0, 0, 34 + 34 * own, 0.24 + 0.1 * own), ...roadAt(i) };
  }),
  get middle() {
    return wrap(Math.round(slide.at));
  },
};

export function hold() {
  held = { from: slide.at, pulled: 0 };
}

export function pull(cards: number) {
  if (held) held.pulled = cards;
}

export function release() {
  if (!held) return;
  held = null;
  const speed = clamp(slide.speed, FASTEST);
  let stop = Math.round(slide.at + speed * ROLL);
  // a short flick still moves on
  if (Math.abs(speed) > 0.6 && (stop - slide.at) * speed < 0) stop += Math.sign(speed);
  const left = stop - slide.at;
  rolling.value = slide.at;
  rolling.speed = speed;
  rolling.target = stop;
  // speed = rate * distance stops exactly on the card
  const rate = left * speed > 0 ? Math.min(speed / left, 8) : 5;
  rolling.stiffness = Math.max(1.7, rate) ** 2;
}

export function rollTo(stop: number) {
  held = null;
  rolling.target = stop;
  rolling.stiffness = 30;
}

export const rollBy = (cards: number) => rollTo(Math.round(rolling.target) + cards);

// the short way round
export function rollToCard(i: number) {
  const away = wrap(i - Math.round(slide.at));
  rollTo(Math.round(slide.at) + (away > COUNT / 2 ? away - COUNT : away));
}

// a trackpad's sideways swipe
export function nudge(cards: number) {
  rolling.target += cards;
  rolling.stiffness = 90;
}
export const settle = () => rollTo(Math.round(rolling.target));

export function move(seconds: number) {
  const before = slide.at;
  if (held) {
    slide.at = held.from + held.pulled;
    rolling.value = rolling.target = slide.at;
    rolling.speed = 0;
    if (seconds) slide.speed += ((slide.at - before) / seconds - slide.speed) * (1 - Math.exp(-seconds * 18));
  } else {
    if (seconds) rolling.move(seconds);
    if (!seconds || rolling.settled(0.0004)) rolling.stop();
    slide.at = rolling.value;
    slide.speed = rolling.speed;
  }

  slide.cards.forEach((card, i) => {
    card.at = i + COUNT * Math.round((slide.at - i) / COUNT);
    card.tail.target = clamp(slide.speed * 0.2, MOST_TAIL);
    if (seconds) card.tail.move(seconds);
    else card.tail.stop();
  });
}

// Where the card turns: its front stays on the road, the tail comes round.
// Shares of the width from the middle. A positive tail has its front on the left.
export const pivotOf = (tail: number) => -0.5 * Math.tanh(tail / 0.2);

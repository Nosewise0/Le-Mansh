// Everything comes from t, the seconds since the click. Running it backwards closes the showroom.

const WALKED_IN = 6.2;
export const END = 10;

// used by the blade shader
export const WALL = {
  turn: 0.75,
  // delay per metre from the click
  perMetre: 0.06,
  slide: 2.1,
  slideFor: 2,
};

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const span = (t: number, from: number, seconds: number) => clamp((t - from) / seconds);

export function driven(t: number, turn: number) {
  const x = span(t, turn * 0.13, 2.3);
  return x * x * (1.6 - 0.6 * x);
}

export const lightAt = (t: number) => smooth(span(t, 0.8, 2.4));

export const walked = (t: number) => smooth(span(t, 2.3, WALKED_IN - 2.3));

const ENTER = { first: 4.6, apart: 0.42, seconds: 2.7 };
export const SLIDE = { from: 0.56, to: 0.97 };

export const entersAt = (place: number, cars: number) => ENTER.first + (cars - 1 - place) * ENTER.apart;
export const entered = (t: number, place: number, cars: number) => span(t, entersAt(place, cars), ENTER.seconds);
export const momentOf = (share: number, place: number, cars: number) => entersAt(place, cars) + share * ENTER.seconds;
// full speed, then braking
export const raced = (share: number) => 1 - (1 - share) ** 2.5;
export function slid(share: number) {
  const x = span(share, SLIDE.from, SLIDE.to - SLIDE.from);
  return smooth(x) + Math.sin(x * Math.PI) * x * x * 0.1;
}

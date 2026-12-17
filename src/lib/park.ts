import { TOUR } from "@/content/tour";

// The car park in metres: x to the right, z down the screen, 0 in the middle of the pane.

export const COUNT = TOUR.length;
export const BAY = { wide: 3, long: 5.2 };
// phones
const TURNED_WIDE = 2.4;

export type ParkLayout = {
  // cars point right instead of down
  turned: boolean;
  // px per metre
  scale: number;
  // half the pane
  half: { x: number; z: number };
  pitch: number;
  // across = from bay to bay, ahead = where the cars point
  row: { across: number; tail: number; nose: number };
  // text size, and how far its middle is from the bay's end
  name: { size: number; ahead: number };
  words: { left: number; width: number; base: number };
};

type Words = { capToWidth: number; longest: number };

// longest = width of the longest name at size 1
export function layOut(width: number, height: number, room: number, { capToWidth, longest }: Words): ParkLayout {
  if (width / height < 0.85) {
    const visible = Math.min(height, room || height);
    const edge = width * 0.045;
    const cap = (width - 2 * edge) * capToWidth;
    const top = 62;
    const scale = Math.min(width / 10, (visible - top - cap - 100) / (COUNT * TURNED_WIDE));
    const half = { x: width / scale / 2, z: height / scale / 2 };
    const tail = edge / scale - half.x;
    const nose = tail + BAY.long;
    const size = Math.min(1.15, (half.x - edge / scale - nose - 0.5) / longest);
    return {
      turned: true,
      scale,
      half,
      pitch: TURNED_WIDE,
      row: { across: top / scale - half.z + (COUNT * TURNED_WIDE) / 2, tail, nose },
      name: { size, ahead: 0.5 },
      words: { left: tail, width: (width - 2 * edge) / scale, base: (visible - 58) / scale - half.z },
    };
  }
  const scale = Math.min(width / (COUNT * BAY.wide + 1.25), height / 10.6);
  const half = { x: width / scale / 2, z: height / scale / 2 };
  const wide = COUNT * BAY.wide;
  const bottom = 2 * half.z - Math.max(0.85, 48 / scale);
  const left = bottom - BAY.long - 2.2;
  const cap = Math.min(wide * capToWidth, left);
  const spare = left - cap;
  const tail = 0.65 + spare * 0.4 - half.z;
  const nose = tail + BAY.long;
  return {
    turned: false,
    scale,
    half,
    pitch: BAY.wide,
    row: { across: 0, tail, nose },
    name: { size: Math.min(0.56, (BAY.wide * 0.88) / longest), ahead: 0.62 },
    words: { left: -wide / 2, width: cap / capToWidth, base: nose + 1.55 + spare * 0.3 + cap },
  };
}

export const bayAt = ({ row, pitch }: ParkLayout, i: number) => row.across + (i - (COUNT - 1) / 2) * pitch;

// k is how far the section has scrolled, 0 to 1

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

type Rgb = readonly [number, number, number];
const SKY: readonly { k: number; sun: Rgb; sky: Rgb }[] = [
  { k: 0, sun: [0.66, 0.64, 0.6], sky: [0.36, 0.38, 0.43] },
  { k: 0.18, sun: [0.72, 0.54, 0.33], sky: [0.31, 0.31, 0.39] },
  { k: 0.32, sun: [0.62, 0.27, 0.12], sky: [0.22, 0.18, 0.29] },
  { k: 0.43, sun: [0, 0, 0], sky: [0.1, 0.1, 0.2] },
  { k: 0.56, sun: [0, 0, 0], sky: [0.0045, 0.006, 0.011] },
];

export function lightAt(k: number) {
  const next = SKY.findIndex((stop) => stop.k > k);
  const to = SKY[next < 0 ? SKY.length - 1 : next];
  const from = SKY[next < 0 ? SKY.length - 1 : next - 1];
  const t = from === to ? 0 : (k - from.k) / (to.k - from.k);
  const mix = (a: Rgb, b: Rgb) => a.map((value, i) => value + (b[i] - value) * t) as unknown as Rgb;
  // 1 is day, 0 is night
  const day = 1 - smooth(clamp((k - 0.2) / 0.34));
  return { sun: mix(from.sun, to.sun), sky: mix(from.sky, to.sky), day };
}

// degrees above the ground, and which way the shadows fall
export function sunAt(k: number) {
  const set = clamp(k / 0.43);
  const height = ((52 - 43 * set ** 1.5) * Math.PI) / 180;
  const towards = 0.95 - 0.75 * set;
  return { height, x: Math.cos(towards), z: Math.sin(towards) };
}

// when the headlights of car i come on
export const switchesOn = (i: number) => 0.5 + i * 0.07;

export const IS_DARK = 0.38;

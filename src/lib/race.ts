import { getCar, type CarId } from "@/content/cars";
import { TOUR } from "@/content/tour";

// t = seconds since the lamps went out
// speed = 100 * curve(t / the car's own 0-100 time)

export type Racer = { id: CarId; seconds: number; place: string };

const PLACES = ["First", "2nd", "3rd", "4th", "5th", "6th"];

export const RACERS: readonly Racer[] = TOUR.map((id) => {
  const { zeroTo100: seconds } = getCar(id).figures;
  const faster = TOUR.filter((other) => getCar(other).figures.zeroTo100 < seconds).length;
  return { id, seconds, place: PLACES[faster] };
});

// 100 km/h in m/s
const FULL = 100 / 3.6;

const BEND = 1.6;
const SPAN = 1 - Math.exp(-BEND);
const curve = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : (1 - Math.exp(-BEND * x)) / SPAN);
// integral of the curve
const covered = (x: number) => (x <= 0 ? 0 : (x - (1 - Math.exp(-BEND * x)) / BEND) / SPAN);

export const LAST = Math.max(...RACERS.map(({ seconds }) => seconds));
const ROLL_ON = 0.8;
const BRAKE = 2.4;
export const END = LAST + ROLL_ON + BRAKE;

// t < 0: five lamps, then all out
const LAMP_FIRST = 0.4;
const LAMP_GAP = 0.55;
const LAMP_HOLD = 0.7;
export const LAMPS = 5;
export const COUNTDOWN = LAMP_FIRST + (LAMPS - 1) * LAMP_GAP + LAMP_HOLD;
export function lampsLit(t: number) {
  if (t >= 0) return 0;
  return Math.min(LAMPS, Math.max(0, Math.floor((t + COUNTDOWN - LAMP_FIRST) / LAMP_GAP + 1)));
}

export const speedOf = ({ seconds }: Racer, t: number) => 100 * curve(t / seconds);

// metres
export function distanceOf({ seconds }: Racer, t: number) {
  const braking = Math.min(1, Math.max(0, (t - LAST - ROLL_ON) / BRAKE));
  const time = Math.min(t, LAST + ROLL_ON) + BRAKE * (braking - braking ** 2 / 2);
  return FULL * (seconds * covered(Math.min(1, time / seconds)) + Math.max(0, time - seconds));
}

export const finishOf = (racer: Racer) => distanceOf(racer, racer.seconds);

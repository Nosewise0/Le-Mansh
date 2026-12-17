import { getCar, type CarId } from "@/content/cars";

// Drives a car to a spot the way a car can: front wheels steer, the rear ones follow.
// Metres, seconds, radians. Yaw 0 looks along +z, positive turns left, to +x.

export const REAR = 1.35;
const WHEELBASE = 2.7;
const MAX_STEER = 0.62;
const STEER_SPEED = 4.2;
const BRAKES = 10;
// sideways grip
const GRIP = 9;
const REVERSE = 5;
const SHUNT = 3.2;
const TIGHTEST = Math.tan(MAX_STEER) / WHEELBASE;
// 100 km/h
const HUNDRED = 100 / 3.6;
const GIVE_UP = 16;

export type Driven = {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  steer: number;
  // metres rolled
  rolled: number;
  braking: boolean;
};

export type Order = {
  x: number;
  z: number;
  // don't stop there
  through?: boolean;
  gear: 1 | -1;
  // making room because the spot is inside the turning circle
  shunting: boolean;
  t: number;
};

// a quick car pulls harder and goes faster
export function temper(id: CarId) {
  const { zeroTo100 } = getCar(id).figures;
  return { pull: HUNDRED / zeroTo100, top: 31 / zeroTo100 };
}

// the spot as the car sees it, from the rear axle
function look(car: Driven, { x, z }: { x: number; z: number }) {
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  const dx = x - car.x;
  const dz = z - car.z;
  const ahead = dx * sin + dz * cos;
  const side = dx * cos - dz * sin;
  const axle = ahead + REAR;
  return { ahead, side, axle, bend: (2 * side) / Math.max(0.01, axle * axle + side * side) };
}

export function orderTo(car: Driven, x: number, z: number, through = false): Order {
  const { ahead } = look(car, { x, z });
  return { x, z, through, gear: ahead < 0 && !through ? -1 : 1, shunting: false, t: 0 };
}

// how the car will stand when it gets there
export function headingAt(car: Driven, order: Order) {
  const { side, axle } = look(car, order);
  return car.yaw + 2 * order.gear * Math.atan2(side, Math.max(0.01, axle * order.gear));
}

const toward = (from: number, to: number, step: number) => from + Math.min(step, Math.max(-step, to - from));

// One step. True once the car stands on the spot.
export function drive(car: Driven, order: Order | null, { pull, top }: { pull: number; top: number }, dt: number): boolean {
  let want = 0;
  let steer = car.steer;
  let arrived = !order;

  if (order) {
    order.t += dt;
    const { ahead, side, axle, bend } = look(car, order);
    const near = Math.hypot(ahead, side);
    const close = Math.abs(ahead) < 1 && Math.abs(side) < 0.9;
    if (!close && !order.shunting && Math.abs(bend) > TIGHTEST * 1.04) order.shunting = true;
    else if (order.shunting && (close || Math.abs(bend) < TIGHTEST * 0.8)) {
      order.shunting = false;
      order.gear = ahead < 0 ? -1 : 1;
    }
    // past it, so the other way
    if (!order.shunting && !close && ahead * order.gear < -0.3) order.gear = order.gear === 1 ? -1 : 1;

    if (order.shunting) {
      want = -order.gear * SHUNT;
      steer = -Math.sign(side) * MAX_STEER;
    } else {
      const turn = Math.abs(Math.atan2(side, Math.abs(axle)));
      const left = Math.abs(ahead) * (turn > 0.05 ? turn / Math.sin(Math.min(turn, 2.6)) : 1);
      const fastest = Math.min(order.gear > 0 ? top : REVERSE, Math.sqrt(GRIP / Math.max(0.01, Math.abs(Math.tan(car.steer) / WHEELBASE))));
      want = order.gear * (order.through ? fastest : Math.min(fastest, Math.max(0.4, Math.sqrt(1.5 * BRAKES * left))));
      // backwards the axle passes the spot first, so hold straight at the end
      const blind = order.gear < 0 && axle > -0.9;
      steer = blind ? 0 : Math.max(-MAX_STEER, Math.min(MAX_STEER, Math.atan(bend * WHEELBASE)));
      if (ahead * order.gear <= 0.04 && near < 1.4) arrived = true;
    }
    if (order.t > GIVE_UP) arrived = true;
    if (arrived) want = 0;
  }

  car.steer = toward(car.steer, steer, STEER_SPEED * dt);
  const slower = want === 0 || want * car.speed < 0 || Math.abs(want) < Math.abs(car.speed);
  const push = slower ? BRAKES * 1.3 : pull * (1 - 0.55 * Math.min(1, Math.abs(car.speed) / top));
  car.braking = slower && Math.abs(car.speed) > 0.3;
  car.speed = toward(car.speed, want, push * dt);

  const way = car.speed * dt;
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  const x = car.x - sin * REAR + sin * way;
  const z = car.z - cos * REAR + cos * way;
  car.yaw += (way / WHEELBASE) * Math.tan(car.steer);
  car.x = x + Math.sin(car.yaw) * REAR;
  car.z = z + Math.cos(car.yaw) * REAR;
  car.rolled += way;
  return arrived && car.speed === 0;
}

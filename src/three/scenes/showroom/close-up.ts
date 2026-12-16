import { Vector3 } from "three";
import { placeOf, STOPS, TOUR } from "@/content/tour";
import { getShowroom, setShowroom, spin, type ViewName } from "@/store/showroom";
import { BAY_YAW, bayOf } from "./plan";
import type { Pose } from "./walk";

// The car turns, not the camera, so its light wall stays behind it.

// keep in sync with .closeup-panel in globals.css
const PANEL = 368;
const SHEET = 0.48;

const ROLL = 3.4;
const ROLL_SECONDS = 1.7;
const ASIDE = 0.42;
// half length, width, height
const HALF_CAR = { long: 2.4, wide: 1.05, high: 0.68 };

const TURN = Math.PI * 1.15;
const LIFT = { least: 0.03, most: 1.4, perPane: 1.6 };
const ZOOM = { near: 0.6, far: 1.35 };
const PATIENCE = 5;
const IDLE_SPEED = 0.2;

// 0 = nose towards the camera
const VIEWS: Record<ViewName, { turn: number; lift: number }> = {
  "three-quarter": { turn: -0.72, lift: 0.13 },
  front: { turn: 0, lift: 0.1 },
  side: { turn: -Math.PI / 2, lift: 0.07 },
  rear: { turn: Math.PI, lift: 0.14 },
  top: { turn: -Math.PI / 2, lift: 1.36 },
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
const ease = (delta: number, speed: number) => (delta > 0 ? 1 - Math.exp(-delta * speed) : 1);
// wrap to half a turn
const near = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

const cameraYaw = (place: number) => Math.atan2(-bayOf(place).side * Math.cos(ASIDE), Math.sin(ASIDE));
const bayYaw = (place: number) => -bayOf(place).side * BAY_YAW;

type Stand = { out: number; turn: number };

export function closeUp() {
  const stands: Stand[] = TOUR.map(() => ({ out: 0, turn: VIEWS["three-quarter"].turn }));
  let lift = VIEWS["three-quarter"].lift;
  let zoom = 1;
  let wantLift = lift;
  let wantZoom = 1;
  let goal: number | null = null;
  let speed = 0;
  let alone = 0;
  let lastView: ViewName | null = null;
  let lastPlace = -1;
  let close = 0;

  let width = 1;
  let height = 1;

  const center = new Vector3();
  const eye = new Vector3();
  const otherCenter = new Vector3();
  const otherEye = new Vector3();

  const centerOf = (place: number, out: Vector3) => {
    const { x, z } = bayOf(place);
    const yaw = bayYaw(place);
    return out.set(x + Math.sin(yaw) * ROLL, HALF_CAR.high, z + Math.cos(yaw) * ROLL);
  };

  function distance(turn: number, up: number) {
    const tall = width < height;
    const across = up * (width / height) * (tall ? 0.94 : 0.9 * (1 - PANEL / width));
    const down = up * (tall ? 0.9 * (1 - SHEET) : 0.72);
    const [sin, cos] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))];
    const wide = HALF_CAR.long * sin + HALF_CAR.wide * cos;
    const deep = HALF_CAR.long * cos + HALF_CAR.wide * sin;
    const high = HALF_CAR.high * Math.cos(lift) + deep * Math.sin(lift);
    const towards = deep * Math.cos(lift) + HALF_CAR.high * Math.sin(lift);
    const fits = Math.max(wide / across, high / down) + towards * 0.75;
    return Math.max(towards + 1.1, fits * zoom);
  }

  function orbit(place: number, up: number, center: Vector3, eye: Vector3) {
    centerOf(place, center);
    const yaw = cameraYaw(place);
    let far = distance(stands[place].turn, up);
    // stay inside the hall
    const flat = Math.cos(lift) * Math.abs(Math.sin(yaw));
    far = Math.min(far, (Math.abs(center.x) + 8.4) / Math.max(flat, 0.01), 8.7 / Math.max(Math.sin(lift), 0.01));
    eye.set(Math.sin(yaw) * Math.cos(lift), Math.sin(lift), Math.cos(yaw) * Math.cos(lift));
    eye.multiplyScalar(far).add(center);
  }

  return {
    stands,
    get close() {
      return close;
    },
    resize(paneWidth: number, paneHeight: number) {
      width = paneWidth;
      height = paneHeight;
    },

    update(s: number, delta: number) {
      const { around, view } = getShowroom();
      const place = around ? placeOf(around) : -1;
      let moving = false;

      if (place !== lastPlace) {
        lastPlace = place;
        if (place >= 0) {
          goal = null;
          speed = 0;
          alone = 0;
          stands[place].turn = VIEWS["three-quarter"].turn;
          wantLift = VIEWS["three-quarter"].lift;
          wantZoom = 1;
        }
        lastView = view;
      }

      stands.forEach((stand, i) => {
        const to = i === place && Math.abs(s - i - 1) < 0.6 ? 1 : 0;
        if (stand.out === to) return;
        moving = true;
        const step = delta > 0 ? delta / ROLL_SECONDS : 1;
        stand.out = to ? Math.min(1, stand.out + step) : Math.max(0, stand.out - step);
      });

      const by = { turn: spin.turn, lift: spin.lift, zoom: spin.zoom };
      spin.turn = spin.lift = 0;
      spin.zoom = 1;
      if (place >= 0) {
        const stand = stands[place];
        const before = stand.turn;
        const touched = by.turn !== 0 || by.lift !== 0;

        if (view !== lastView) {
          lastView = view;
          if (view) {
            goal = stand.turn + near(VIEWS[view].turn - stand.turn);
            wantLift = VIEWS[view].lift;
            wantZoom = 1;
            speed = 0;
            alone = 0;
          }
        }
        if (touched) {
          goal = null;
          lastView = null;
          setShowroom({ view: null });
        }
        if (touched || spin.held || by.zoom !== 1) alone = 0;

        wantLift = clamp(wantLift + by.lift * LIFT.perPane, LIFT.least, LIFT.most);
        wantZoom = clamp(wantZoom * by.zoom, ZOOM.near, ZOOM.far);

        if (goal !== null) {
          stand.turn += (goal - stand.turn) * ease(delta, 3.6);
          if (Math.abs(goal - stand.turn) < 0.001) {
            stand.turn = goal;
            goal = null;
          }
        } else {
          stand.turn += by.turn * TURN;
          if (spin.held) {
            // smooth out odd frames
            if (delta > 0) speed = mix(speed, (by.turn * TURN) / delta, ease(delta, 18));
          } else if (delta > 0) {
            stand.turn += clamp(speed, -5, 5) * delta;
            speed *= Math.exp(-delta * 3.2);
          }
        }

        if (stand.out === 1 && delta > 0) {
          alone += delta;
          const idle = clamp((alone - PATIENCE) / 2.5, 0, 1);
          if (idle > 0) {
            stand.turn += smooth(idle) * IDLE_SPEED * delta;
            if (view) {
              lastView = null;
              setShowroom({ view: null });
            }
          }
        }
        if (stand.turn !== before) moving = true;
      }
      lift += (wantLift - lift) * ease(delta, 4.5);
      zoom += (wantZoom - zoom) * ease(delta, 7);
      const to = place >= 0 ? 1 : 0;
      if (close !== to) {
        close += clamp(to - close, -1, 1) * ease(delta, 2.6);
        if (Math.abs(to - close) < 0.0005) close = to;
      }
      return moving;
    },

    where(place: number) {
      const { out, turn } = stands[place];
      const from = bayYaw(place);
      const round = smooth(clamp((out - 0.4) / 0.6, 0, 1));
      const yaw = from + near(cameraYaw(place) + turn - from) * round;
      const rolled = ROLL * smooth(clamp(out / 0.8, 0, 1));
      return { rolled, yaw, along: from, out };
    },

    aim(s: number, pose: Pose, position: Vector3, ahead: Vector3) {
      if (close === 0) return;
      const at = clamp(s - 1, 0, STOPS - 3);
      const a = Math.min(TOUR.length - 2, Math.floor(at));
      const k = smooth(at - a);
      const up = width < height ? 0.62 : 0.36;
      orbit(a, up, center, eye);
      orbit(a + 1, up, otherCenter, otherEye);
      center.lerp(otherCenter, k);
      eye.lerp(otherEye, k);

      const from = position.clone().sub(center);
      const to = eye.sub(center);
      const angle = Math.atan2(from.x, from.z);
      const turned = angle + near(Math.atan2(to.x, to.z) - angle) * close;
      const flat = mix(Math.hypot(from.x, from.z), Math.hypot(to.x, to.z), close);
      position.set(
        center.x + Math.sin(turned) * flat,
        center.y + mix(from.y, to.y, close),
        center.z + Math.cos(turned) * flat,
      );
      ahead.lerp(center, close);
      pose.up = mix(pose.up, up, close);
      pose.right = mix(pose.right, width < height ? 0 : -PANEL / 2 / width, close);
      pose.down = mix(pose.down, width < height ? -SHEET / 2 + 0.03 : 0.02, close);
    },
  };
}

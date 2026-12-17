import { Vector3 } from "three";
import { STOPS, TOUR } from "@/content/tour";
import { bayOf, HALL_DEPTH } from "./plan";

export type Pose = {
  eye: Vector3;
  target: Vector3;
  // tan of half the fov
  up: number;
  // shift, as a share of the picture
  right: number;
  down: number;
};

// on short phones the words reach higher, so the car moves up
function lifted(height: number) {
  const words = 1 - 412 / height;
  return -0.13 - 0.41 + Math.min(0.41, Math.max(0.26, words - 0.1));
}

export function posesFor(tall: boolean, height: number): Pose[] {
  const door: Pose = {
    eye: new Vector3(0, 1.6, -1.2),
    target: new Vector3(0, 1.75, -11.2),
    up: tall ? 0.78 : 0.48,
    right: 0,
    down: tall ? -0.04 : 0.06,
  };
  const cars = TOUR.map((_, place): Pose => {
    const { side, x, z } = bayOf(place);
    return {
      eye: new Vector3(-side * (tall ? 3.6 : 1.5), tall ? 1.35 : 1.25, z + (tall ? 7 : 5.2)),
      target: new Vector3(x - side * 0.3, tall ? 1.2 : 1.25, z - 0.1),
      up: tall ? 0.66 : 0.4,
      right: tall ? 0 : side * 0.16,
      down: tall ? lifted(height) : 0.09,
    };
  });
  const end: Pose = {
    eye: new Vector3(0, 2.1, 4.5 - HALL_DEPTH),
    target: new Vector3(0, 1.9, 24 - HALL_DEPTH),
    up: tall ? 0.78 : 0.5,
    right: 0,
    down: tall ? -0.04 : 0.06,
  };
  return [door, ...cars, end];
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// blend between two stops
export function poseAt(poses: readonly Pose[], s: number, out: Pose): Pose {
  const a = Math.min(STOPS - 2, Math.max(0, Math.floor(s)));
  const k = Math.min(1, Math.max(0, s - a));
  const curve = k * k * (3 - 2 * k);
  const from = poses[a];
  const to = poses[a + 1];
  out.eye.lerpVectors(from.eye, to.eye, curve);
  out.target.lerpVectors(from.target, to.target, curve);
  out.up = mix(from.up, to.up, curve);
  out.right = mix(from.right, to.right, curve);
  out.down = mix(from.down, to.down, curve);
  return out;
}

import type { ParkLayout } from "@/lib/park";

// shared by the component and the 3D scene
export const park = {
  // -1 to 1
  pointer: null as { x: number; y: number } | null,
  // the car under the mouse or the focus
  over: null as number | null,
  // px of the screen that stay visible on phones
  room: 0,
  // called by the scene when the car park is laid out again
  place: null as ((layout: ParkLayout) => void) | null,
  // called by the scene, 0 to 1
  passed: null as ((k: number) => void) | null,
  // set by the scene: falls onto a car, then calls back
  dive: null as ((i: number, done: () => void) => void) | null,
};

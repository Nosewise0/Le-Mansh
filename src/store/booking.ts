import type { CarId } from "@/content/cars";
import { TOUR } from "@/content/tour";

// shared by the component and the 3D scene
export const booking = {
  car: TOUR[0] as CarId,
  // the car has driven off with its pass
  out: false,
  seen: false,
  // px, where the car and its name may stand
  room: {
    left: 0,
    right: 0,
    floor: 0,
    word: { left: 0, right: 0, top: 0 },
    // upright screens: the car rides up with the page, but not past this
    travel: 0,
    lowest: 0,
  },
  // set by the scene: one photo of the stage, once the car stands still
  shoot: null as ((done: (photo: HTMLCanvasElement) => void) => void) | null,
  // called by the scene: a side view of a car in its paint
  portrait: null as ((id: CarId, picture: HTMLCanvasElement) => void) | null,
};

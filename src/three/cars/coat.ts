import { Color } from "three";
import { CARS, type CarId, type Paint } from "@/content/cars";
import { REDUCED_MOTION } from "@/lib/capabilities";
import { gsap } from "@/lib/gsap";
import { getPaint, onPaintChange } from "@/store/paints";

export type Coat = {
  color: Color;
  light: Color;
  metal: number;
  covers: number;
};

const SECONDS = 0.9;

const coats = new Map<CarId, Coat>();
const glides = new Map<CarId, gsap.core.Tween>();
const listeners = new Set<(carId: CarId) => void>();

const coatFor = ({ color, light, metal, coversStripes }: Paint): Coat => ({
  color: new Color(color),
  light: new Color(light),
  metal,
  covers: coversStripes ? 1 : 0,
});

for (const { id } of CARS) coats.set(id, coatFor(getPaint(id)));

onPaintChange((carId, paint) => {
  const coat = coats.get(carId)!;
  // start from the current colour
  const from = { ...coat, color: coat.color.clone(), light: coat.light.clone() };
  const to = coatFor(paint);
  const glide = { t: 0 };
  glides.get(carId)?.kill();
  glides.set(
    carId,
    gsap.to(glide, {
      t: 1,
      duration: window.matchMedia(REDUCED_MOTION).matches ? 0 : SECONDS,
      onUpdate() {
        coat.color.lerpColors(from.color, to.color, glide.t);
        coat.light.lerpColors(from.light, to.light, glide.t);
        coat.metal = from.metal + (to.metal - from.metal) * glide.t;
        coat.covers = from.covers + (to.covers - from.covers) * glide.t;
        for (const listener of listeners) listener(carId);
      },
    }),
  );
});

export const coatOf = (carId: CarId): Readonly<Coat> => coats.get(carId)!;

export function onCoatChange(listener: (carId: CarId) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

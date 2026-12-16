import { useSyncExternalStore } from "react";
import { CARS, getCar, type CarId, type Paint } from "@/content/cars";

// chosen paint per car, shared by all sections

type Listener = (carId: CarId, paint: Paint) => void;

const initial = Object.fromEntries(CARS.map((car) => [car.id, car.paints[0]])) as Record<CarId, Paint>;
const chosen = { ...initial };
const listeners = new Set<Listener>();

export function getPaint(carId: CarId): Paint {
  return chosen[carId];
}

export function setPaint(carId: CarId, paintId: string) {
  const paint = getCar(carId).paints.find(({ id }) => id === paintId);
  if (!paint) throw new Error(`${carId} has no paint "${paintId}"`);
  if (paint === chosen[carId]) return;
  chosen[carId] = paint;
  for (const listener of listeners) listener(carId, paint);
}

export function onPaintChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePaint(carId: CarId): Paint {
  return useSyncExternalStore(
    onPaintChange,
    () => chosen[carId],
    () => initial[carId],
  );
}

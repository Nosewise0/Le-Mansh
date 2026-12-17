import { useSyncExternalStore } from "react";
import type { CarId } from "@/content/cars";
import { TOUR } from "@/content/tour";

// Where the footer and the hall with the letters meet.

export const letters = {
  car: TOUR[0] as CarId,
  seen: false,
  // a pressed spot in px from the top left of the stage, or the next standing letter
  order: null as { x: number; y: number } | "next" | null,
  standUp: false,
};

let down = 0;
const listeners = new Set<() => void>();

export function setDown(count: number) {
  if (count === down) return;
  down = count;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useDown = () =>
  useSyncExternalStore(
    subscribe,
    () => down,
    () => 0,
  );

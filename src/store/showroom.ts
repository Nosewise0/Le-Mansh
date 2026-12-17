import { useSyncExternalStore } from "react";
import { CARS, type CarId } from "@/content/cars";

export type Phase = "arriving" | "ready" | "opening" | "inside" | "closing";

export type ViewName = "three-quarter" | "front" | "side" | "rear" | "top";
export type WallLook = "match" | "white" | "stripes";

export type ShowroomState = {
  phase: Phase;
  here: number;
  total: number;
  over: boolean;
  around: CarId | null;
  view: ViewName | null;
  // only what was changed
  walls: Partial<Record<CarId, WallLook>>;
  lampsOff: Partial<Record<CarId, boolean>>;
  hurry: boolean;
};

const initial: ShowroomState = {
  phase: "arriving",
  here: 0,
  total: CARS.length,
  over: false,
  around: null,
  view: null,
  walls: {},
  lampsOff: {},
  hurry: false,
};
let state = initial;
const listeners = new Set<() => void>();

// read every frame, so kept out of the state
export const look = {
  // -1 to 1
  pointer: null as { x: number; y: number } | null,
  dragX: 0,
  dragY: 0,
  // 1 to 0 while the camera lands from above
  drop: 0,
};

// the scene resets it
export const spin = {
  turn: 0,
  lift: 0,
  zoom: 1,
  held: false,
};

export function resetLook() {
  look.dragX = 0;
  look.dragY = 0;
}

type Door = {
  open(at?: { x: number; y: number }): void;
  close(): void;
  // straight inside, without the film. False while cars still arrive
  land(): boolean;
};
let door: Door | null = null;

export function setDoor(next: Door | null) {
  door = next;
  look.pointer = null;
  resetLook();
  state = initial;
  for (const listener of listeners) listener();
}

export const getDoor = () => door;
export const getShowroom = () => state;

export function setShowroom(change: Partial<ShowroomState>) {
  const keys = Object.keys(change) as (keyof ShowroomState)[];
  if (keys.every((key) => state[key] === change[key])) return;
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

export function useShowroom(): ShowroomState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getShowroom,
    () => initial,
  );
}

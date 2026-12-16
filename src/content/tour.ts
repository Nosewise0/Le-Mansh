import type { CarId } from "./cars";

export const TOUR: readonly CarId[] = [
  "ferrari-sf90-stradale",
  "porsche-911-turbo-s",
  "lamborghini-revuelto",
  "bmw-i8",
  "bmw-m2-competition",
  "bugatti-chiron-pur-sport",
];

// door, one stop per car, far end
export const STOPS = TOUR.length + 2;

export const placeOf = (id: CarId) => TOUR.indexOf(id);

export const carAt = (stop: number): CarId | undefined => TOUR[stop - 1];

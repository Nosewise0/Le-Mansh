// all in CSS px
export type Layout = {
  width: number;
  height: number;
  pixelRatio: number;
  logo: { x: number; y: number; width: number; height: number };
};

export type ToFilm =
  | { type: "start"; canvas: OffscreenCanvas; layout: Layout }
  | { type: "layout"; layout: Layout }
  | { type: "load"; value: number }
  | { type: "hurry" };

export type FromFilm = "parked";

import type { SceneEntry } from "../view";

// "above" is still a placeholder
export const SCENES: readonly SceneEntry[] = [
  {
    id: "showroom",
    still: 0,
    load: async () => (await import("./showroom")).showroom,
  },
  {
    id: "race",
    still: 0,
    load: async () => (await import("./race")).raceStrip(),
  },
  {
    id: "wind-tunnel",
    still: 0,
    load: async () => (await import("./tunnel")).windTunnel(),
  },
  {
    id: "above",
    still: 1,
    load: async () => (await import("./blockout")).blockout({ from: [0, 9, 20], to: [0, 25, 0.5], level: "light" }),
  },
];

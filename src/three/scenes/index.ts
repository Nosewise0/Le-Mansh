import type { SceneEntry } from "../view";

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
    id: "stunts",
    still: 0,
    load: async () => (await import("./stunts")).sideways,
  },
  {
    id: "above",
    still: 1,
    load: async () => (await import("./park")).carPark(),
  },
  {
    id: "booking",
    still: 0,
    load: async () => (await import("./booking")).driveStage(),
  },
  {
    id: "letters",
    still: 0,
    load: async () => (await import("./letters")).lettersHall(),
  },
];

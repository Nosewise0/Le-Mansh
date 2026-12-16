export const SITE_NAME = "Le Mansh";

export const DISCLAIMER =
  "An unofficial portfolio concept. Not made by, endorsed by or linked to any car maker.";

// track = scroll length in screens, only for 3D sections
export const SECTIONS = [
  { id: "showroom", title: "The car collection", nav: "Showroom", ground: "dark", track: 1 },
  { id: "race", title: "0 to 100", nav: "0 to 100", ground: "light", track: 1 },
  { id: "wind-tunnel", title: "Wind tunnel", nav: "Wind tunnel", ground: "dark", track: 6 },
  { id: "stunts", title: "Stunts", nav: "Stunts", ground: "dark" },
  { id: "films", title: "Short films", nav: "Films", ground: "dark" },
  { id: "above", title: "All six from above", nav: "All six", ground: "light", track: 2.5 },
  { id: "booking", title: "Book a drive", nav: "Book a drive", ground: "light" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];
export type SceneId = Extract<(typeof SECTIONS)[number], { track: number }>["id"];
export type Ground = (typeof SECTIONS)[number]["ground"];

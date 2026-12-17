const MIXKIT = "https://mixkit.co/free-stock-video/";

export const FILM_LICENCE = "https://mixkit.co/license/#videoFree";

// The quietest first. focus: the part a slice should show, from the top left.
export const FILMS = [
  { id: "cabin", title: "Cabin", line: "Engine off, door open. Nothing moves but the camera.", url: `${MIXKIT}inside-a-bmw-car-3529/`, focus: [0.66, 0.5] },
  { id: "parked", title: "Parked", line: "Standing still, and it looks ready to leave.", url: `${MIXKIT}bmw-in-a-parking-lot-3527/`, focus: [0.36, 0.6] },
  { id: "tunnel", title: "Tunnel", line: "Out of the dark and into daylight, a few lengths behind the car in front.", url: `${MIXKIT}driving-in-a-dark-tunnel-2026/`, focus: [0.5, 0.62] },
  { id: "wheel", title: "Alloy", line: "A red sports car in a garage, with its side light on.", url: `${MIXKIT}red-sports-car-side-view-50/`, focus: [0.5, 0.6] },
  { id: "open-road", title: "Chase", line: "A red coupé ahead, and one long bend to catch it on.", url: `${MIXKIT}a-red-sports-car-traveling-along-a-curvy-asphalt-road-52427/`, focus: [0.3, 0.45] },
  { id: "revs", title: "Revs", line: "One stab at the pedal, and the needle jumps past five.", url: `${MIXKIT}accelerating-car-dashboard-64/`, focus: [0.54, 0.5] },
  { id: "rush", title: "Rush", line: "A whole city at night, squeezed into seven seconds.", url: `${MIXKIT}view-from-inside-a-car-in-night-traffic-42039/`, focus: [0.44, 0.5] },
] as const;

// as cut by scripts/films/films.py
export const SECONDS = 7;
export const FPS = 24;
export const SHEET = { columns: 2, width: 640, height: 360 };

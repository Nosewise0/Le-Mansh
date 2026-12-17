import photos from "./photos.json";

const UNSPLASH = "https://unsplash.com/photos/";
const PEXELS = "https://www.pexels.com/photo/";

// glow is picked from the photo by eye
const LIST = [
  { id: "drift", title: "Drift", line: "Tail out, front wheels pointing the other way.", car: "BMW M2", by: "Serjan Midili", url: `${UNSPLASH}yedYysaveC8`, glow: "#98492a" },
  { id: "burnout", title: "Burnout", line: "Front brakes held, rear tyres let go.", car: "BMW M3", by: "Vlad", url: `${PEXELS}7727073/`, glow: "#5d4a94" },
  { id: "tandem", title: "Tandem", line: "Two cars in one slide, a door apart.", car: "BMW Z4 and Nissan 350Z", by: "John Bearby", url: `${UNSPLASH}RmAaD272HzQ`, glow: "#2b5d9e" },
  { id: "ice", title: "Snow line", line: "No grip at all, so the slide starts before the corner.", car: "Yellow coupé", by: "Alari Tammsalu", url: `${PEXELS}36316453/`, glow: "#8a6224" },
  { id: "chase", title: "Chase", line: "The second car copies every move of the first.", car: "Two BMW 3 Series", by: "Dovydas Pranka", url: `${PEXELS}12644287/`, glow: "#2f7480" },
  { id: "kerb", title: "Kerb", line: "Wide on the way out, right up to the paint.", car: "BMW 3 Series E30", by: "Alex Urezkov", url: `${PEXELS}16659564/`, glow: "#a04a6a" },
  { id: "gravel", title: "Gravel", line: "Loose stones, full power, a wall of dust.", car: "Mitsubishi Lancer Evolution", by: "Rasa Vilciņa", url: `${PEXELS}39086374/`, glow: "#8c6138" },
  { id: "wheelspin", title: "Wheelspin", line: "The tyres turn far faster than the car moves.", car: "Nissan 370Z", by: "Sam McCool", url: `${PEXELS}29157208/`, glow: "#7a479c" },
  { id: "city", title: "Street", line: "The same slide, with concrete on both sides.", car: "BMW M3", by: "Jonathan Ikemura", url: `${UNSPLASH}5qg0iENAlpg`, glow: "#8f4038" },
  { id: "smoke-screen", title: "Smoke screen", line: "Good luck to whoever comes next.", car: "Toyota GT86", by: "Emre Aslihak", url: `${PEXELS}13323772/`, glow: "#3f7a72" },
  { id: "donut", title: "Donut", line: "Full lock, full throttle, going nowhere.", car: "Dodge Challenger", by: "Abhishek Navlakha", url: `${PEXELS}33431226/`, glow: "#1f7fb4" },
  { id: "full-lock", title: "Full lock", line: "The wheels turn as far as they go, and hold it there.", car: "BMW 3 Series E92", by: "Dmitry Tomashek", url: `${UNSPLASH}pfohuXn7GjE`, glow: "#a3323a" },
  { id: "clutch-kick", title: "Clutch kick", line: "One stab at the pedal and the back steps out.", car: "Nissan Silvia S13", by: "John Bearby", url: `${UNSPLASH}aSbWNSnVEZY`, glow: "#4c7d34" },
  { id: "countersteer", title: "Countersteer", line: "The front wheels look where the car wants to go.", car: "BMW Z4", by: "John Bearby", url: `${UNSPLASH}TrXFSpkrp8g`, glow: "#4a5f86" },
] as const;

export type Photo = {
  width: number;
  height: number;
  focus: number[];
  zoom: number;
  // left, top, right, bottom as shares of the photo
  crop: number[];
  drift: number[];
};

export const STUNTS = LIST.map((stunt) => ({
  ...stunt,
  source: stunt.url.startsWith(UNSPLASH) ? "Unsplash" : "Pexels",
  photo: photos[stunt.id] as Photo,
}));

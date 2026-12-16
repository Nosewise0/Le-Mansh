import type { CarId } from "./cars";

export type TunnelCar = {
  id: CarId;
  measure: string;
  big: string;
  figure: string;
  line: string;
  source: string;
};

// No drag figure found for the Revuelto and the Chiron, so they show top speed.
export const TUNNEL: readonly [TunnelCar, ...TunnelCar[]] = [
  {
    id: "ferrari-sf90-stradale",
    measure: "Downforce at 250 km/h",
    big: "390",
    figure: "390 kg",
    line: "No tall wing here. Part of the tail drops down instead, and the step it leaves does the pushing.",
    // as quoted by Motor1
    source: "https://www.motor1.com/news/352073/ferrari-sf90-stradale-details-unveiled/",
  },
  {
    id: "porsche-911-turbo-s",
    measure: "Drag, Cd",
    big: "0.33",
    figure: "0.33",
    line: "That is with everything tucked in. When the nose and the wing move out to press it down, it rises to 0.38.",
    source:
      "https://newsroom.porsche.com/dam/jcr:17f739a0-1faf-49fc-a298-eb739bde18ac/PAG-911-Turbo-S_PM_EN.pdf",
  },
  {
    id: "lamborghini-revuelto",
    measure: "Top speed",
    big: "350+",
    figure: "over 350 km/h",
    line: "We found no drag figure from Lamborghini, so this is its top speed. Look how low the nose meets the air.",
    source: "https://www.lamborghini.com/en-en/models/revuelto-models/revuelto",
  },
  {
    id: "bmw-m2-competition",
    measure: "Drag, Cd",
    big: "0.36",
    figure: "0.36",
    line: "Upright and blunt, with four seats and a real boot. All that is more for the air to get around.",
    source: "https://media.adtorqueedge.com/new-cars/bmw-nz/specs/bmw-m-series-m2-specifications.pdf",
  },
  {
    id: "bugatti-chiron-pur-sport",
    measure: "Top speed, limited",
    big: "350",
    figure: "350 km/h",
    line: "We found no drag figure from Bugatti, so this is its top speed. The wing is fixed, and always in the wind.",
    source:
      "https://newsroom.bugatti.com/en/press-releases/the-technology-of-the-bugatti-chiron-pur-sport-in-detail",
  },
  {
    id: "bmw-i8",
    measure: "Drag, Cd",
    big: "0.26",
    figure: "0.26",
    line: "The lowest drag figure here. The tail narrows gently, so the air closes up again behind it.",
    source: "https://www.press.bmwgroup.com/global/article/attachment/T0178088EN/279685",
  },
];

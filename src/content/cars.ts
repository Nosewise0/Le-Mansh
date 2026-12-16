// Figures are the makers' own. null = not published, so leave it out.
// Paint colours are approximations.

export type Paint = {
  id: string;
  name: string;
  color: string;
  // for the light wall behind the car
  light: string;
  // 0 = solid, 1 = bare metal
  metal: number;
  // also covers the stripes
  coversStripes?: boolean;
};

export type Figures = {
  engine: string;
  // PS
  power: number;
  // Nm
  torque: number;
  torqueOf?: string;
  // seconds
  zeroTo100: number;
  topSpeed: { kmh: number; kind: "reached" | "limited" | "over" };
  // dry = without fluids
  weight: { kg: number; basis: "dry" | "din" } | null;
  // Cd
  drag: number | null;
};

// required by the licences
export type ModelCredit = { author: string; url: string; licence: keyof typeof LICENCES };

export const LICENCES = {
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC BY-NC-SA 4.0": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
} as const;

export type Car = {
  id: string;
  maker: string;
  name: string;
  short: string;
  line: string;
  figures: Figures;
  notes?: string;
  sources: readonly string[];
  model: ModelCredit;
  // the first one is the default
  paints: readonly [Paint, ...Paint[]];
};

const carList = [
  {
    id: "bmw-i8",
    maker: "BMW",
    name: "i8",
    short: "i8",
    line: "Three cylinders, one electric motor and doors that open upwards.",
    figures: {
      engine: "1.5 l turbo three, 1 motor",
      power: 362,
      torque: 570,
      zeroTo100: 4.4,
      topSpeed: { kmh: 250, kind: "limited" },
      weight: { kg: 1485, basis: "din" },
      drag: 0.26,
    },
    notes: "2014 coupé. Torque adds BMW's 320 Nm for the engine and 250 Nm for the electric motor.",
    sources: ["https://www.press.bmwgroup.com/global/article/attachment/T0178088EN/279685"],
    model: {
      author: "vecarz",
      url: "https://sketchfab.com/3d-models/bmw-i8-xs-2015-wwwvecarzcom-b7108d20560c43e2b0a2d1473b311cfb",
      licence: "CC BY 4.0",
    },
    paints: [
      { id: "crystal-white", name: "Crystal White", color: "#e9ecee", light: "#ffffff", metal: 0.3 },
      { id: "protonic-blue", name: "Protonic Blue", color: "#1b6fa8", light: "#5cc1ff", metal: 0.6 },
      { id: "ionic-silver", name: "Ionic Silver", color: "#a9b0b5", light: "#e3ebf1", metal: 0.75 },
      { id: "sophisto-grey", name: "Sophisto Grey", color: "#3b3c40", light: "#a3a8b3", metal: 0.6 },
    ],
  },
  {
    id: "porsche-911-turbo-s",
    maker: "Porsche",
    name: "911 Turbo S",
    short: "911",
    line: "Supercar pace, with room for four.",
    figures: {
      engine: "3.7 l twin-turbo flat six",
      power: 650,
      torque: 800,
      zeroTo100: 2.7,
      topSpeed: { kmh: 330, kind: "reached" },
      weight: { kg: 1640, basis: "din" },
      drag: 0.33,
    },
    notes: "Coupé, 992 generation, 2020. Drag is in Eco mode; its moving wings raise it to 0.38.",
    sources: [
      "https://newsroom.porsche.com/en/2020/products/porsche-new-911-turbo-s-coupe-cabriolet-top-of-the-range-premiere-20110.html",
      "https://newsroom.porsche.com/dam/jcr:17f739a0-1faf-49fc-a298-eb739bde18ac/PAG-911-Turbo-S_PM_EN.pdf",
    ],
    model: {
      author: "3D Cars Studio",
      url: "https://sketchfab.com/3d-models/porsche-911-turbo-s-081cf9a708bb4b8b8f14d55b56ffdfe9",
      licence: "CC BY 4.0",
    },
    paints: [
      { id: "carrara-white", name: "Carrara White", color: "#e8e9e7", light: "#ffffff", metal: 0.3 },
      { id: "guards-red", name: "Guards Red", color: "#c8101a", light: "#ff5a52", metal: 0 },
      { id: "gentian-blue", name: "Gentian Blue", color: "#12315f", light: "#4b8be6", metal: 0.6 },
      { id: "gt-silver", name: "GT Silver", color: "#b3b5b3", light: "#eceeec", metal: 0.75 },
      { id: "jet-black", name: "Jet Black", color: "#0c0d10", light: "#8893a6", metal: 0.45 },
    ],
  },
  {
    id: "ferrari-sf90-stradale",
    maker: "Ferrari",
    name: "SF90 Stradale",
    short: "SF90",
    line: "A V8, three electric motors and 1,000 cv.",
    figures: {
      engine: "4.0 l twin-turbo V8, 3 motors",
      power: 1000,
      torque: 800,
      torqueOf: "V8 alone",
      zeroTo100: 2.5,
      topSpeed: { kmh: 340, kind: "reached" },
      weight: { kg: 1570, basis: "dry" },
      drag: null,
    },
    notes: "Torque is the V8 alone.",
    sources: [
      "https://www.ferrari.com/en-EN/auto/sf90-stradale",
      "https://www.autointernational.com.my/WebNews/News/Year%202020/Ferrari%20SF90%20Stradale%20launch%20-%2023%20Sept%2020/TECHNICAL%20SPECIFICATIONS.pdf",
    ],
    model: {
      author: "Ddiaz Design",
      url: "https://sketchfab.com/3d-models/2020-ferrari-sf90-stradale-b98147fea0da42d29a2e41a4aba0fc20",
      licence: "CC BY-NC-SA 4.0",
    },
    paints: [
      { id: "rosso-corsa", name: "Rosso Corsa", color: "#c90f16", light: "#ff544a", metal: 0.05 },
      { id: "giallo-modena", name: "Giallo Modena", color: "#f3b800", light: "#ffdc5a", metal: 0.05 },
      { id: "blu-corsa", name: "Blu Corsa", color: "#1747a6", light: "#5c97ff", metal: 0.5 },
      { id: "argento", name: "Argento", color: "#a8adb1", light: "#e6ebef", metal: 0.75 },
      { id: "nero", name: "Nero", color: "#0c0c0e", light: "#8a93a3", metal: 0.4 },
    ],
  },
  {
    id: "lamborghini-revuelto",
    maker: "Lamborghini",
    name: "Revuelto",
    short: "Revuelto",
    line: "The V12 stays, with three electric motors to help.",
    figures: {
      engine: "6.5 l V12, 3 motors",
      power: 1015,
      torque: 725,
      torqueOf: "V12 alone",
      zeroTo100: 2.5,
      topSpeed: { kmh: 350, kind: "over" },
      weight: { kg: 1772, basis: "dry" },
      drag: null,
    },
    notes: "Torque is the V12 alone.",
    sources: [
      "https://www.lamborghini.com/en-en/models/revuelto-models/revuelto",
      "https://lamborghinimontreal.com/en/models/revuelto",
    ],
    model: {
      author: "Anatolian Studios",
      url: "https://sketchfab.com/3d-models/lamborghini-revuelto-099b60042519463ead19ce054d479724",
      licence: "CC BY 4.0",
    },
    paints: [
      { id: "nero-noctis", name: "Nero Noctis", color: "#0a0a0c", light: "#8791a3", metal: 0.1 },
      { id: "arancio-apodis", name: "Arancio Apodis", color: "#e0560a", light: "#ff9a4d", metal: 0.35 },
      { id: "verde-selvans", name: "Verde Selvans", color: "#3f7d1d", light: "#92dd57", metal: 0.45 },
      { id: "viola-pasifae", name: "Viola Pasifae", color: "#4b2280", light: "#a56bff", metal: 0.5 },
      { id: "blu-astraeus", name: "Blu Astraeus", color: "#1d4f9e", light: "#63a4ff", metal: 0.5 },
    ],
  },
  {
    id: "bmw-m2-competition",
    maker: "BMW",
    name: "M2 Competition",
    short: "M2",
    line: "Short, wide and driven by the rear wheels.",
    figures: {
      engine: "3.0 l twin-turbo straight six",
      power: 410,
      torque: 550,
      zeroTo100: 4.2,
      topSpeed: { kmh: 250, kind: "limited" },
      weight: { kg: 1575, basis: "din" },
      drag: 0.36,
    },
    notes: "F87 generation, 2018, with the M DCT gearbox.",
    sources: [
      "https://www.press.bmwgroup.com/global/article/detail/T0279885EN/the-new-bmw-m2-competition?language=en",
      "https://media.adtorqueedge.com/new-cars/bmw-nz/specs/bmw-m-series-m2-specifications.pdf",
    ],
    model: {
      author: "Ddiaz Design",
      url: "https://sketchfab.com/3d-models/2019-bmw-m2-competition-e43741a793da4e3f8e9747e31a1a8ff6",
      licence: "CC BY-NC-SA 4.0",
    },
    paints: [
      { id: "black-sapphire", name: "Black Sapphire", color: "#0d0f14", light: "#8296b8", metal: 0.5 },
      { id: "long-beach-blue", name: "Long Beach Blue", color: "#0f6fae", light: "#4fc0ff", metal: 0.6 },
      { id: "hockenheim-silver", name: "Hockenheim Silver", color: "#8d9297", light: "#d8dfe6", metal: 0.75 },
      { id: "sunset-orange", name: "Sunset Orange", color: "#c9420f", light: "#ff8a4f", metal: 0.55 },
      { id: "alpine-white", name: "Alpine White", color: "#eceeef", light: "#ffffff", metal: 0 },
    ],
  },
  {
    id: "bugatti-chiron-pur-sport",
    maker: "Bugatti",
    name: "Chiron Pur Sport",
    short: "Chiron",
    line: "Sixteen cylinders, geared for corners.",
    figures: {
      engine: "8.0 l quad-turbo W16",
      power: 1500,
      torque: 1600,
      zeroTo100: 2.3,
      topSpeed: { kmh: 350, kind: "limited" },
      weight: null,
      drag: null,
    },
    notes: "Bugatti only says it is 50 kg lighter than a Chiron, so no weight is given.",
    sources: [
      "https://newsroom.bugatti.com/en/press-releases/bugatti-chiron-pur-sport-test-drives-at-the-hockenheimring",
      "https://newsroom.bugatti.com/en/press-releases/the-technology-of-the-bugatti-chiron-pur-sport-in-detail",
    ],
    model: {
      author: "Ddiaz Design",
      url: "https://sketchfab.com/3d-models/2021-bugatti-chiron-pur-sport-f791c209b88249e9856a552672b64fea",
      licence: "CC BY-NC-SA 4.0",
    },
    paints: [
      { id: "white", name: "White", color: "#e7e9ea", light: "#ffffff", metal: 0.2 },
      { id: "racing-blue", name: "Racing blue", color: "#1668c4", light: "#5db2ff", metal: 0.4 },
      { id: "black", name: "Black", color: "#0b0c0f", light: "#8792a6", metal: 0.35 },
      { id: "yellow", name: "Yellow", color: "#efc400", light: "#ffe369", metal: 0.1 },
      { id: "lime", name: "Lime", color: "#8ccb1e", light: "#c8ff62", metal: 0.2 },
    ],
  },
] as const satisfies readonly Car[];

export type CarId = (typeof carList)[number]["id"];

export const CARS: readonly (Car & { id: CarId })[] = carList;

export function getCar(id: CarId) {
  return CARS.find((car) => car.id === id)!;
}

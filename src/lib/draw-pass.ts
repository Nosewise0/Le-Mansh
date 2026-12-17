import { SITE_NAME } from "@/content/site";

// The finished pass as a picture to download. Same order as the one on the page.

export type Pass = {
  maker: string;
  name: string;
  short: string;
  bay: number;
  paint: string;
  driver: string;
  day: string;
  photo: HTMLCanvasElement;
};

const WIDTH = 1080;
const EDGE = 72;
const PHOTO = Math.round((WIDTH * 552) / 1152);
const TOP = 340;
const TEAR = TOP + PHOTO + 190;
const GAP = 34;
const STUB = 400;
const MARGIN = 60;
const NOTCH = 32;

const INK = "#0b1017";
const MUTE = "#4d5866";
const PAPER = "#e9ecf1";
const RED = "#c4141c";

export async function drawPass({ maker, name, short, bay, paint, driver, day, photo }: Pass): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH + 2 * MARGIN;
  canvas.height = TEAR + GAP + STUB + 2 * MARGIN;
  const pen = canvas.getContext("2d")!;
  const family = getComputedStyle(document.body).fontFamily;
  await document.fonts.load(`700 100px ${family}`);

  const write = (text: string, x: number, y: number, size: number, color = INK, align: CanvasTextAlign = "left", wide = true) => {
    pen.font = wide ? `700 expanded ${size}px ${family}` : `500 ${size}px ${family}`;
    pen.fillStyle = color;
    pen.textAlign = align;
    pen.fillText(text, x, y);
  };
  // the largest size that fits
  const fit = (text: string, room: number, size: number) => {
    pen.font = `700 expanded ${size}px ${family}`;
    return Math.min(size, (size * room) / pen.measureText(text).width);
  };
  const paper = (height: number, notches: "top" | "bottom") => {
    const y = notches === "top" ? 0 : height;
    const turn = notches === "top" ? 0 : Math.PI;
    pen.beginPath();
    pen.rect(0, 0, WIDTH, height);
    pen.fillStyle = PAPER;
    pen.fill();
    pen.globalCompositeOperation = "destination-out";
    pen.beginPath();
    pen.arc(0, y, NOTCH, turn, turn + Math.PI);
    pen.arc(WIDTH, y, NOTCH, turn, turn + Math.PI);
    pen.fill();
    pen.globalCompositeOperation = "source-over";
  };

  pen.translate(MARGIN, MARGIN);
  paper(TEAR, "bottom");
  write(SITE_NAME, EDGE, 92, 38);
  write(maker, WIDTH / 2, 92, 38, MUTE, "center", false);
  write(`Bay ${bay}`, WIDTH - EDGE, 92, 38, INK, "right");
  write(short, EDGE, 268, fit(short, WIDTH - 2 * EDGE, 190));
  pen.drawImage(photo, 0, TOP, WIDTH, PHOTO);
  write("Car", EDGE, TOP + PHOTO + 72, 32, MUTE, "left", false);
  write(`${maker} ${name}`, EDGE, TOP + PHOTO + 126, fit(`${maker} ${name}`, 560, 40));
  write("Paint", WIDTH - EDGE, TOP + PHOTO + 72, 32, MUTE, "right", false);
  write(paint, WIDTH - EDGE, TOP + PHOTO + 126, fit(paint, 340, 40), INK, "right");

  // the torn stub
  pen.translate(0, TEAR + GAP);
  pen.rotate(0.012);
  paper(STUB, "top");
  pen.strokeStyle = "#8f99a6";
  pen.lineWidth = 3;
  pen.setLineDash([12, 12]);
  pen.beginPath();
  pen.moveTo(NOTCH + 24, 3);
  pen.lineTo(WIDTH - NOTCH - 24, 3);
  pen.stroke();
  pen.setLineDash([]);
  write("Driver", EDGE, 92, 32, MUTE, "left", false);
  write(driver, EDGE, 160, fit(driver, WIDTH - 2 * EDGE, 62));
  write("Day", EDGE, 262, 32, MUTE, "left", false);
  write(day, EDGE, 318, fit(day, 480, 44));

  pen.translate(WIDTH - 250, 274);
  pen.rotate(-0.13);
  pen.globalAlpha = 0.9;
  pen.strokeStyle = RED;
  pen.lineWidth = 8;
  pen.strokeRect(-205, -78, 410, 156);
  const stamp = fit("not a booking", 350, 50);
  write("Demo pass,", 0, -10, stamp, RED, "center");
  write("not a booking", 0, 44, stamp, RED, "center");

  return new Promise((done, fail) => {
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("The pass could not be drawn."))), "image/png");
  });
}

// When there is no stage to photograph: the side view before a slash of colour.
export async function drawPlate(source: string, slash: string): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = 1152;
  canvas.height = 552;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#d9dde2";
  pen.fillRect(0, 0, 1152, 552);
  pen.fillStyle = slash;
  pen.beginPath();
  pen.moveTo(0, 210);
  pen.lineTo(1152, 30);
  pen.lineTo(1152, 345);
  pen.lineTo(0, 525);
  pen.fill();
  const car = new Image();
  car.src = source;
  await car.decode();
  const width = 1000;
  const height = (width * car.naturalHeight) / car.naturalWidth;
  pen.drawImage(car, 76, 470 - height, width, height);
  return canvas;
}

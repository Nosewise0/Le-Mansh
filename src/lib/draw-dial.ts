import { FILMS, SECONDS, SHEET } from "@/content/films";
import { angleOf, COUNT, dial, pointAt, type Layout } from "./dial";

const NEEDLE = "#ff7a5c";
const REDLINE = 6.5;
const GAP = 3;

export type Pictures = {
  sheet: CanvasImageSource | null;
  // sharp film and how far it has faded in
  sharp: CanvasImageSource | null;
  shown: number;
  seconds: number;
};

const rimOf = (layout: Layout, i: number) => layout.radius + layout.pop * dial.opens[i];

// the outline of a slice as points, left to right along the rim and back
export function outline(layout: Layout, i: number, rim: number, hub: number) {
  const [from, to] = [dial.edges[i], dial.edges[i + 1]];
  const arc = (radius: number, steps: number) =>
    Array.from({ length: steps + 1 }, (_, k) => {
      const inset = GAP / radius;
      return pointAt(layout, from + inset + ((to - from - 2 * inset) * k) / steps, radius);
    });
  return [...arc(rimOf(layout, i), rim), ...arc(layout.inner, hub).reverse()];
}

// where the whole film lies, so that it covers its slice
export function filmBox(layout: Layout, i: number) {
  const points = outline(layout, i, 12, 4);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const shape = SHEET.width / SHEET.height;
  const width = Math.max(right - left, (bottom - top) * shape);
  const height = width / shape;
  const [fx, fy] = FILMS[i].focus;
  const middle = (dial.edges[i] + dial.edges[i + 1]) / 2;
  const [mx, my] = pointAt(layout, middle, (rimOf(layout, i) + layout.inner) / 2);
  return {
    x: Math.min(left, Math.max(right - width, mx - fx * width)),
    y: Math.min(top, Math.max(bottom - height, my - fy * height)),
    width,
    height,
  };
}

export function drawDial(pen: CanvasRenderingContext2D, layout: Layout, pictures: Pictures, size: { width: number; height: number }) {
  const { x, y, radius, inner, pop } = layout;
  const unit = radius / 873;
  pen.clearRect(0, 0, size.width, size.height);

  for (let i = 0; i < COUNT; i++) {
    const points = outline(layout, i, 1, 1);
    if (points.every(([px]) => px < 0) || points.every(([px]) => px > size.width)) continue;
    const open = Math.min(1, dial.opens[i]);
    const rim = rimOf(layout, i);
    const [from, to] = [Math.PI + dial.edges[i], Math.PI + dial.edges[i + 1]];
    pen.save();
    pen.beginPath();
    pen.arc(x, y, rim, from + GAP / rim, to - GAP / rim);
    pen.arc(x, y, inner, to - GAP / inner, from + GAP / inner, true);
    pen.closePath();
    pen.fillStyle = "#0b0e14";
    pen.fill();
    pen.strokeStyle = `rgb(190 205 225 / ${0.28 + 0.2 * open})`;
    pen.lineWidth = 2;
    pen.stroke();
    pen.clip();

    const box = filmBox(layout, i);
    const { columns, width, height } = SHEET;
    if (pictures.sheet) {
      // 1px in, so the neighbours in the sheet don't show
      pen.drawImage(
        pictures.sheet,
        (i % columns) * width + 1, Math.floor(i / columns) * height + 1, width - 2, height - 2,
        box.x, box.y, box.width, box.height,
      );
    }
    if (pictures.sharp && i === dial.film && pictures.shown > 0) {
      pen.globalAlpha = pictures.shown;
      pen.drawImage(pictures.sharp, box.x, box.y, box.width, box.height);
      pen.globalAlpha = 1;
    }
    pen.fillStyle = `rgb(3 6 12 / ${0.48 * (1 - open)})`;
    pen.fillRect(box.x, box.y, box.width, box.height);
    // darker under the number
    const shade = pen.createRadialGradient(x, y, rim - 190 * unit, x, y, rim);
    shade.addColorStop(0, "rgb(3 6 12 / 0)");
    shade.addColorStop(1, "rgb(3 6 12 / 0.5)");
    pen.fillStyle = shade;
    pen.fillRect(box.x, box.y, box.width, box.height);
    pen.restore();

    if (open > 0.02) {
      // the rim shows how far the film is
      const ring = rim + 5 * unit + 1;
      const played = (pictures.seconds % SECONDS) / SECONDS;
      pen.globalAlpha = open;
      pen.lineWidth = Math.max(2, 2.5 * unit);
      pen.strokeStyle = "rgb(190 205 225 / 0.28)";
      pen.beginPath();
      pen.arc(x, y, ring, from + GAP / rim, to - GAP / rim);
      pen.stroke();
      pen.strokeStyle = "#fff";
      pen.beginPath();
      pen.arc(x, y, ring, from + GAP / rim, from + GAP / rim + (to - from - (2 * GAP) / rim) * played);
      pen.stroke();
      pen.globalAlpha = 1;
    }
  }

  // hub
  pen.strokeStyle = "rgb(190 205 225 / 0.35)";
  pen.lineWidth = 1;
  pen.beginPath();
  pen.arc(x, y, inner - 5 * unit, Math.PI + dial.edges[0], Math.PI + dial.edges[COUNT]);
  pen.stroke();

  const base = radius + pop + 14 * unit;
  const line = (angle: number, from: number, to: number) => {
    pen.beginPath();
    pen.moveTo(...pointAt(layout, angle, from));
    pen.lineTo(...pointAt(layout, angle, to));
    pen.stroke();
  };
  // marks of one colour and size go in one stroke
  const marks = new Map<string, number[]>();
  for (let k = 0; k <= COUNT * 10; k++) {
    const value = 0.5 + k / 10;
    const passed = value <= dial.value + 0.001;
    const colour = value >= REDLINE ? (passed ? "#ff5a38" : "#a8341f") : passed ? "#fff" : "#616b78";
    const kind = `${k % 10 === 5 ? "long" : "short"} ${colour}`;
    marks.set(kind, [...(marks.get(kind) ?? []), value]);
  }
  for (const [kind, values] of marks) {
    const [length, colour] = kind.split(" ");
    const long = length === "long";
    pen.strokeStyle = colour;
    pen.lineWidth = (long ? 3.5 : 1.6) * Math.max(0.7, unit);
    pen.beginPath();
    for (const value of values) {
      const angle = angleOf(value);
      pen.moveTo(...pointAt(layout, angle, base));
      pen.lineTo(...pointAt(layout, angle, base + (long ? 26 : 12) * Math.max(0.6, unit)));
    }
    pen.stroke();
  }

  const at = angleOf(dial.value);
  const thick = Math.max(4, 8 * unit);
  // wide faint strokes are a much cheaper glow than shadowBlur
  for (const extra of [18, 12, 6, 0]) {
    const around = (extra / 3) * unit;
    pen.strokeStyle = extra ? "rgb(255 60 26 / 0.13)" : NEEDLE;
    pen.lineWidth = thick + extra * unit;
    line(at, radius + pop + 7 * unit - around, radius + pop + 37 * unit + around);
    line(at, inner - 5 * unit + around, inner - (layout.turning ? 30 : 43) * unit - around);
  }
}

import { CAR_LINE, NAME_OUTLINES } from "@/content/logo";

export type Point = readonly [x: number, y: number];

export const CAR_OUTLINE: Point[] = (() => {
  const left: Point[] = [];
  const right: Point[] = [];
  CAR_LINE.forEach(([x, y, width], i) => {
    const [ax, ay] = CAR_LINE[Math.max(0, i - 1)];
    const [bx, by] = CAR_LINE[Math.min(CAR_LINE.length - 1, i + 1)];
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const nx = (-(by - ay) / length) * (width / 2);
    const ny = ((bx - ax) / length) * (width / 2);
    left.push([x + nx, y + ny]);
    right.unshift([x - nx, y - ny]);
  });
  return [...left, ...right];
})();

export const LOGO_LOOPS: readonly (readonly Point[])[] = [CAR_OUTLINE, ...NAME_OUTLINES];

export const LOGO_PATH = LOGO_LOOPS.map(
  (loop) => `M${loop.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`,
).join("");

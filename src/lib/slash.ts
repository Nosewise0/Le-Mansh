import type { Paint } from "@/content/cars";

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// The colour of the light on the wall: the paint, or its brighter light when the paint is dark.
export function slashOf({ color, light }: Paint): string {
  const paint = parts(color);
  const share = Math.min(0.7, Math.max(0, (Math.max(...paint) - 60) / 150));
  const mixed = parts(light).map((value, i) => Math.round(value + (paint[i] - value) * share));
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

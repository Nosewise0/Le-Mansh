import { CanvasTexture, Color, Mesh, Vector3, type Group, type MeshStandardMaterial } from "three";

// s = seconds since switched on
export function flicker(s: number) {
  if (s < 0) return 0;
  if (s < 0.07) return 0.8;
  if (s < 0.17) return 0;
  if (s < 0.23) return 0.5;
  if (s < 0.42) return 0.04;
  return Math.min(1, 0.25 + (s - 0.42) * 2.2);
}
export const FLICKER_SECONDS = 0.8;

// its own lamp materials, so one car can switch them alone
export function ownLamps(car: Group) {
  const lamps: MeshStandardMaterial[] = [];
  const tails: MeshStandardMaterial[] = [];
  car.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const light = { lamp: [0xdfeaff, lamps], taillamp: [0xff1a10, tails] } as const;
    const kind = part.name.split("__")[1] as keyof typeof light;
    if (!(kind in light)) return;
    const [color, list] = light[kind];
    const own = (part.material as MeshStandardMaterial).clone();
    own.emissive = new Color(color);
    own.emissiveMap = own.map;
    own.emissiveIntensity = 0;
    part.material = own;
    list.push(own);
  });
  return { lamps, tails };
}

// middle of the right lamp
export function headlight(car: Group) {
  const sum = new Vector3();
  const point = new Vector3();
  let seen = 0;
  car.traverse((part) => {
    if (!(part instanceof Mesh) || !part.name.endsWith("__lamp")) return;
    const at = part.geometry.getAttribute("position");
    for (let i = 0; i < at.count; i += 3) {
      point.fromBufferAttribute(at, i).applyMatrix4(part.matrixWorld);
      point.x = Math.abs(point.x);
      if (point.z < 0.8 || point.x < 0.35) continue;
      sum.add(point);
      seen++;
    }
  });
  return seen > 0 ? sum.divideScalar(seen) : sum.set(0.7, 0.65, 2);
}

export function picture(draw: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  draw(canvas.getContext("2d")!);
  return new CanvasTexture(canvas);
}

export const radial = () =>
  picture((pen) => {
    const fill = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, level] of [[0, 1], [0.06, 0.75], [0.18, 0.2], [0.45, 0.045], [1, 0]]) {
      fill.addColorStop(at, `rgb(255 255 255 / ${level})`);
    }
    pen.fillStyle = fill;
    pen.fillRect(0, 0, 128, 128);
  });

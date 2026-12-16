import air from "@/content/air.json";

// Runs in a worker, so no three.js here.
// The wind blows towards -z. Only one half is stored, the other is mirrored.

export const POINTS = 176;
const STEP = 0.1;
const INLET = 8.6;
// m/s on screen
export const WIND = 7;

export type Field = { bytes: Uint8Array; pressure: Uint8Array };

export type Threads = {
  count: number;
  // x, y, z, seconds
  places: Float32Array;
  // speed, unrest, alpha
  looks: Uint8Array;
};

const [W, D, H] = air.size;
const CELLS = W * D * H;
const CAR = 255;

export async function readAir(url: string): Promise<Field> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  const plain = response.body.pipeThrough(new DecompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(plain).arrayBuffer());
  // undo the delta coding
  for (let i = 1; i < bytes.length; i++) bytes[i] += bytes[i - 1];
  return { bytes, pressure: soften(bytes.subarray(3 * CELLS, 4 * CELLS)) };
}

// blur away the cell steps
function soften(pressure: Uint8Array) {
  let now = Float32Array.from(pressure);
  for (let round = 0; round < 2; round++) {
    for (const [step, many] of [[1, W], [W, D], [W * D, H]]) {
      const next = new Float32Array(CELLS);
      for (let i = 0; i < CELLS; i++) {
        const at = Math.floor(i / step) % many;
        const before = at > 0 ? now[i - step] : now[i];
        const after = at < many - 1 ? now[i + step] : now[i];
        next[i] = (before + 2 * now[i] + after) / 4;
      }
      now = next;
    }
  }
  return Uint8Array.from(now, Math.round);
}

// filled by feel()
const felt = { x: 0, y: 0, z: 0, speed: 0, unrest: 0 };

const clamp = (v: number, low: number, high: number) => (v < low ? low : v > high ? high : v);

function feel({ bytes }: Field, x: number, y: number, z: number) {
  const a = (air.front - z) / air.cell - 0.5;
  const b = Math.abs(x) / air.cell - 0.5;
  const c = y / air.cell - 0.5;
  const [i, j, k] = [clamp(a, 0, W - 1.001), clamp(b, 0, D - 1.001), clamp(c, 0, H - 1.001)];
  const [i0, j0, k0] = [Math.floor(i), Math.floor(j), Math.floor(k)];
  const [fi, fj, fk] = [i - i0, j - j0, k - k0];
  let [along, aside, up, unrest] = [0, 0, 0, 0];
  for (let n = 0; n < 8; n++) {
    const [di, dj, dk] = [n & 1, (n >> 1) & 1, n >> 2];
    const share = (di ? fi : 1 - fi) * (dj ? fj : 1 - fj) * (dk ? fk : 1 - fk);
    const cell = i0 + di + W * (j0 + dj + D * (k0 + dk));
    const restless = bytes[4 * CELLS + cell];
    if (restless === CAR) continue;
    along += share * (bytes[cell] - 128);
    aside += share * (bytes[CELLS + cell] - 128);
    up += share * (bytes[2 * CELLS + cell] - 128);
    unrest += share * restless;
  }
  // plain wind outside the box
  const away = Math.max(-a / 25, (a - W) / 90, (b - D) / 20, (c - H) / 20, 0);
  const calm = clamp(away, 0, 1);
  felt.z = -((along / 64) * (1 - calm) + calm);
  felt.x = (aside / 64) * (1 - calm) * (x < 0 ? -1 : 1);
  felt.y = (up / 64) * (1 - calm);
  felt.unrest = (unrest / 250) * (1 - calm);
  felt.speed = Math.hypot(felt.x, felt.y, felt.z);
}

function isCar({ bytes }: Field, x: number, y: number, z: number) {
  const i = Math.floor((air.front - z) / air.cell);
  const j = Math.floor(Math.abs(x) / air.cell);
  const k = Math.floor(y / air.cell);
  if (i < 0 || j < 0 || k < 0 || i >= W || j >= D || k >= H) return false;
  return bytes[4 * CELLS + i + W * (j + D * k)] === CAR;
}

// per point: x, y, z, seconds, speed, unrest
function follow(field: Field, x: number, y: number, z: number, way: 1 | -1, most: number, seed: number) {
  const points: number[] = [];
  let seconds = 0;
  for (let n = 0; n < most; n++) {
    feel(field, x, y, z);
    if (felt.speed < 0.015) break;
    points.push(x, y, z, seconds, felt.speed, felt.unrest);
    // turbulence: every thread wobbles its own way
    const stray = felt.unrest * 0.4;
    const wave = (a: number, b: number) => Math.sin(z * a + seed * b) + Math.sin(z * a * 2.3 + y * 5 + seed * b * 1.7);
    const aim = (): [number, number, number] => {
      const dx = felt.x + stray * wave(1.3, 12.9);
      const dy = felt.y + stray * wave(1.6, 78.2) * 0.8;
      const dz = felt.z + stray * wave(1.1, 37.7) * 0.4;
      const long = Math.hypot(dx, dy, dz) || 1;
      return [dx / long, dy / long, dz / long];
    };
    // midpoint step
    const [ax, ay, az] = aim();
    const half = (way * STEP) / 2;
    feel(field, x + ax * half, Math.max(0.01, y + ay * half), z + az * half);
    if (felt.speed < 0.015) break;
    const [bx, by, bz] = aim();
    x += way * STEP * bx;
    y = Math.max(0.015, y + way * STEP * by);
    z += way * STEP * bz;
    seconds += STEP / (WIND * Math.max(felt.speed, 0.12));
  }
  return points;
}

function store({ places, looks }: Threads, thread: number, points: readonly number[]) {
  const many = points.length / 6;
  for (let n = 0; n < POINTS; n++) {
    const from = Math.min(n, many - 1) * 6;
    const to = (thread * POINTS + n) * 4;
    if (many < 2) {
      places[to + 1] = -50;
      continue;
    }
    for (let k = 0; k < 4; k++) places[to + k] = points[from + k];
    looks[to] = Math.min(255, points[from + 4] * 128);
    looks[to + 1] = Math.min(255, points[from + 5] * 255);
    looks[to + 2] = 255 * clamp(Math.min(n / 14, (many - 1 - n) / 12), 0, 1);
  }
}

const empty = (count: number): Threads => ({
  count,
  places: new Float32Array(count * POINTS * 4),
  looks: new Uint8Array(count * POINTS * 4),
});

export function smokeRound(field: Field, count: number): Threads {
  const threads = empty(count);
  for (let i = 0; i < count; i++) {
    // even spread without a visible pattern
    const u = (i * 0.7548776662) % 1;
    const v = (i * 0.5698402909) % 1;
    const kind = i % 10;
    let [x, y] = [0, 0];
    if (kind < 4) [x, y] = [(u - 0.5) * (0.5 + 1.5 * v), 0.3 + 0.42 * ((v * 7) % 1)];
    else if (kind < 5) [x, y] = [(u - 0.5) * 2.4, 0.04 + 0.24 * v];
    else if (kind < 7) [x, y] = [(u - 0.5) * 3.6, 0.1 + 1.5 * v];
    else [x, y] = [(u - 0.5) * 10, 0.15 + 4.6 * v * v];
    store(threads, i, follow(field, x, y, INLET - u * v, 1, POINTS, i + 1));
  }
  return threads;
}

// where the pointer hits the car, or the plane through its middle
export function meet(field: Field, eye: readonly number[], way: readonly number[]): [number, number, number] {
  const end = Math.abs(way[0]) > 1e-3 ? -eye[0] / way[0] : 12;
  const ground = way[1] < -1e-3 ? (0.06 - eye[1]) / way[1] : Infinity;
  const last = clamp(Math.min(end, ground), 0.5, 40);
  const place = (t: number): [number, number, number] => [eye[0] + way[0] * t, eye[1] + way[1] * t, eye[2] + way[2] * t];
  for (let t = Math.max(0, last - 6); t < last; t += 0.04) {
    if (isCar(field, ...place(t))) return place(t - 0.12);
  }
  return place(last);
}

// traced both ways from one point
export function plumeThrough(field: Field, count: number, [x, y, z]: readonly number[]): Threads {
  const threads = empty(count);
  for (let i = 0; i < count; i++) {
    const round = i * 2.39996;
    const out = 0.085 * Math.sqrt((i + 0.5) / count);
    const [px, py] = [x + Math.cos(round) * out, Math.max(0.03, y + Math.sin(round) * out)];
    const back = follow(field, px, py, z, -1, Math.ceil((INLET - z) / STEP), i + 1);
    const many = back.length / 6;
    const points: number[] = [];
    const whole = many > 0 ? back[(many - 1) * 6 + 3] : 0;
    for (let n = many - 1; n > 0; n--) {
      points.push(...back.slice(n * 6, n * 6 + 3), whole - back[n * 6 + 3], back[n * 6 + 4], back[n * 6 + 5]);
    }
    const on = follow(field, px, py, z, 1, Math.max(2, POINTS - many), i + 1);
    for (let n = 0; n < on.length; n += 6) {
      points.push(on[n], on[n + 1], on[n + 2], whole + on[n + 3], on[n + 4], on[n + 5]);
    }
    store(threads, i, points.slice(0, POINTS * 6));
  }
  return threads;
}

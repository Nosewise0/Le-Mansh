// Simulates the air round a car (lattice Boltzmann, D3Q19) into public/air.
// Run shape.py first, then:
//   node scripts/air/air.mjs <path to Edge or Chrome> <folder with .tri files> <car id> [...]
// 5 cm cells: fine for smoke, useless for measuring.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { flow } from "./flow.mjs";

// x with the wind, y from the middle to one side, z up
const CELL = 0.05;
const [NX, NY, NZ] = [252, 58, 67];
const FRONT = 5.2;
const N = NX * NY * NZ;
const WIND = 0.08;
const STEPS = Number(process.env.STEPS ?? 8000);
const KEEP_FROM = Math.floor(STEPS * 0.45);
const KEEP_EVERY = 5;

// first cell and size of what is kept
const KEPT = { from: [34, 0, 0], size: [192, 41, 46] };

const at = (x, y, z) => x + NX * (y + NY * z);
const NEAR = [-1, 0, 1].flatMap((z) =>
  [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y, z])),
).filter((c) => Math.abs(c[0]) + Math.abs(c[1]) + Math.abs(c[2]) < 3);

await main();

async function main() {
  const [browser, folder, ...cars] = process.argv.slice(2);
  const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
  mkdirSync(join(root, "public/air"), { recursive: true });
  const page = await open(browser);
  for (const car of cars) {
    const started = Date.now();
    const solid = fill(readFileSync(join(folder, `${car}.tri`)));
    const sums = await simulate(page, solid);
    const file = keep(solid, sums);
    writeFileSync(join(root, "public/air", `${car}.bin`), file);
    console.log(car, `${file.length >> 10} KB`, `${((Date.now() - started) / 1000).toFixed()} s`);
  }
  await page.close();
  writeFileSync(
    join(root, "src/content/air.json"),
    JSON.stringify({ cell: CELL, size: KEPT.size, front: +(FRONT - KEPT.from[0] * CELL).toFixed(3) }) + "\n",
  );
}

// its skin, and everything the air can't reach
function fill(buffer) {
  const points = new Float32Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length));
  const solid = new Uint8Array(N);
  for (let i = 0; i < points.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => points.subarray(i + k, i + k + 3));
    const long = Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
    const n = Math.max(1, Math.ceil((long / CELL) * 2));
    for (let u = 0; u <= n; u++)
      for (let v = 0; v <= n - u; v++) {
        const [s, t] = [u / n, v / n];
        const p = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * s + (c[k] - a[k]) * t);
        const x = Math.floor((FRONT - p[2]) / CELL);
        const y = Math.floor(Math.abs(p[0]) / CELL);
        const z = Math.max(0, Math.floor(p[1] / CELL));
        if (x > 0 && x < NX && y < NY && z < NZ) solid[at(x, y, z)] = 1;
      }
  }
  const reached = new Uint8Array(N);
  const open = [at(0, 0, NZ - 1)];
  reached[open[0]] = 1;
  while (open.length) {
    const i = open.pop();
    const [x, y, z] = [i % NX, Math.floor(i / NX) % NY, Math.floor(i / NX / NY)];
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const [a, b, c] = [x + dx, y + dy, z + dz];
      if (a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ) continue;
      const j = at(a, b, c);
      if (!reached[j] && !solid[j]) {
        reached[j] = 1;
        open.push(j);
      }
    }
  }
  return reached.map((r) => 1 - r);
}

async function simulate(page, solid) {
  const box = { size: [NX, NY, NZ], wind: WIND, steps: STEPS, keepFrom: KEEP_FROM, keepEvery: KEEP_EVERY };
  const car = Buffer.from(solid).toString("base64");
  const sums = await page.run(`(${flow})(${JSON.stringify(box)}, "${car}")`);
  return new Float32Array(Uint8Array.from(Buffer.from(sums, "base64")).buffer);
}

async function open(browser) {
  const profile = mkdtempSync(join(tmpdir(), "air-"));
  const port = 9391;
  spawn(
    browser,
    ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"],
    { stdio: "ignore" },
  );
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(500);
    const list = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => []);
    target = list.find(({ type }) => type === "page");
  }
  if (!target) throw new Error("The browser did not start.");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => (socket.onopen = done));
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Runtime.consoleAPICalled") console.log(" ", message.params.args.map((a) => a.value).join(" "));
    waiting.get(message.id)?.(message.result);
    waiting.delete(message.id);
  };
  let last = 0;
  const send = (method, params = {}) =>
    new Promise((done) => {
      waiting.set(++last, done);
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  await send("Runtime.enable");
  return {
    async run(expression) {
      const answer = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description);
      return answer.result.value;
    },
    async close() {
      socket.close();
      // Browser.close only works on the browser's own socket
      const { webSocketDebuggerUrl } = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json());
      const line = new WebSocket(webSocketDebuggerUrl);
      await new Promise((done) => {
        line.onopen = () => line.send(JSON.stringify({ id: 1, method: "Browser.close" }));
        line.onclose = line.onerror = done;
      });
      await sleep(1500);
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
      } catch {
        console.warn("Left behind:", profile);
      }
    },
  };
}

// 5 bytes per cell: with, aside, up, pressure, unrest (255 = car)
function keep(solid, sums) {
  const { from, size } = KEPT;
  const count = Math.ceil((STEPS - Math.ceil(KEEP_FROM / KEEP_EVERY) * KEEP_EVERY) / KEEP_EVERY);
  const [w, d, h] = size;
  const n = w * d * h;
  const full = new Float32Array(n * 5);
  const known = new Uint8Array(n);
  let rest = 0;
  for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) rest += sums[3 * N + at(6, y, z)] / count / (NY * NZ);
  for (let z = 0; z < h; z++)
    for (let y = 0; y < d; y++)
      for (let x = 0; x < w; x++) {
        const o = x + w * (y + d * z);
        const i = at(x + from[0], y + from[1], z + from[2]);
        if (solid[i]) continue;
        known[o] = 1;
        const u = [0, 1, 2].map((k) => sums[k * N + i] / count);
        for (let k = 0; k < 3; k++) full[k * n + o] = u[k] / WIND;
        full[3 * n + o] = (sums[3 * N + i] / count - rest) / 3 / (0.5 * WIND * WIND);
        full[4 * n + o] = Math.sqrt(Math.max(0, sums[4 * N + i] / count - u[0] ** 2 - u[1] ** 2 - u[2] ** 2)) / WIND;
      }
  // extend the pressure into the car, its skin reads it
  const filled = known.slice();
  for (let round = 0; round < 5; round++) {
    const before = filled.slice();
    for (let z = 0; z < h; z++)
      for (let y = 0; y < d; y++)
        for (let x = 0; x < w; x++) {
          const o = x + w * (y + d * z);
          if (before[o]) continue;
          let [total, many] = [0, 0];
          for (const [dx, dy, dz] of NEAR) {
            const [a, b, c] = [x + dx, y + dy, z + dz];
            if (a < 0 || b < 0 || c < 0 || a >= w || b >= d || c >= h) continue;
            const j = a + w * (b + d * c);
            if (!before[j]) continue;
            total += full[3 * n + j];
            many++;
          }
          if (!many) continue;
          full[3 * n + o] = total / many;
          filled[o] = 1;
        }
  }
  const bytes = new Uint8Array(n * 5);
  const whole = (v, low, high) => Math.round(Math.min(high, Math.max(low, v)));
  let [least, most] = [0, 0];
  for (let o = 0; o < n; o++) {
    for (let k = 0; k < 3; k++) bytes[k * n + o] = whole(full[k * n + o] * 64 + 128, 0, 255);
    bytes[3 * n + o] = whole(full[3 * n + o] * 64 + 160, 0, 255);
    bytes[4 * n + o] = known[o] ? whole(full[4 * n + o] * 250, 0, 250) : 255;
    if (known[o]) [least, most] = [Math.min(least, full[3 * n + o]), Math.max(most, full[3 * n + o])];
  }
  console.log("  pressure from", least.toFixed(2), "to", most.toFixed(2));
  if (!(most < 3 && least > -8)) throw new Error("The simulation blew up.");
  // delta coding, packs much better
  for (let o = bytes.length - 1; o > 0; o--) bytes[o] -= bytes[o - 1];
  return gzipSync(bytes, { level: 9 });
}

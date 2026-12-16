import { CAR_LINE, LOGO_BOX, NAME_OUTLINES } from "@/content/logo";
import { CAR_OUTLINE, type Point } from "@/lib/logo";
import { Spring } from "@/lib/spring";
import type { FromFilm, Layout, ToFilm } from "./messages";

// Runs in a worker, so it stays smooth while the page builds the 3D.

// seconds
const SPIN = 0.9;
const RISE = 0.8;
const SETTLE = 1.1;
// rad/s
const TURN = 7;
const PITCH = 0.42;
const HURRY = 5;
const FILL_RATE = 2.2;
const HOLD = 0.15;
// keeps creeping when there is no news
const CREEP_TO = 0.95;
const CREEP = 0.07;

const [BOX_X, BOX_Y, BOX_W, BOX_H] = LOGO_BOX;
const MID_X = BOX_X + BOX_W / 2;
const MID_Y = BOX_Y + BOX_H / 2;
const GROUND = 212;
const HALF_WIDTH = 125;
const LENS = 1400;
const WHEELS = [176, 544];
const WHEEL_Y = 178;
const WHEEL_R = 34;
const NAME_X = NAME_OUTLINES.flat().map(([x]) => x);
const NAME_LEFT = Math.min(...NAME_X);
const NAME_RIGHT = Math.max(...NAME_X);

const post = (message: FromFilm) => self.postMessage(message);
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const softOut = (t: number) => 1 - (1 - t) ** 3;
const smooth = (t: number) => t * t * (3 - 2 * t);

let canvas: OffscreenCanvas;
let ctx: OffscreenCanvasRenderingContext2D;
let layout: Layout;
let load = 0;
let pace = 1;

let last = 0;
let clock = 0;
let filled = 0;
let held = 0;
const drive = new Spring(0, 1, 85, 0.8);

const pose = { yaw: 0, pitch: 0, rise: 1, x: 0, y: 0, scale: 1, lean: 0 };

function project(x: number, y: number, z: number, yaw = pose.yaw): Point {
  const across = x - MID_X;
  const up = (GROUND - y) * pose.rise;
  const sideways = across * Math.cos(yaw) + z * Math.sin(yaw);
  const away = z * Math.cos(yaw) - across * Math.sin(yaw);
  const height = up * Math.cos(pose.pitch) + away * Math.sin(pose.pitch);
  const depth = LENS / (LENS + away * Math.cos(pose.pitch) - up * Math.sin(pose.pitch));
  const px = sideways * depth * pose.scale;
  const py = (GROUND - MID_Y - height * depth) * pose.scale;
  const cos = Math.cos(pose.lean);
  const sin = Math.sin(pose.lean);
  return [pose.x + px * cos - py * sin, pose.y + px * sin + py * cos];
}

function trace(points: readonly Point[], close = false) {
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
}

function stroke(color: string, alpha: number, width = 1.25) {
  if (alpha <= 0.004) return;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawLine(length: number, turnSpeed: number, alpha: number) {
  for (let ghost = 7; ghost >= 0; ghost--) {
    const yaw = pose.yaw - ghost * turnSpeed * 0.02;
    const half = (BOX_W / 2 - 12) * length;
    ctx.beginPath();
    trace([project(MID_X - half, GROUND, 0, yaw), project(MID_X + half, GROUND, 0, yaw)]);
    stroke("#fff", alpha * (ghost ? 0.3 * (1 - ghost / 8) : 1), ghost ? 1 : 2);
  }
}

function drawWire(depth: number, alpha: number) {
  const wide = (y: number) => HALF_WIDTH * depth * mix(0.7, 1, clamp((y - 60) / 55));
  ctx.beginPath();
  for (let i = -4; i <= 4; i++) {
    trace(CAR_LINE.map(([x, y]) => project(x, y, (i / 4) * wide(y))));
  }
  for (const side of [-1, 1]) {
    trace([project(88, GROUND, side * wide(GROUND)), project(643, GROUND - 12, side * wide(GROUND))]);
  }
  stroke("#fff", alpha * 0.55);

  ctx.beginPath();
  CAR_LINE.forEach(([x, y], i) => {
    if (i % 5 === 0) trace([project(x, y, -wide(y)), project(x, y, wide(y))]);
  });
  stroke("#1b6ad3", alpha * 0.95);

  ctx.beginPath();
  for (const side of [-1, 1]) {
    for (const hub of WHEELS) {
      const rim = Array.from({ length: 25 }, (_, i) => {
        const angle = (i / 24) * Math.PI * 2;
        return project(
          hub + Math.cos(angle) * WHEEL_R,
          WHEEL_Y + Math.sin(angle) * WHEEL_R,
          side * wide(WHEEL_Y),
        );
      });
      trace(rim, true);
    }
  }
  stroke("#fff", alpha * 0.8);
}

function drawLogo(alpha: number, fill: number) {
  if (alpha <= 0) return;
  const flat = (loop: readonly Point[]) => loop.map(([x, y]) => project(x, y, 0));
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  trace(flat(CAR_OUTLINE), true);
  ctx.fill();

  const name = () => {
    ctx.beginPath();
    for (const loop of NAME_OUTLINES) trace(flat(loop), true);
    ctx.fill();
  };
  if (fill >= 1) {
    name();
  } else {
    ctx.globalAlpha = alpha * 0.2;
    name();
    const edge = mix(NAME_LEFT - 14, NAME_RIGHT + 14, fill);
    ctx.save();
    ctx.beginPath();
    trace(
      flat([
        [NAME_LEFT - 40, BOX_Y],
        [edge + 20, BOX_Y],
        [edge - 14, BOX_Y + BOX_H],
        [NAME_LEFT - 40, BOX_Y + BOX_H],
      ]),
      true,
    );
    ctx.clip();
    ctx.globalAlpha = alpha;
    name();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 0.05) * pace;
  last = now;
  clock += dt;

  const spin = clamp(clock / SPIN);
  const rise = clamp((clock - SPIN) / RISE);
  const settle = clamp((clock - SPIN - RISE) / SETTLE);
  const flat = softOut(settle);

  if (settle === 1) {
    if (filled < load) filled = Math.min(load, filled + FILL_RATE * dt);
    else if (filled < CREEP_TO) filled += (CREEP_TO - filled) * CREEP * dt;
    if (filled >= 1) held += dt;
  }
  if (held > HOLD) drive.move(dt);
  const parked = drive.settled(0.002);
  if (parked) drive.stop();

  // worked out from the end, so it always stops side on
  const turnLeft =
    TURN * ((SPIN * (1 - spin * spin)) / 2 + RISE * (1 - rise) + (SETTLE / 3) * (1 - flat));
  pose.yaw = -turnLeft;
  pose.pitch = PITCH * (1 - flat);
  pose.rise = smooth(rise);

  const { width, height, logo } = layout;
  const small = Math.min(width * 0.6, 280) / BOX_W;
  const t = drive.value;
  pose.x = mix(width / 2, logo.x + logo.width / 2, t);
  pose.y = mix(height / 2, logo.y + logo.height / 2, t);
  pose.scale = mix(small, logo.width / BOX_W, t);
  pose.lean = -drive.speed * 0.035;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / width, canvas.height / height);
  if (rise < 1) drawLine(softOut(spin), TURN * spin, 1 - rise);
  if (rise > 0 && settle < 1) drawWire(smooth(rise) * (1 - flat), smooth(rise) * (1 - settle ** 3));
  drawLogo(smooth(clamp((settle - 0.35) / 0.65)), filled);

  if (parked) post("parked");
  else requestAnimationFrame(frame);
}

function resize() {
  const width = Math.round(layout.width * layout.pixelRatio);
  const height = Math.round(layout.height * layout.pixelRatio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

self.onmessage = ({ data }: MessageEvent<ToFilm>) => {
  switch (data.type) {
    case "start":
      canvas = data.canvas;
      layout = data.layout;
      ctx = canvas.getContext("2d")!;
      ctx.lineJoin = "round";
      resize();
      last = performance.now();
      requestAnimationFrame(frame);
      break;
    case "layout":
      layout = data.layout;
      resize();
      break;
    case "load":
      load = Math.max(load, data.value);
      break;
    case "hurry":
      pace = HURRY;
  }
};

import {
  Data3DTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  LinearFilter,
  PerspectiveCamera,
  PMREMGenerator,
  RedFormat,
  Scene,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from "three";
import air from "@/content/air.json";
import { TUNNEL } from "@/content/tunnel";
import { tunnel } from "@/store/tunnel";
import { loadCar, type CarModel } from "../../cars/models";
import type { Build } from "../../view";
import { surroundings } from "../showroom/building";
import { POINTS, WIND, type Threads } from "./air";
import type { FromAir, ToAir } from "./air.worker";
import { dress, reflect, type Show } from "./dress";
import { bigFigure, room } from "./room";
import { shared, smoke, type Smoke } from "./smoke";

// On a change: wipe the old car, show only its smoke, then paint the next one in.

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (delta: number, speed: number) => 1 - Math.exp(-delta * speed);
const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

const NOSE = 3.1;
const TAIL = -3.1;
const NOWHERE = 99;
// seconds
const UNSEEN = 1.5;
const FRONT = 1.7;
const GLIDE = 2.4;

// radians
type Pose = { round: number; up: number; near: number };
const POSES: readonly Pose[] = [
  { round: -0.36, up: 0.13, near: 1 },
  { round: -0.06, up: 0.1, near: 1 },
  { round: 0.3, up: 0.11, near: 1 },
  { round: 0.55, up: 0.12, near: 1 },
  // from behind, for the wing
  { round: -0.55, up: 0.15, near: 1.03 },
  { round: 0.95, up: 0.15, near: 1.05 },
];
const ENTRANCE: Pose = { round: 1.42, up: 0.1, near: 1.15 };

type Stand = {
  car: Group;
  model: CarModel;
  under: CarModel;
  show: Show;
  follow(): void;
  figure: ReturnType<typeof bigFigure>;
  smoke?: Smoke;
};

type Blown = Extract<FromAir, { type: "air" }>;

export async function windTunnel(): Promise<Build> {
  const strong = window.matchMedia("(pointer: fine)").matches;
  const level = strong ? "full" : "light";
  const worker = new Worker(new URL("./air.worker.ts", import.meta.url), { type: "module" });
  const ask = (message: ToAir) => worker.postMessage(message);

  const blown = new Map<string, Blown>();
  const traced = new Promise<void>((done) => {
    let left = TUNNEL.length;
    worker.onmessage = ({ data }: MessageEvent<FromAir>) => {
      if (data.type === "air") blown.set(data.car, data);
      if (data.type === "failed") console.error(`The air round ${data.car} could not be loaded.`, data.reason);
      if (--left === 0) done();
    };
    // no worker means no smoke, but the cars still work
    worker.onerror = (event) => {
      console.error("The smoke could not be traced.", event.message);
      done();
    };
  });
  for (const { id } of TUNNEL) ask({ type: "load", car: id, threads: strong ? 440 : 280 });
  const [models] = await Promise.all([
    Promise.all(TUNNEL.map(({ id }) => Promise.all([loadCar(id, level), loadCar(id, level)]))),
    traced,
  ]);

  return function* ({ ground }) {
    const scene = new Scene();
    scene.background = ground;
    const camera = new PerspectiveCamera(34, 1, 0.3, 90);
    const key = new DirectionalLight(0xdfeaff, 1.2);
    key.position.set(7, 9, 3);
    const back = new DirectionalLight(0x6ea0ff, 2.4);
    back.position.set(-6, 4, -7);
    scene.add(new HemisphereLight(0x8fb4ff, 0x050a14, 0.55), key, back);
    const around = surroundings();
    let litBy: Texture | undefined;
    yield;
    const hall = room();
    scene.add(hall.group);
    yield;

    const stands: Stand[] = [];
    const undress: (() => void)[] = [];
    const skins: Data3DTexture[] = [];
    for (const [i, { id, big }] of TUNNEL.entries()) {
      const [model, under] = models[i];
      const found = blown.get(id);
      const [w, d, h] = air.size;
      // 160 = no pressure
      const skin = new Data3DTexture((found?.pressure ?? new Uint8Array(w * d * h).fill(160)) as Uint8Array<ArrayBuffer>, w, d, h);
      skin.format = RedFormat;
      skin.unpackAlignment = 1;
      skin.minFilter = skin.magFilter = LinearFilter;
      skin.needsUpdate = true;
      skins.push(skin);
      const show: Show = {
        lit: { value: NOWHERE },
        wiped: { value: NOWHERE },
        pressure: { value: 0 },
        air: { value: skin },
      };
      const car = new Group();
      car.add(model.object, reflect(under));
      const { follow, dispose } = dress([model, under], show);
      undress.push(dispose);
      const figure = bigFigure(big);
      scene.add(car, figure.mesh);
      yield;
      const stand: Stand = { car, model, under, show, follow, figure };
      if (found) {
        stand.smoke = smoke(found.threads);
        scene.add(stand.smoke.mesh);
      }
      stands.push(stand);
      yield;
    }

    const PLUME = strong ? 34 : 24;
    const nothing = (): Threads => ({
      count: PLUME,
      places: new Float32Array(PLUME * POINTS * 4).fill(-50),
      looks: new Uint8Array(PLUME * POINTS * 4),
    });
    const plume = smoke(nothing(), true);
    scene.add(plume.mesh);

    // plume

    let asked = false;
    let plumeOf = -1;
    worker.onmessage = ({ data }: MessageEvent<FromAir>) => {
      if (data.type !== "plume") return;
      asked = false;
      plumeOf = TUNNEL.findIndex(({ id }) => id === data.car);
      plume.set(data.threads);
    };
    const hand = { x: 0, y: 0, held: false };
    const sight = new Vector3();
    let time = 0;

    function steer(delta: number) {
      const { pointer } = tunnel;
      const { id } = TUNNEL[current];
      const own = plumeOf === current;
      const amount = plume.uniforms.amount;
      amount.value = mix(amount.value, own && clock > 0.6 ? 1 : 0, ease(delta, own ? 4 : 12));
      if (pointer) {
        const step = hand.held ? ease(delta, 14) : 1;
        hand.x = mix(hand.x, pointer.x, step);
        hand.y = mix(hand.y, pointer.y, step);
      }
      hand.held = pointer !== null;
      if (asked || !stands[current].smoke) return;
      asked = true;
      if (pointer) {
        sight.set(hand.x, hand.y, 0.5).unproject(camera).sub(camera.position).normalize();
        ask({ type: "plume", car: id, threads: PLUME, eye: camera.position.toArray(), way: sight.toArray() });
      } else {
        // idle: wander around the nose
        const at = [0.45 * Math.sin(time * 0.31), 0.66 + 0.16 * Math.sin(time * 0.47), 3.4];
        ask({ type: "plume", car: id, threads: PLUME, at });
      }
    }

    // show

    let current = 0;
    // seconds on this car, starts when seen
    let clock = 0;
    let pressed = 0;
    let spun = 0;
    let driven = 0;

    function play(delta: number) {
      const still = delta === 0;
      if (tunnel.here !== current) {
        Object.assign(left, now);
        current = tunnel.here;
        clock = 0;
      }
      if (still) clock = NOWHERE;
      else if (tunnel.seen) clock += delta;
      pressed = still ? Number(tunnel.pressure) : mix(pressed, Number(tunnel.pressure), ease(delta, 5));
      if (Math.abs(pressed - Number(tunnel.pressure)) < 0.002) pressed = Number(tunnel.pressure);

      const run = (clock - UNSEEN) / FRONT;
      const front = mix(NOSE, TAIL, Math.min(1, run));
      const running = run > 0 && run < 1;
      hall.uniforms.glow.value = running ? Math.min(1, run * 8, (1 - run) * 6) : 0;
      hall.uniforms.front.value = shared.front.value = running ? front : NOWHERE;

      stands.forEach(({ car, show, figure, smoke, follow, model, under }, i) => {
        const mine = i === current;
        const { lit, wiped } = show;
        if (mine && run > 0) {
          wiped.value = NOWHERE;
          lit.value = run < 1 ? front : -NOWHERE;
        } else if (lit.value !== NOWHERE) {
          wiped.value = still ? TAIL : Math.min(wiped.value, NOSE) - delta * 11;
          if (wiped.value <= TAIL) lit.value = wiped.value = NOWHERE;
        }
        car.visible = lit.value !== NOWHERE;
        show.pressure.value = pressed;
        if (car.visible) {
          follow();
          model.roll(driven, 0);
          under.roll(driven, 0);
        }
        const { amount } = figure.uniforms;
        amount.value = still ? Number(mine) : mix(amount.value, mine && run > 0.25 ? 1 : 0, ease(delta, mine ? 2.5 : 7));
        figure.mesh.visible = amount.value > 0.003;
        if (smoke) {
          const { amount } = smoke.uniforms;
          amount.value = still ? Number(mine) : mix(amount.value, mine && clock > 0.35 ? 1 : 0, ease(delta, 4));
          smoke.mesh.visible = amount.value > 0.003;
        }
      });
    }

    // camera

    let width = 1;
    let height = 1;
    let tall = false;
    let far = 9;
    const now: Pose = { ...ENTRANCE };
    const left: Pose = { ...ENTRANCE };

    function aim() {
      const to = POSES[current];
      const first = left.round === ENTRANCE.round;
      const t = smooth((clock - (first ? 1.2 : 0.1)) / (first ? GLIDE * 1.4 : GLIDE));
      now.round = mix(left.round, to.round, t);
      now.up = mix(left.up, to.up, t);
      now.near = mix(left.near, to.near, t);
      const round = now.round + Math.sin(time * 0.23) * 0.035;
      const away = far * now.near;
      camera.position.set(
        Math.cos(round) * Math.cos(now.up) * away,
        0.62 + Math.sin(now.up) * away,
        Math.sin(round) * Math.cos(now.up) * away,
      );
      camera.lookAt(0, 0.62, 0);
      // leave room for the text
      const down = tall ? -(tunnel.words / 2 - 0.04) : 0.12;
      camera.setViewOffset(width, height, tall ? 0 : -0.035 * width, -down * height, width, height);
      camera.updateMatrixWorld();
    }

    let renderer: WebGLRenderer;
    return {
      scene,
      camera,
      prepare(stageRenderer) {
        renderer = stageRenderer;
        const maker = new PMREMGenerator(renderer);
        litBy = maker.fromEquirectangular(around).texture;
        maker.dispose();
        around.dispose();
        scene.environment = litBy;
        scene.environmentIntensity = 1.5;
      },
      update({ delta }) {
        time += delta;
        shared.now.value = delta === 0 ? 1.1 : time;
        driven += delta * WIND;
        spun += delta * 2.6;
        hall.uniforms.turned.value = spun;
        play(delta);
        aim();
        steer(delta || 1);
        const ratio = renderer.getPixelRatio();
        shared.pane.value.set(width * ratio, height * ratio);
        shared.thick.value = Math.max(1, 1.5 * ratio * Math.min(1.5, height / 850));
      },
      resize(paneWidth, paneHeight) {
        width = paneWidth;
        height = paneHeight;
        tall = width < height;
        camera.aspect = width / height;
        camera.fov = tall ? 40 : 34;
        const up = Math.tan((camera.fov * Math.PI) / 360);
        far = Math.max(tall ? 0 : 7.6, (tall ? 5.5 : 9.6) / (2 * up * camera.aspect));
        stands.forEach(({ figure }, i) => {
          const high = tall ? Math.min(2.6, 6.2 / figure.shape) : 2.35;
          const { round } = POSES[i];
          const behind = 3.3;
          figure.mesh.rotation.y = Math.PI / 2 - round * 0.55;
          figure.mesh.position.set(-Math.cos(round) * behind, 0, -Math.sin(round) * behind - (tall ? 0 : 0.55));
          figure.mesh.scale.set(high * figure.shape, high, 1);
          figure.uniforms.lifted.value = 1.4 / high;
        });
      },
      dispose() {
        worker.terminate();
        litBy?.dispose();
        for (const skin of skins) skin.dispose();
        for (const take of undress) take();
        for (const { figure, smoke } of stands) {
          figure.picture.dispose();
          figure.mesh.geometry.dispose();
          figure.mesh.material.dispose();
          smoke?.dispose();
        }
        plume.dispose();
        for (const part of hall.group.children as (typeof stands)[0]["figure"]["mesh"][]) {
          part.geometry.dispose();
          part.material.dispose();
        }
      },
    };
  };
}

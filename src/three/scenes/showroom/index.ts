import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  PMREMGenerator,
  Points,
  Scene,
  Texture,
  Vector3,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from "three";
import { CARS, type CarId } from "@/content/cars";
import { carAt, placeOf, STOPS } from "@/content/tour";
import { REDUCED_MOTION } from "@/lib/capabilities";
import { goalStop } from "@/lib/tour-scroll";
import { getShowroom, look, resetLook, setDoor, setShowroom } from "@/store/showroom";
import { onCoatChange } from "../../cars/coat";
import { hasModel, loadCar, type CarModel } from "../../cars/models";
import type { Build } from "../../view";
import { bayWalls } from "./bays";
import { bladeWall } from "./blades";
import { frame, sky, surroundings, wings } from "./building";
import { closeUp } from "./close-up";
import { forecourt } from "./forecourt";
import { hall } from "./hall";
import { lineUp } from "./line-up";
import { END, lightAt, walked } from "./opening";
import { bayOf, HALF, roofAt, UNMIRRORED } from "./plan";
import { smoke } from "./smoke";
import { poseAt, posesFor, type Pose } from "./walk";

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const limit = (value: number, most: number) => Math.min(most, Math.max(-most, value));
// no delta = jump to the end
const ease = (delta: number, speed: number) => (delta > 0 ? 1 - Math.exp(-delta * speed) : 1);
const isReduced = () => window.matchMedia(REDUCED_MOTION).matches;

const DRAG = 1.4;
const MOST = { outside: 0.42, door: 1.2, car: 0.4 };
const ARRIVAL_MS = 260;
const LANDING = 1.4;

// The page opens on the building, the cars load in one by one.
export const showroom: Build = function* () {
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.1, 320);
  camera.layers.enable(UNMIRRORED);
  const key = new DirectionalLight(0xe8eeff);
  key.position.set(-6, 14, 22);
  const fill = new HemisphereLight(0xaebfe0, 0x14161a);
  scene.add(sky(), wings(), key, fill);
  yield;
  scene.add(frame());
  yield;
  const wall = bladeWall();
  scene.add(wall.mesh);
  yield;
  const ground = forecourt();
  scene.add(ground.mesh);
  yield;
  const room = hall();
  scene.add(room.group);
  yield;
  const bays = bayWalls();
  scene.add(bays.group);
  yield;
  const near = closeUp();
  const cars = lineUp(bays.glows, bays.stripes, near.where);
  const tyres = smoke();
  const glow = new DirectionalLight(0x000000, 1);
  scene.add(cars.group, tyres.points, glow, glow.target);
  const around = surroundings();
  yield;

  let disposed = false;
  let renderer: WebGLRenderer;
  let litBy: Texture | undefined;
  // only redraw the mirror when something moved
  let changed = true;
  let rested = false;
  const stopCoats = onCoatChange(() => (changed = true));

  // clock

  // seconds since the click
  let t = isReduced() ? END : 0;
  // 1 opening, -1 closing
  let running = 0;
  let here = 0;
  let expected = CARS.length;

  const settle = () => {
    const phase = here < expected ? "arriving" : t > 0 ? "inside" : "ready";
    setShowroom({ phase, here, total: expected });
  };
  const finish = () => {
    t = running > 0 ? END : 0;
    running = 0;
    changed = true;
    settle();
  };
  const run = (way: 1 | -1) => {
    running = way;
    resetLook();
    setShowroom({ over: false, around: null, hurry: false, phase: way > 0 ? "opening" : "closing" });
    if (isReduced()) finish();
  };
  setDoor({
    open(at) {
      if (getShowroom().phase !== "ready") return;
      const x = at ? onWall(at) : 0;
      if (x === null) return;
      wall.uniforms.click.value = limit(x, HALF - 2);
      run(1);
    },
    close() {
      if (getShowroom().phase === "inside") run(-1);
    },
    land() {
      if (getShowroom().phase === "arriving") return false;
      running = 1;
      finish();
      return true;
    },
  });

  // arrivals

  type Loaded = { id: CarId; model: CarModel };
  const waiting: Loaded[] = [];
  const details: Loaded[] = [];
  const asked = new Set<CarId>();
  let arrival: Generator<void> | null = null;

  function fetchCars() {
    const coming = CARS.filter(({ id }) => hasModel(id));
    expected = coming.length;
    settle();
    for (const { id } of coming) {
      loadCar(id, "light").then(
        (model) => {
          if (!disposed) waiting.push({ id, model });
        },
        (error) => {
          console.error(`The model of ${id} could not be loaded.`, error);
          if (disposed) return;
          expected--;
          settle();
        },
      );
    }
  }

  function* unpack(part: Object3D): Generator<void> {
    const pictures = new Set<Texture>();
    part.traverse((piece) => {
      if (!("material" in piece)) return;
      for (const value of Object.values(piece.material as Material)) {
        if (value instanceof Texture) pictures.add(value);
      }
    });
    let compiled = false;
    void renderer.compileAsync(part, camera, scene).finally(() => (compiled = true));
    while (!compiled) yield;
    for (const picture of pictures) {
      renderer.initTexture(picture);
      yield;
    }
  }

  function* bringIn({ id, model }: Loaded): Generator<void> {
    yield* unpack(cars.add(id, model));
    cars.arrive(id, isReduced());
    here++;
    changed = true;
    settle();
    const next = performance.now() + (isReduced() ? 0 : ARRIVAL_MS);
    while (performance.now() < next) yield;
  }

  function* bringDetail({ id, model }: Loaded): Generator<void> {
    yield* unpack(cars.addDetail(id, model));
    ready.add(id);
  }
  const ready = new Set<CarId>();

  function wantDetail(id: CarId) {
    if (asked.has(id) || !window.matchMedia("(pointer: fine)").matches) return;
    asked.add(id);
    loadCar(id, "full").then(
      (model) => {
        if (!disposed) details.push({ id, model });
      },
      (error) => console.warn(`The full model of ${id} could not be loaded.`, error),
    );
  }

  // camera

  let width = 1;
  let height = 1;
  let out = 32;
  let eyeHeight = 1.25;
  let sink = 0;
  let upOutside = 0.36;
  let poses = posesFor(false, 1);
  const pose: Pose = { eye: new Vector3(), target: new Vector3(), up: 0, right: 0, down: 0 };
  let turnX = 0;
  let turnY = 0;
  let s = 0;
  let way = 1;
  let nearest = 0;
  const ahead = new Vector3();
  const ray = new Vector3();
  const lastView = camera.projectionMatrix.clone();
  const lastPlace = camera.matrixWorld.clone();

  function onWall({ x, y }: { x: number; y: number }) {
    ray.set(x, y, 0.5).unproject(camera).sub(camera.position);
    if (ray.z >= 0) return null;
    ray.multiplyScalar(-camera.position.z / ray.z).add(camera.position);
    return Math.abs(ray.x) < HALF && ray.y > 0 && ray.y < roofAt(ray.x) ? ray.x : null;
  }

  function aim(delta: number) {
    const inside = walked(t);
    const most = inside < 0.5 ? MOST.outside : carAt(nearest) ? MOST.car : MOST.door;
    look.dragX = limit(look.dragX, most / DRAG);
    look.dragY = limit(look.dragY, 0.5);
    turnX += (look.dragX - turnX) * ease(delta, 7);
    turnY += (look.dragY - turnY) * ease(delta, 7);

    const round = -turnX * DRAG * (1 - inside);
    const pivot = 4;
    const reach = out - pivot;
    camera.position.set(
      Math.sin(round) * reach,
      Math.max(0.5, eyeHeight + turnY * 6),
      pivot + Math.cos(round) * reach,
    );
    ahead.set(-Math.sin(round), 0, -Math.cos(round)).multiplyScalar(10).add(camera.position);

    if (inside > 0) {
      poseAt(poses, s, pose);
      camera.position.lerp(pose.eye, inside);
      ahead.lerp(pose.target, inside);
      const free = inside * (1 - near.close);
      ahead.sub(camera.position).applyAxisAngle(camera.up, turnX * DRAG * free);
      ahead.y += turnY * 7 * free;
      ahead.add(camera.position);
      near.aim(s, pose, camera.position, ahead);
      look.drop = delta > 0 ? Math.max(0, look.drop - delta / LANDING) : 0;
      camera.position.y += 6 * look.drop ** 3;
    }
    camera.lookAt(ahead);

    camera.fov = (Math.atan(mix(upOutside, pose.up, inside)) * 360) / Math.PI;
    // shift the picture instead of tilting, so verticals stay straight
    const right = pose.right * inside;
    const down = mix(sink, pose.down, inside);
    camera.setViewOffset(width, height, -right * width, -down * height, width, height);
    camera.updateMatrixWorld();
  }

  function walk(progress: number) {
    const { around } = getShowroom();
    const theirs = around ? placeOf(around) + 1 : 0;
    if (around && goalStop() !== theirs && Math.abs(s - theirs) > 0.5) setShowroom({ around: null });
    const before = s;
    s = progress * (STOPS - 1);
    if (isReduced()) s = Math.round(s);
    if (s === before) return;
    way = s > before ? 1 : -1;
    const stop = Math.round(s);
    if (stop === nearest) return;
    nearest = stop;
    resetLook();
  }

  function lean(delta: number) {
    const { hover, lean } = wall.uniforms;
    const at = getShowroom().phase === "ready" && look.pointer ? onWall(look.pointer) : null;
    setShowroom({ over: at !== null });
    if (at !== null) hover.value = lean.value > 0.05 ? mix(hover.value, at, ease(delta, 9)) : at;
    lean.value = mix(lean.value, at !== null && delta > 0 ? 1 : 0, ease(delta, 8));
    return lean.value > 0.01;
  }

  // view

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
      fetchCars();
    },
    update({ delta, progress }) {
      walk(progress);
      if (running) {
        t = Math.min(END, Math.max(0, t + delta * running * (running < 0 ? 1.6 : getShowroom().hurry ? 3.5 : 1)));
        changed = true;
        if (t === 0 || t === END) finish();
      }
      if (!arrival && waiting.length > 0) arrival = bringIn(waiting.shift()!);
      if (!arrival && details.length > 0 && !running) arrival = bringDetail(details.shift()!);
      if (arrival?.next().done) arrival = null;
      const beside = t === END ? carAt(nearest) : undefined;
      if (beside && Math.abs(s - nearest) < 0.05) wantDetail(beside);
      cars.show(beside && ready.has(beside) ? beside : undefined);
      if (near.update(s, delta)) changed = true;
      near.stands.forEach(({ out }, place) => room.raise(place, out * out * (3 - 2 * out)));

      aim(delta);
      const leaning = lean(delta);
      if (cars.set(t, delta, camera.position) || leaning) changed = true;
      if (bays.set(s, way, (place) => cars.parked(place, t), delta)) changed = true;
      tyres.set(t);
      tyres.uniforms.scale.value = (height * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));

      const light = lightAt(t);
      const inside = walked(t);
      wall.uniforms.t.value = t;
      wall.uniforms.light.value = light;
      ground.pour.value = light;
      room.group.visible = t > 0.4 || leaning;
      bays.group.visible = room.group.visible;
      room.set(leaning ? Math.max(t, 1.9) : t);
      if (beside) {
        const { side, z } = bayOf(nearest - 1);
        glow.color.copy(bays.glows[nearest - 1]);
        glow.position.set(side * 9, 3, z - 3);
        glow.target.position.set(side * 4, 0.6, z);
      } else glow.color.setScalar(0);
      scene.environmentIntensity = mix(0.85, 0.95, inside);
      key.intensity = mix(1.1, 0.9, inside);
      fill.intensity = mix(0.45, 0.6, inside);
    },
    before() {
      const still = lastView.equals(camera.projectionMatrix) && lastPlace.equals(camera.matrixWorld);
      // every second frame is enough
      rested = !rested;
      if ((still && !changed) || !rested) return;
      changed = false;
      lastView.copy(camera.projectionMatrix);
      lastPlace.copy(camera.matrixWorld);
      ground.mirror(renderer, scene, camera);
    },
    resize(paneWidth, paneHeight) {
      width = paneWidth;
      height = paneHeight;
      const aspect = width / height;
      const tall = aspect < 1;
      camera.aspect = aspect;
      upOutside = tall ? 0.6 : Math.min(0.56, 0.68 / aspect);
      poses = posesFor(tall, height);
      const across = upOutside * aspect;
      out = Math.max(32, tall ? 11.8 / across : 8 + 17.2 / across);
      eyeHeight = tall ? 2.6 : 1.25;
      sink = tall ? -0.03 : 0.1;
      cars.arrange(tall, out);
      tyres.fill(cars.puffs());
      near.resize(width, height);
      ground.resize(width, height);
      changed = true;
      aim(0);
    },
    dispose() {
      disposed = true;
      setDoor(null);
      stopCoats();
      bays.stop();
      bays.dispose();
      cars.dispose();
      ground.target.dispose();
      litBy?.dispose();
      wall.name.dispose();
      // shapes and materials are shared with other sections
      scene.remove(cars.group);
      scene.traverse((part) => {
        if (!(part instanceof Mesh || part instanceof Points)) return;
        part.geometry.dispose();
        part.material.dispose();
      });
    },
  };
};

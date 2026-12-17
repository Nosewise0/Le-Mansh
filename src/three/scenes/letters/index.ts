import RAPIER from "@dimforge/rapier3d-compat";
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from "three";
import { TOUR } from "@/content/tour";
import { drive, headingAt, orderTo, temper, type Driven, type Order } from "@/lib/driver";
import { Spring } from "@/lib/spring";
import { letters as store, setDown } from "@/store/letters";
import { onCoatChange } from "../../cars/coat";
import { flicker, radial } from "../../cars/lamps";
import { loadCar } from "../../cars/models";
import { mirrorPicture } from "../../mirror";
import type { Build } from "../../view";
import { bookCar, type Booked } from "../booking/car";
import { surroundings } from "../showroom/building";
import { UNMIRRORED } from "../showroom/plan";
import { backWall, carTrail, floorLine, hallFloor, lampShaft, LAMPS, parkingSpace } from "./hall";
import { arrange, CAP, letterPaint, makeLetters } from "./type";
import { makeWorld } from "./world";

// metres and seconds
const WIDE = { high: 3.5, away: 14, aim: 0.8, base: 0.52, margin: 1.4, park: 5, deepest: -5 };
// two rows, seen from higher up
const TALL = { high: 10.5, away: 15, aim: 0.6, base: 0.46, margin: 0.5, park: 6, deepest: -6.5 };
const ROWS_APART = 4.6;
const APART = 0.17;
const TAIL = 2.35;
const STEP = 1 / 60;
// with reduced motion the whole scene happens at once
const AT_ONCE = 20 / STEP;

export async function lettersHall(): Promise<Build> {
  const strong = window.matchMedia("(pointer: fine)").matches;
  const [models] = await Promise.all([
    Promise.all(
      TOUR.map(async (id) => {
        try {
          return await Promise.all(strong ? [loadCar(id, "full"), loadCar(id, "light")] : [loadCar(id, "light")]);
        } catch (error) {
          console.error(`The model of ${id} could not be loaded, so it can't be driven.`, error);
          return null;
        }
      }),
    ),
    RAPIER.init(),
  ]);

  return function* () {
    const scene = new Scene();
    scene.background = new Color(0x010204);
    const camera = new PerspectiveCamera(30, 1, 0.5, 120);
    camera.layers.enable(UNMIRRORED);
    const key = new DirectionalLight(0xf3f6ff, 2.1);
    key.position.set(-3.5, 12, 7);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(strong ? 2048 : 1024);
    key.shadow.radius = 5;
    key.shadow.normalBias = 0.03;
    Object.assign(key.shadow.camera, { left: -15, right: 15, top: 11, bottom: -11, near: 1, far: 32 });
    key.shadow.autoUpdate = false;
    scene.add(key, new HemisphereLight(0xdfe8ff, 0x0a0c10, 0.5));
    const around = surroundings();
    let litBy: Texture | undefined;
    yield;

    const lamps = { value: Array.from({ length: LAMPS }, () => new Vector3()) };
    const mirror = mirrorPicture(0.5, 700);
    const floor = hallFloor(lamps, mirror.target.texture, mirror.toPicture);
    const wall = backWall(lamps);
    const trail = carTrail();
    const space = parkingSpace();
    const shafts = lamps.value.map(lampShaft);
    const lines = Array.from({ length: LAMPS + 1 }, () => floorLine(0.1, 2.1));
    scene.add(wall, floor.mesh, floor.shade, trail.mesh, space.mesh, ...shafts, ...lines);
    yield;

    const letters = yield* makeLetters();
    const paint = letterPaint(lamps);
    const blocks = letters.map(({ geometry }) => {
      const block = new Mesh(geometry, paint);
      block.castShadow = block.receiveShadow = true;
      return block;
    });
    scene.add(...blocks);
    const world = makeWorld(RAPIER, letters);
    yield;

    const glow = radial();
    const dark = new Color(0);
    const cars: (Booked | null)[] = [];
    for (const found of models) {
      const car = found && bookCar(found, glow, dark);
      cars.push(car);
      if (car) {
        // one of the two models is enough for the shadow
        found.at(-1)!.object.traverse((part) => {
          if (part instanceof Mesh && /__(paint|glass|tyre|black|carbon)$/.test(part.name)) part.castShadow = true;
        });
        scene.add(car.place);
      }
      yield;
    }

    let renderer: WebGLRenderer;
    let width = 1;
    let height = 1;
    let look = WIDE;
    // what the eye sees of the line the letters stand on
    let half = 10;
    let sky = 6;
    let begun = false;
    let clock = 0;

    // the car

    const self: Driven = { x: 0, z: 60, yaw: 0, speed: 0, steer: 0, rolled: 0, braking: false };
    let at = -1;
    let order: Order | null = null;
    let leaving = false;
    let wantSpace = false;
    // driving out of the way, the letters hang until then
    let clearing = false;
    const dive = new Spring(0, 0, 120, 0.4);
    const roll = new Spring(0, 0, 110, 0.4);
    const shake = new Spring(0, 0, 420, 0.16);
    const temperOf = () => temper(TOUR[Math.max(0, at)]);

    // further = metres past what you can press
    function send(x: number, z: number, further = 0) {
      const room = half - 1 + further;
      order = orderTo(self, Math.max(-room, Math.min(room, x)), Math.max(look.deepest - further, z));
      space.mesh.position.x = order.x;
      space.mesh.position.z = order.z;
      space.mesh.rotation.y = headingAt(self, order);
      space.shown.value = 0;
      wantSpace = true;
      clearing = false;
    }

    function enter(i: number) {
      // on from the side the last one didn't use
      const side = at >= 0 && self.x < 0 ? 1 : -1;
      at = i;
      leaving = false;
      Object.assign(self, { x: side * (half + 5), z: look.park + 0.4, yaw: (-side * Math.PI) / 2, speed: 0, steer: 0 });
      self.speed = Math.min(8, temperOf().top);
      trail.clear();
      world.place(self, true);
      send(side * 1.2, look.park);
      wantSpace = false;
    }

    function leave() {
      leaving = true;
      wantSpace = clearing = false;
      const side = Math.sin(self.yaw) < 0 ? -1 : 1;
      order = orderTo(self, side * (half + 7), Math.max(look.park, self.z), true);
    }

    // drive at the standing letter that is closest
    function sendToNext() {
      let best = Infinity;
      for (const letter of world.standing) {
        if (letter.phase !== "free" || world.isDown(letter)) continue;
        const { x, z } = letter.body.translation();
        const far = Math.hypot(x - self.x, z - self.z);
        if (far >= best) continue;
        best = far;
        send(x + ((x - self.x) / far) * 1.2, z + ((z - self.z) / far) * 1.2, 3);
      }
    }

    const inTheWay = () =>
      world.standing.some(({ home }) => Math.abs(home.x - self.x) < 4 && Math.abs(home.z - self.z) < 3.1);

    function listen() {
      const wanted = TOUR.indexOf(store.car);
      if (at < 0) {
        // the first car waits for the last letter
        if (world.standing.every(({ phase }) => phase === "free")) enter(wanted);
      } else if (wanted !== at && !leaving) leave();

      if (store.standUp) {
        store.standUp = false;
        world.lift((i) => i * 0.07);
        if (at >= 0 && !leaving && inTheWay()) {
          send(self.x > 0 ? 1.2 : -1.2, look.park);
          clearing = true;
        }
      }
      if (store.order && at >= 0 && !leaving) {
        if (store.order === "next") sendToNext();
        else {
          const spot = land(store.order.x, store.order.y);
          if (spot) send(spot.x, spot.z);
        }
      }
      store.order = null;
    }

    function step(dt: number) {
      clock += dt;
      lamps.value.forEach((lamp, i) => {
        lamp.z = flicker(clock - 0.1 - i * 0.14);
      });
      if (at >= 0) {
        const before = self.speed;
        const yaw = self.yaw;
        const there = drive(self, order, temperOf(), dt);
        dive.target = Math.max(-1, Math.min(1, (self.speed - before) / dt / 12)) * -0.018;
        roll.target = Math.max(-1, Math.min(1, (((self.yaw - yaw) / dt) * self.speed) / 10)) * 0.028;
        if (there && order) {
          order = null;
          wantSpace = clearing = false;
        }
        if (leaving && (Math.abs(self.x) > half + 4 || !order)) enter(TOUR.indexOf(store.car));
        else world.place(self, false);
        if (self.speed < 0) trail.lift();
        else if (self.speed > 0.2) trail.add(self.x - Math.sin(self.yaw) * TAIL, self.z - Math.cos(self.yaw) * TAIL, self.yaw);
      }
      const { landed, hit, touching } = world.step(dt, self, clearing);
      if (landed) shake.speed -= 0.5 * landed;
      if (hit) {
        shake.speed -= 0.035 * Math.abs(self.speed);
        self.speed *= 0.82 ** hit;
      }
      // pushing is hard work
      if (touching) self.speed *= 1 - Math.min(0.9, 0.7 * touching * dt);
    }

    function pose(delta: number) {
      for (const spring of [dive, roll, shake]) {
        if (delta > 0) spring.move(delta);
        else spring.stop();
      }
      world.show(blocks);
      cars.forEach((car, i) => car && (car.place.visible = i === at));
      const car = cars[at];
      if (car) {
        const { x, z, yaw } = self;
        car.place.position.set(x, 0, z);
        car.place.rotation.set(dive.value, yaw, roll.value, "YXZ");
        car.roll(self.rolled, self.steer);
        car.light(1, self.braking ? 1.6 : 0.55);
        floor.uniforms.nose.value.set(x + Math.sin(yaw) * 2, z + Math.cos(yaw) * 2, Math.sin(yaw), Math.cos(yaw));
        floor.uniforms.beam.value = 1;
      }
      const shown = wantSpace ? 1 : 0;
      space.shown.value += (shown - space.shown.value) * (delta > 0 ? 1 - Math.exp(-delta * (shown ? 14 : 5)) : 1);
      setDown(world.standing.filter(world.isDown).length);
    }

    // the layout

    const ray = new Vector3();
    // where a pixel lands on the floor
    function land(x: number, y: number) {
      const { position } = camera;
      // above the floor means as far back as the car goes
      for (let down = y; down <= height; down += 8) {
        ray.set((x / width) * 2 - 1, 1 - (down / height) * 2, 0.5).unproject(camera).sub(position);
        if (ray.y >= -0.001) continue;
        const far = -position.y / ray.y;
        const z = position.z + ray.z * far;
        if (z > look.deepest - 1) return { x: position.x + ray.x * far, z };
      }
      return null;
    }

    function lay() {
      const tall = width < height * 1.1;
      look = tall ? TALL : WIDE;
      const { places, wide } = arrange(letters, tall, ROWS_APART);
      const far = Math.hypot(look.away, look.high - look.aim);
      // the front row is closer, so it looks wider
      const closer = far / (far - (tall ? ROWS_APART / 2 : 0) - 0.3);
      const scale = Math.min(width / (wide * closer + 2 * look.margin), height * (tall ? 0.085 : 0.15));
      camera.fov = (Math.atan(height / 2 / (scale * far)) * 360) / Math.PI;
      camera.aspect = width / height;
      camera.position.set(0, look.high, look.away);
      camera.clearViewOffset();
      camera.lookAt(0, look.aim, 0);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      const foot = (1 - ray.set(0, 0, 0).project(camera).y) * (height / 2);
      camera.setViewOffset(width, height, 0, foot - height * look.base, width, height);
      half = width / 2 / scale;
      sky = (height * look.base) / scale + 0.5;
      world.ends(half);

      let moved = false;
      places.forEach((place, i) => {
        const { home } = world.standing[i];
        if (Math.hypot(home.x - place.x, home.z - place.z) > 0.01) moved = true;
        Object.assign(home, place);
        lamps.value[i].x = place.x;
        lamps.value[i].y = place.z;
        shafts[i].position.set(place.x, 0, place.z);
      });
      lines.forEach((line, i) => {
        // between two letters of a row
        const left = places[i - 1];
        const right = places[i];
        const edge = (n: number, side: number) => places[n].x + side * (letters[n].width / 2 + APART / 2);
        const split = left && right && left.z === right.z;
        line.position.set(split ? (edge(i - 1, 1) + edge(i, -1)) / 2 : right ? edge(i, -1) : edge(i - 1, 1), 0.002, (right ?? left).z + 0.35);
      });
      if (moved) world.hang(begun ? CAP : sky, (i) => (begun ? 0.1 : 0.45 + i * 0.14));
    }

    // frames left to draw although nothing moves
    let busy = 3;
    const deafen = onCoatChange(() => {
      busy = 3;
    });
    const idle = () =>
      begun &&
      at >= 0 &&
      !order &&
      self.speed === 0 &&
      !store.order &&
      !store.standUp &&
      TOUR.indexOf(store.car) === at &&
      space.shown.value < 0.01 &&
      [dive, roll, shake].every((spring) => spring.settled(0.0003)) &&
      world.calm();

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
        scene.environmentIntensity = 0.75;
        // only this scene has a light that casts one
        renderer.shadowMap.enabled = true;
      },
      update({ delta }) {
        if (!begun) {
          if (!store.seen && delta > 0) return;
          begun = true;
        }
        if (idle()) {
          if (busy > 0) busy--;
          return;
        }
        busy = 3;
        if (delta > 0) {
          listen();
          const steps = Math.ceil(delta / STEP - 0.2);
          for (let i = 0; i < steps; i++) step(delta / steps);
        } else {
          for (let i = 0; i < AT_ONCE && (i < 2 || !idle()); i++) {
            listen();
            step(STEP);
            dive.stop();
            roll.stop();
            shake.stop();
            space.shown.value = 0;
          }
        }
        pose(delta);
        camera.position.y = look.high + shake.value;
      },
      before() {
        if (begun && busy === 0) return;
        key.shadow.needsUpdate = true;
        mirror.draw(renderer, scene, camera);
      },
      resize(paneWidth, paneHeight) {
        width = paneWidth;
        height = paneHeight;
        mirror.resize(width, height);
        lay();
        pose(0);
        busy = 3;
      },
      dispose() {
        deafen();
        setDown(0);
        litBy?.dispose();
        mirror.target.dispose();
        key.dispose();
        for (const { geometry, material } of [floor.mesh, floor.shade, wall, trail.mesh, space.mesh, ...shafts, ...lines]) {
          geometry.dispose();
          material.dispose();
        }
        for (const { geometry } of letters) geometry.dispose();
        paint.dispose();
        glow.dispose();
        for (const car of cars) car?.dispose();
        world.free();
      },
    };
  };
}

import {
  Color,
  DirectionalLight,
  HemisphereLight,
  OrthographicCamera,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from "three";
import { TOUR } from "@/content/tour";
import { slashOf } from "@/lib/slash";
import { Spring } from "@/lib/spring";
import { booking } from "@/store/booking";
import { getPaint } from "@/store/paints";
import { onCoatChange } from "../../cars/coat";
import { radial } from "../../cars/lamps";
import { loadCar } from "../../cars/models";
import { mirrorPicture } from "../../mirror";
import type { Build } from "../../view";
import { surroundings } from "../showroom/building";
import { UNMIRRORED } from "../showroom/plan";
import { bookCar, type Booked } from "./car";
import { photographer } from "./pictures";
import { paintedRoom, WALL, wetFloor } from "./room";

// metres and seconds
const EYE = { round: 0.36, away: 10, high: 1.25, aim: 0.75 };
// a car as the eye sees it, a little turned
const LONG = 5.1;
const BRAKES = 9;
const SPEEDS_UP = 11;
const HEAD_START = 0.35;
const SWEEP = 9;
const FLASHES = 0.95;
const FLASH = [2.6, 0.15, 2.6, 0.15, 1];
const GLEAM = 1.65;

const SHOT = { width: 1152, height: 552, round: 0.5, away: 12.4, name: { z: -1.4, y: 1.6, size: 0.8 } };
const SIDE = { width: 960, height: 312, metres: 5.1 };

const ease = (delta: number, speed: number) => (delta > 0 ? 1 - Math.exp(-delta * speed) : 1);

export async function driveStage(): Promise<Build> {
  const strong = window.matchMedia("(pointer: fine)").matches;
  const models = await Promise.all(
    TOUR.map(async (id) => {
      try {
        return await Promise.all(strong ? [loadCar(id, "full"), loadCar(id, "light")] : [loadCar(id, "light")]);
      } catch (error) {
        console.error(`The model of ${id} could not be loaded, so the stage stays empty.`, error);
        return null;
      }
    }),
  );

  return function* () {
    const scene = new Scene();
    const night = (scene.background = new Color(0x020304));
    const camera = new PerspectiveCamera(30, 1, 0.5, 120);
    camera.layers.enable(UNMIRRORED);
    const key = new DirectionalLight(0xf3f6ff, 1.5);
    key.position.set(-7, 8, 5);
    const fill = new HemisphereLight(0xffffff, 0x0a0c10, 0.7);
    scene.add(key, fill);
    const around = surroundings();
    let litBy: Texture | undefined;
    yield;

    const room = paintedRoom(strong);
    const { shared, uniforms } = room;
    scene.add(room.wall);
    yield;
    const mirror = mirrorPicture(0.5, 700);
    const floor = wetFloor(shared, mirror.target.texture, mirror.toPicture);
    scene.add(floor);
    yield;

    const glow = radial();
    // what the paint reflects of the wall
    const bounce = new Color(0);
    const cars: (Booked | null)[] = [];
    for (const found of models) {
      const car = found && bookCar(found, glow, bounce);
      cars.push(car);
      if (car) scene.add(car.place);
      yield;
    }

    let renderer: WebGLRenderer;
    let width = 1;
    let height = 1;

    // the show

    const now = { car: -1, wall: -1 };
    let coming: { i: number; t: number; from: number } | null = null;
    let going: { i: number; t: number } | null = null;
    let sweeping = false;
    // where the car's path and the wall leave the picture
    const ends = { left: -9, right: 9, wallLeft: -12, wallRight: 12 };
    const nod = new Spring(0, 0, 130, 0.35);

    function start(next: number) {
      if (now.car >= 0) going = { i: now.car, t: next < 0 ? -FLASHES : 0 };
      if (next >= 0) {
        coming = { i: next, t: now.car >= 0 ? -HEAD_START : 0, from: Math.min(-9, ends.left - 3) };
        if (next !== now.wall) repaint(next);
      }
      now.car = next;
    }

    function repaint(next: number) {
      shared.before.value.copy(shared.after.value);
      shared.after.value.set(slashOf(getPaint(TOUR[next])));
      uniforms.wasName.value = now.wall;
      uniforms.wasAt.value.copy(uniforms.isAt.value);
      uniforms.isName.value = now.wall = next;
      shared.front.value = ends.wallLeft - 1;
      sweeping = true;
      placeName();
    }

    // the spot on the wall the eye sees at z on the near side of the car
    function behind(z: number) {
      const { x, z: from } = camera.position;
      return from + ((z - from) * (WALL - x)) / (-0.6 - x);
    }

    function drive(delta: number) {
      const still = delta === 0;
      let push = 0;
      if (coming) {
        coming.t += delta;
        const car = cars[coming.i];
        const long = Math.sqrt((-2 * coming.from) / BRAKES);
        const left = still ? 0 : Math.min(1, 1 - coming.t / long);
        const z = left > 0 ? coming.from * left * left : 0;
        if (car) {
          car.place.visible = true;
          car.move(z);
        }
        if (coming.t > 0) {
          if (left > 0) push = BRAKES;
          if (sweeping) {
            const nose = behind(z + (car?.nose ?? 2.3) + 0.55);
            shared.front.value = Math.max(shared.front.value + delta * SWEEP, nose);
          }
        }
        if (left <= 0) coming = null;
      } else if (sweeping) {
        shared.front.value += delta * SWEEP * 1.3;
      }
      if (sweeping && (still || shared.front.value > ends.wallRight + 2)) {
        shared.front.value = 99;
        sweeping = false;
      }
      if (going) {
        going.t += delta;
        const car = cars[going.i];
        const t = Math.max(0, going.t);
        const z = 0.5 * SPEEDS_UP * t * t;
        const gone = still || z > ends.right + 4;
        if (going.t > 0) push = -SPEEDS_UP * 0.6;
        if (car) {
          car.place.visible = !gone;
          car.move(z);
        }
        if (gone) going = null;
      }
      nod.target = push * 0.0012;
      if (still) nod.stop();
      else nod.move(delta);

      cars.forEach((car, i) => {
        if (!car?.place.visible) return;
        car.place.rotation.x = nod.value;
        const flash = going?.i === i && going.t < 0 ? (going.t + FLASHES) / FLASHES : -1;
        car.light(flash < 0 ? 1 : FLASH[Math.min(FLASH.length - 1, Math.floor(flash * FLASH.length))]);
      });
    }

    // the layout

    const ray = new Vector3();
    // where a pixel lands on an upright plane along the stage
    function land(x: number, y: number, plane: number) {
      const { position } = camera;
      ray.set((x / width) * 2 - 1, 1 - (y / height) * 2, 0.5).unproject(camera).sub(position);
      const far = (plane - position.x) / ray.x;
      return { z: position.z + ray.z * far, y: position.y + ray.y * far };
    }

    const word = { base: 0, cap: 20 };
    function placeName() {
      if (now.wall < 0) return;
      const { left, right } = booking.room.word;
      const middle = (left + right) / 2;
      const { y } = land(middle, word.base, WALL);
      const cap = land(middle, word.base - word.cap, WALL).y - y;
      const from = land(left, word.base, WALL).z;
      const wide = land(right, word.base, WALL).z - from;
      uniforms.isAt.value.set(from + wide / 2, y, Math.min(cap / 0.7, (wide * 0.94) / room.widths[now.wall]));
    }

    function lay(progress: number) {
      const { left, right, floor: line, word: space, travel, lowest } = booking.room;
      const span = Math.max(120, (right - left) * 0.8);
      const up = (LONG * height) / (2 * EYE.away * span);
      camera.fov = (Math.atan(up) * 360) / Math.PI;
      camera.aspect = width / height;
      camera.position.set(-Math.cos(EYE.round) * EYE.away, EYE.high, Math.sin(EYE.round) * EYE.away);
      camera.lookAt(0, EYE.aim, 0);
      const drop = (EYE.aim * height) / (2 * up * EYE.away);
      const stand = (y: number) => {
        camera.setViewOffset(width, height, width / 2 - (left + right) / 2, height / 2 + drop - y, width, height);
        camera.updateMatrixWorld();
      };
      stand(line);
      word.base = line - span * 0.29 - height * 0.035;
      word.cap = Math.max(20, Math.min(height * 0.19, word.base - space.top));
      placeName();
      ends.left = land(0, line, 0).z;
      ends.right = land(width, line, 0).z;
      ends.wallLeft = land(0, line, WALL).z;
      ends.wallRight = land(width, line, WALL).z;
      if (travel > 0) stand(Math.max(Math.min(lowest, line), line - progress * travel));
    }

    // the second camera, and one for the side views

    const shot = photographer(SHOT.width, SHOT.height);
    const second = new PerspectiveCamera(13.4, SHOT.width / SHOT.height, 0.5, 120);
    second.layers.enable(UNMIRRORED);
    second.position.set(-Math.cos(SHOT.round) * SHOT.away, 1.5, Math.sin(SHOT.round) * SHOT.away);
    second.lookAt(0, 0.98, 0);

    const side = photographer(SIDE.width, SIDE.height);
    const tall = (SIDE.metres * SIDE.height) / SIDE.width;
    const beside = new OrthographicCamera(-SIDE.metres / 2, SIDE.metres / 2, tall - 0.03, -0.03, 0.5, 20);
    beside.position.x = -10;
    beside.rotation.y = -Math.PI / 2;
    beside.layers.enable(UNMIRRORED);

    let photo: ((photo: HTMLCanvasElement) => void) | null = null;
    booking.shoot = (done) => {
      photo = done;
    };
    // cars whose side view is out of date
    const stale = new Set(TOUR.keys());
    // frames since a paint last changed
    let calm = 99;
    const deafen = onCoatChange((id) => {
      stale.add(TOUR.indexOf(id));
      calm = 0;
    });

    // only when every car stands still
    function takeSide(i: number) {
      stale.delete(i);
      const car = cars[i];
      if (!car) return;
      const shown = cars.map((other) => other?.place.visible);
      cars.forEach((other) => other && (other.place.visible = other === car));
      room.wall.visible = floor.visible = false;
      const reflected = bounce.clone();
      bounce.setScalar(0);
      const pitch = car.place.rotation.x;
      car.place.rotation.x = 0;
      car.move(0);
      car.light(0);
      scene.background = null;
      scene.environmentIntensity = 2.1;
      renderer.setClearAlpha(0);

      const taken = side.take(renderer, scene, beside);

      renderer.setClearAlpha(1);
      scene.environmentIntensity = GLEAM;
      scene.background = night;
      car.light(1);
      car.place.rotation.x = pitch;
      bounce.copy(reflected);
      room.wall.visible = floor.visible = true;
      cars.forEach((other, n) => other && (other.place.visible = shown[n]!));
      taken.then(
        (picture) => booking.portrait?.(TOUR[i], picture),
        (error) => console.error("The side view could not be read.", error),
      );
    }

    const aimed = new Color();
    const tint = new Color();
    let laid = "";
    let mirrored = "";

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
        scene.environmentIntensity = GLEAM;
      },
      update({ progress, delta }) {
        const { left, right, floor: line, word: space, travel, lowest } = booking.room;
        const layout = [left, right, line, space.left, space.right, space.top, lowest, travel, travel && progress, ...room.widths].join();
        if (layout !== laid && right > left) {
          laid = layout;
          lay(progress);
        }
        const wanted = booking.out ? -1 : TOUR.indexOf(booking.car);
        const free = !coming && !going && !sweeping;
        if (free && (booking.seen || delta === 0) && wanted !== now.car) start(wanted);
        drive(delta);

        if (now.wall >= 0) {
          aimed.set(slashOf(getPaint(TOUR[now.wall])));
          shared.after.value.lerp(aimed, ease(delta, 6));
        }
        const along = Math.min(1, Math.max(0, (shared.front.value + 3) / 6));
        tint.lerpColors(shared.before.value, shared.after.value, along);
        bounce.copy(tint).multiplyScalar(0.55);
        fill.color.setScalar(1).lerp(tint, 0.35);
        calm++;
      },
      before() {
        const parked = !coming && !going && calm > 3;
        const settled = parked && !sweeping && nod.settled(0.0004);
        if (photo && settled && now.car >= 0) {
          const done = photo;
          photo = null;
          const { value: name } = uniforms.isAt;
          const usual = name.clone();
          name.set(SHOT.name.z, SHOT.name.y, Math.min(SHOT.name.size, 4.4 / room.widths[now.car]));
          mirror.draw(renderer, scene, second);
          mirrored = "";
          shot.take(renderer, scene, second).then(done, (error) => console.error("The photo could not be read.", error));
          name.copy(usual);
        } else if (!photo && parked && stale.size > 0) {
          takeSide(stale.has(now.car) ? now.car : [...stale][0]);
        }
        // only redraw the mirror when something moved
        const { r, g, b } = shared.after.value;
        const state = settled ? [laid, now.car, r.toFixed(3), g.toFixed(3), b.toFixed(3)].join() : "";
        if (state && state === mirrored) return;
        mirrored = state;
        mirror.draw(renderer, scene, camera);
      },
      resize(paneWidth, paneHeight) {
        width = paneWidth;
        height = paneHeight;
        mirror.resize(width, height);
        laid = mirrored = "";
      },
      dispose() {
        deafen();
        booking.shoot = null;
        litBy?.dispose();
        for (const { target } of [mirror, shot, side]) target.dispose();
        for (const { geometry, material } of [room.wall, floor]) {
          geometry.dispose();
          material.dispose();
        }
        room.names.dispose();
        glow.dispose();
        for (const car of cars) car?.dispose();
      },
    };
  };
}

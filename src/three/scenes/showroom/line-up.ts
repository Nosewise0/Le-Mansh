import {
  AdditiveBlending,
  CanvasTexture,
  CubicBezierCurve3,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  QuadraticBezierCurve3,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { CARS, type CarId } from "@/content/cars";
import { TOUR } from "@/content/tour";
import { getShowroom } from "@/store/showroom";
import { lightWallOf } from "../../cars/materials";
import type { CarModel } from "../../cars/models";
import { driven, entered, momentOf, raced, SLIDE, slid } from "./opening";
import { BAY_WALL, BAY_YAW, bayOf, HALF, ONLY_MIRRORED, UNMIRRORED } from "./plan";
import type { Puff } from "./smoke";

type Spot = { x: number; z: number; yaw: number; turn: number };

// wide: one line
const WIDE: Spot[] = [
  { x: -14.2, z: 7.4, yaw: -0.95, turn: 4 },
  { x: -9.3, z: 8.2, yaw: -0.7, turn: 2 },
  { x: -4.6, z: 8.8, yaw: -0.42, turn: 0 },
  { x: 4.6, z: 8.8, yaw: 0.42, turn: 1 },
  { x: 9.3, z: 8.2, yaw: 0.7, turn: 3 },
  { x: 14.2, z: 7.4, yaw: 0.95, turn: 5 },
];
// tall: two rows of three
const TALL: Spot[] = [
  { x: -5.4, z: 6.5, yaw: -0.55, turn: 3 },
  { x: -4.6, z: 14, yaw: -0.5, turn: 0 },
  { x: -0.9, z: 6.5, yaw: -0.35, turn: 4 },
  { x: 0.2, z: 14, yaw: 0.4, turn: 1 },
  { x: 4.4, z: 6.5, yaw: 0.55, turn: 5 },
  { x: 4.8, z: 14, yaw: 0.6, turn: 2 },
];

const PUFFS = 32;

// s = seconds since switched on
function flicker(s: number) {
  if (s < 0) return 0;
  if (s < 0.07) return 0.8;
  if (s < 0.17) return 0;
  if (s < 0.23) return 0.5;
  if (s < 0.42) return 0.04;
  return Math.min(1, 0.25 + (s - 0.42) * 2.2);
}
const FLICKER_SECONDS = 0.8;

type Parked = {
  index: number;
  inHall: number;
  model: CarModel;
  detail?: CarModel;
  detailed: boolean;
  wayIn: CubicBezierCurve3;
  inLength: number;
  place: Group;
  path: QuadraticBezierCurve3;
  length: number;
  turn: number;
  lamps: MeshStandardMaterial[];
  glow: SpriteMaterial;
  pool: MeshBasicMaterial;
  // seconds, negative before it arrives
  since: number;
  lit: boolean;
  switched: number;
};

// see close-up.ts
type Rolled = (place: number) => { rolled: number; yaw: number; along: number; out: number };

export function lineUp(glows: readonly Color[], stripes: readonly { value: number }[], rolledOut: Rolled) {
  const group = new Group();
  const cars = new Map<CarId, Parked>();
  const glowPicture = radial();
  const poolPicture = beams();
  const poolShape = new PlaneGeometry(4.6, 6.5).rotateX(-Math.PI / 2);
  let tall = false;
  let inside = 0;
  let exit = 40;

  function plan(index: number) {
    const { x, z, yaw, turn } = (tall ? TALL : WIDE)[index];
    const path = new QuadraticBezierCurve3(
      new Vector3(x, 0, z),
      new Vector3(x + Math.sin(yaw) * 9, 0, z + Math.cos(yaw) * 9),
      new Vector3(Math.sign(yaw) * Math.max(4.5, Math.abs(x) * 0.9), 0, exit + 9),
    );
    const inHall = TOUR.indexOf(CARS[index].id);
    const bay = bayOf(inHall);
    const wayIn = new CubicBezierCurve3(
      new Vector3(bay.side * 2.7, 0, exit + 9),
      new Vector3(bay.side * 2.7, 0, bay.z + 9),
      new Vector3(bay.side * 2, 0, bay.z - 3.4),
      new Vector3(bay.x, 0, bay.z),
    );
    return { path, length: path.getLength(), turn, inHall, wayIn, inLength: wayIn.getLength() };
  }

  function comeIn({ wayIn, inHall }: Pick<Parked, "wayIn" | "inHall">, share: number, at: Vector3) {
    wayIn.getPointAt(Math.min(1, raced(share)), at);
    const { side } = bayOf(inHall);
    // handbrake turn
    return -side * (Math.PI - (Math.PI - BAY_YAW) * slid(share));
  }

  function dress(model: CarModel, inHall: number) {
    const lamps: MeshStandardMaterial[] = [];
    const { side, z } = bayOf(inHall);
    model.object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      if (/__(shadow|cabin|caliper|disc)$/.test(part.name)) part.layers.set(UNMIRRORED);
      if (part.name.endsWith("__paint")) {
        const { color, place, stripes: striped, lines } = lightWallOf(part.material);
        // the paint is shared, so set this only while this car is drawn
        part.onBeforeRender = () => {
          color.value.copy(glows[inHall]);
          striped.value = stripes[inHall].value;
          lines.value = inside;
          place.value.set(side * HALF, z + BAY_WALL.shift, BAY_WALL.width / 2, BAY_WALL.height);
        };
        part.onAfterRender = () => {
          color.value.setScalar(0);
          lines.value = 0;
        };
      }
      if (!part.name.endsWith("__lamp")) return;
      const lamp = (part.material as MeshStandardMaterial).clone();
      lamp.emissive = new Color(0xdfeaff);
      lamp.emissiveMap = lamp.map;
      part.material = lamp;
      lamps.push(lamp);
    });
    return lamps;
  }

  return {
    group,
    add(id: CarId, model: CarModel): Group {
      const index = CARS.findIndex((car) => car.id === id);
      const place = new Group();
      place.add(model.object);
      place.visible = false;
      place.updateMatrixWorld(true);

      const route = plan(index);
      const lamps = dress(model, route.inHall);

      const glow = new SpriteMaterial({
        map: glowPicture,
        color: 0xdce8ff,
        blending: AdditiveBlending,
        depthWrite: false,
        opacity: 0,
      });
      const at = headlight(model.object);
      for (const side of [-1, 1]) {
        const sprite = new Sprite(glow);
        sprite.position.set(at.x * side, at.y, at.z + 0.3);
        sprite.scale.setScalar(1.9);
        place.add(sprite);
      }
      const pool = new MeshBasicMaterial({
        map: poolPicture,
        color: 0xcfdcf5,
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0,
      });
      const light = new Mesh(poolShape, pool);
      light.position.set(0, 0.004, at.z + 3.3);
      light.layers.set(UNMIRRORED);
      place.add(light);

      cars.set(id, { index, model, detailed: false, place, lamps, glow, pool, since: -1, lit: true, switched: 9, ...route });
      group.add(place);
      return place;
    },
    addDetail(id: CarId, detail: CarModel): Group {
      const car = cars.get(id)!;
      detail.object.visible = false;
      car.lamps.push(...dress(detail, car.inHall));
      car.detail = detail;
      car.place.add(detail.object);
      return detail.object;
    },
    // the mirror keeps the light model
    show(id: CarId | undefined) {
      for (const [other, car] of cars) {
        const detailed = other === id && car.detail !== undefined;
        if (detailed === car.detailed) continue;
        car.detailed = detailed;
        car.detail!.object.visible = detailed;
        car.model.object.traverse((part) => {
          if (!(part instanceof Mesh) || /__(shadow|cabin|caliper|disc)$/.test(part.name)) {
            part.visible = part.children.length > 0 || !detailed || !(part instanceof Mesh);
            return;
          }
          part.layers.set(detailed ? ONLY_MIRRORED : 0);
        });
      }
    },
    parked: (place: number, t: number) => entered(t, place, TOUR.length) >= SLIDE.to,
    puffs(): Puff[] {
      const puffs: Puff[] = [];
      const before = new Vector3();
      for (let index = 0; index < CARS.length; index++) {
        const route = plan(index);
        for (let i = 0; i < PUFFS; i++) {
          const share = SLIDE.from - 0.03 + (SLIDE.to - SLIDE.from - 0.04) * (i / PUFFS);
          comeIn(route, share - 0.01, before);
          const at = new Vector3();
          const yaw = comeIn(route, share, at);
          const drift = at.clone().sub(before).divideScalar(0.01 * 2.7);
          // alternate the back wheels
          const wheel = i % 2 ? 0.82 : -0.82;
          at.x += Math.cos(yaw) * wheel - Math.sin(yaw) * 1.35;
          at.z += -Math.sin(yaw) * wheel - Math.cos(yaw) * 1.35;
          at.y = 0.2;
          puffs.push({ at, drift, born: momentOf(share, route.inHall, TOUR.length) });
        }
      }
      return puffs;
    },
    arrive(id: CarId, atOnce: boolean) {
      cars.get(id)!.since = atOnce ? FLICKER_SECONDS : 0;
    },
    arrange(isTall: boolean, out: number) {
      tall = isTall;
      exit = out;
      for (const car of cars.values()) Object.assign(car, plan(car.index));
    },
    set(t: number, delta: number, eye: Vector3) {
      let catching = false;
      inside = driven(t, CARS.length - 1) < 1 ? 0 : 1;
      for (const car of cars.values()) {
        const { model, detail, place, path, length, turn, lamps, glow, pool, inHall, inLength } = car;
        if (car.since < 0) continue;
        if (car.since < FLICKER_SECONDS) {
          car.since += delta;
          catching = true;
        }
        let near = 0;
        let on = flicker(car.since);
        const lit = !getShowroom().lampsOff[CARS[car.index].id];
        if (lit !== car.lit) {
          car.lit = lit;
          car.switched = 0;
        }
        if (car.switched < FLICKER_SECONDS) {
          car.switched = delta > 0 ? car.switched + delta : FLICKER_SECONDS;
          catching = true;
        }
        on *= lit ? flicker(car.switched + 0.001) : Math.max(0, 1 - car.switched * 5);
        const gone = driven(t, turn);
        if (gone < 1) {
          const ahead = path.getTangentAt(gone);
          const later = path.getTangentAt(Math.min(1, gone + 0.06));
          const yaw = Math.atan2(ahead.x, ahead.z);
          path.getPointAt(gone, place.position);
          place.rotation.y = yaw;
          place.visible = on > 0.2 || car.since > 0.42;
          const steer = gone > 0 ? (Math.atan2(later.x, later.z) - yaw) * 2.2 : 0;
          model.roll(gone * length, Math.min(0.5, Math.max(-0.5, steer)));
        } else {
          const share = entered(t, inHall, TOUR.length);
          place.rotation.y = comeIn(car, share, place.position);
          place.visible = share > 0;
          // countersteer
          const turning = share > SLIDE.from && share < 1 ? Math.sin(slid(share) * Math.PI) : 0;
          let metres = raced(share) * inLength;
          let out = 0;
          if (share === 1) {
            const { rolled, yaw, along, out: far } = rolledOut(inHall);
            out = near = far;
            place.position.x += Math.sin(along) * rolled;
            place.position.z += Math.cos(along) * rolled;
            if (far > 0) place.rotation.y = yaw;
            metres += rolled;
          }
          const steer = bayOf(inHall).side * turning * 0.55;
          model.roll(metres, steer);
          detail?.roll(metres, steer);
          on *= share < 1 ? 1 : 0.35 + 0.65 * out;
        }
        for (const lamp of lamps) lamp.emissiveIntensity = on * 1.6;
        // only dazzle head on
        const x = eye.x - place.position.x;
        const z = eye.z - place.position.z;
        const facing = (Math.sin(place.rotation.y) * x + Math.cos(place.rotation.y) * z) / Math.hypot(x, z);
        glow.opacity = on * ((1 - near) * (0.1 + 0.75 * Math.max(0, facing) ** 2) + near * 0.6 * Math.max(0, facing) ** 9);
        pool.opacity = on * 0.2;
      }
      return catching;
    },
    dispose() {
      for (const item of [glowPicture, poolPicture, poolShape]) item.dispose();
      for (const { lamps, glow, pool } of cars.values()) {
        for (const material of [...lamps, glow, pool]) material.dispose();
      }
    },
  };
}

function headlight(car: Group) {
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

function picture(draw: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  draw(canvas.getContext("2d")!);
  return new CanvasTexture(canvas);
}

const radial = () =>
  picture((pen) => {
    const fill = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, level] of [[0, 1], [0.06, 0.75], [0.18, 0.2], [0.45, 0.045], [1, 0]]) {
      fill.addColorStop(at, `rgb(255 255 255 / ${level})`);
    }
    pen.fillStyle = fill;
    pen.fillRect(0, 0, 128, 128);
  });

const beams = () =>
  picture((pen) => {
    for (const x of [46, 82]) {
      pen.setTransform(0.5, 0, 0, 1.15, x, 0);
      const fill = pen.createRadialGradient(0, 22, 2, 0, 34, 70);
      fill.addColorStop(0, "rgb(255 255 255 / 0.7)");
      fill.addColorStop(0.4, "rgb(255 255 255 / 0.25)");
      fill.addColorStop(1, "rgb(255 255 255 / 0)");
      pen.fillStyle = fill;
      pen.fillRect(-100, 0, 200, 112);
    }
  });

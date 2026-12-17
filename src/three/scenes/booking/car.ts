import {
  AdditiveBlending,
  Box3,
  Group,
  Mesh,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Color,
  type MeshStandardMaterial,
  type Texture,
} from "three";
import { headlight, ownLamps } from "../../cars/lamps";
import { lightWallOf } from "../../cars/materials";
import type { CarModel } from "../../cars/models";
import { ONLY_MIRRORED, UNMIRRORED } from "../showroom/plan";
import { WALL } from "./room";

export type Booked = {
  place: Group;
  // from the middle to the nose
  nose: number;
  // metres driven
  move(z: number): void;
  // metres rolled, steer in radians
  roll(metres: number, steer: number): void;
  light(on: number, tail?: number): void;
  dispose(): void;
};

// The second model, if there is one, is only for the mirror.
export function bookCar(models: CarModel[], glow: Texture, bounce: Color): Booked {
  const place = new Group();
  const lamps: MeshStandardMaterial[] = [];
  const tails: MeshStandardMaterial[] = [];
  const body = new Box3();
  const rear = new Box3();
  models.forEach(({ object }, n) => {
    place.add(object);
    place.updateMatrixWorld(true);
    const own = ownLamps(object);
    lamps.push(...own.lamps);
    tails.push(...own.tails);
    object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const hidden = /__(shadow|cabin|caliper|disc)$/.test(part.name);
      if (n === 1) {
        part.layers.set(ONLY_MIRRORED);
        part.visible = !hidden;
      } else if (hidden || models.length > 1) part.layers.set(UNMIRRORED);
      if (n === 0 && part.name.endsWith("__taillamp")) rear.expandByObject(part);
      if (!part.name.endsWith("__paint")) return;
      if (n === 0) body.expandByObject(part);
      const wall = lightWallOf(part.material);
      // the paint is shared, so set this only while this car is drawn
      part.onBeforeRender = () => {
        wall.color.value.copy(bounce);
        wall.place.value.set(WALL, 0, 7, 2.6);
      };
      part.onAfterRender = () => {
        wall.color.value.setScalar(0);
      };
    });
  });

  // the middle of the car on the spot
  const middle = (body.min.z + body.max.z) / 2;
  for (const { object } of models) object.position.z = -middle;

  const flare = (color: number, at: Vector3, size: number) => {
    const material = new SpriteMaterial({ map: glow, color, blending: AdditiveBlending, depthWrite: false, opacity: 0 });
    for (const side of [-1, 1]) {
      const sprite = new Sprite(material);
      sprite.position.set(at.x * side, at.y, at.z - middle);
      sprite.scale.setScalar(size);
      place.add(sprite);
    }
    return material;
  };
  const back = new Vector3(0.7, 0.8, body.min.z);
  if (!rear.isEmpty()) back.set(rear.max.x * 0.9, (rear.min.y + rear.max.y) / 2, rear.min.z);
  const front = headlight(models[0].object);
  front.z += 0.12;
  const white = flare(0xe4eeff, front, 1.15);
  const red = flare(0xff5a1e, back, 0.8);
  place.visible = false;

  return {
    place,
    nose: body.max.z - middle,
    move(z) {
      place.position.z = z;
      for (const model of models) model.roll(z, 0);
    },
    roll(metres, steer) {
      for (const model of models) model.roll(metres, steer);
    },
    light(on, tail = on) {
      for (const lamp of lamps) lamp.emissiveIntensity = on * 1.5;
      for (const rear of tails) rear.emissiveIntensity = tail * 1.1;
      white.opacity = on * 0.55;
      red.opacity = tail * 0.5;
    },
    dispose() {
      for (const material of [...lamps, ...tails, white, red]) material.dispose();
    },
  };
}

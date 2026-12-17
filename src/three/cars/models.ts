import { Box3, Group, ImageBitmapLoader, Mesh, SRGBColorSpace, Texture, Vector3, type Object3D } from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { CarId } from "@/content/cars";
import models from "@/content/models.json";
import { materialFor } from "./materials";

// written by scripts/cars/cars.py
export type Level = "full" | "light" | "far";

export type CarModel = {
  // nose +Z, wheels on y = 0
  object: Group;
  // steer in radians, left is positive
  roll(metres: number, steer: number): void;
};

export const hasModel = (carId: CarId) => carId in models;

const loading = new Map<string, Promise<Group>>();
let gltf: GLTFLoader | undefined;
// unpacks off the main thread, an <img> would stall the frame that uploads it
const pictures = new ImageBitmapLoader();
pictures.setOptions({ premultiplyAlpha: "none", colorSpaceConversion: "none" });

// copies share shapes and materials
export async function loadCar(carId: CarId, level: Level): Promise<CarModel> {
  const key = `${carId}/${level}`;
  if (!loading.has(key)) {
    const request = read(carId, level);
    loading.set(key, request);
    // let the next scene retry
    request.catch(() => loading.delete(key));
  }
  return assemble((await loading.get(key)!).clone());
}

async function read(carId: CarId, level: Level) {
  gltf ??= new GLTFLoader().setDRACOLoader(new DRACOLoader());
  const picture = async (name: string) => {
    const texture = new Texture(await pictures.loadAsync(`/cars/${carId}/${name}.webp`));
    // glTF flips v
    texture.flipY = false;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  };
  const [{ scene }, paint, shadow] = await Promise.all([
    gltf.loadAsync(`/cars/${carId}/${level}.glb`),
    picture(`${level}-paint`),
    picture("shadow"),
  ]);
  paint.colorSpace = SRGBColorSpace;
  scene.traverse((part) => {
    if (part instanceof Mesh) {
      part.material = materialFor(part.name, carId, { paint, shadow, own: part.material });
    }
  });
  return scene;
}

function assemble(object: Group): CarModel {
  const wheels: { part: Object3D; turns: boolean; steers: boolean; radius: number }[] = [];
  const radii = new Map<string, number>();
  object.traverse((part) => {
    const tyre = /^wheel_(..)(?:_\d+)?__tyre$/.exec(part.name);
    if (!tyre) return;
    const radius = new Box3().setFromObject(part).getSize(new Vector3()).y / 2;
    radii.set(tyre[1], Math.max(radius, radii.get(tyre[1]) ?? 0));
  });
  object.traverse((part) => {
    const match = /^(wheel|brake)_(..)(?:_\d+)?__/.exec(part.name);
    if (!match) return;
    // steer before rolling
    part.rotation.order = "YXZ";
    const [, kind, corner] = match;
    wheels.push({
      part,
      turns: kind === "wheel",
      steers: corner[0] === "F",
      radius: radii.get(corner) ?? 0.34,
    });
  });
  return {
    object,
    roll(metres, steer) {
      for (const { part, turns, steers, radius } of wheels) {
        part.rotation.set(turns ? metres / radius : 0, steers ? steer : 0, 0);
      }
    },
  };
}

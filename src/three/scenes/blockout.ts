import {
  DirectionalLight,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { CARS, type CarId } from "@/content/cars";
import { coatOf, onCoatChange } from "../cars/coat";
import { hasModel, loadCar, type CarModel, type Level } from "../cars/models";
import type { Build } from "../view";

type Point = [x: number, y: number, z: number];
type Options = { from: Point; to: Point; level: Level };

const GAP = 3.6;

// placeholder scene
export async function blockout({ from, to, level }: Options): Promise<Build> {
  const models = new Map<CarId, CarModel>();
  await Promise.all(
    CARS.filter(({ id }) => hasModel(id)).map(async ({ id }) => {
      try {
        models.set(id, await loadCar(id, level));
      } catch (error) {
        console.error(`The model of ${id} could not be loaded, so a block stands in.`, error);
      }
    }),
  );
  return function* ({ ground }) {
    const scene = new Scene();
    scene.background = ground;
    const camera = new PerspectiveCamera(40, 1, 0.1, 200);
    const start = new Vector3(...from);
    const end = new Vector3(...to);
    const target = new Vector3(0, 1.2, 0);

    const key = new DirectionalLight(0xffffff, 2.2);
    key.position.set(6, 12, 9);
    const grid = new GridHelper(80, 80, 0x7d8896, 0x7d8896);
    grid.material.transparent = true;
    grid.material.opacity = 0.22;
    scene.add(new HemisphereLight(0xffffff, 0x30363f, 1.6), key, grid);
    yield;

    const body = new RoundedBoxGeometry(2, 0.75, 4.4, 3, 0.25);
    const cabin = new RoundedBoxGeometry(1.6, 0.6, 2.1, 3, 0.25);
    const glass = new MeshStandardMaterial({ color: 0x14181e, roughness: 0.2, metalness: 0.2 });
    const materials = new Map<CarId, MeshStandardMaterial>();
    yield;

    for (const [bay, car] of CARS.entries()) {
      const place = new Group();
      place.position.x = (bay - (CARS.length - 1) / 2) * GAP;
      place.rotation.y = -0.35;
      scene.add(place);
      const model = models.get(car.id);
      if (model) {
        place.add(model.object);
        yield;
        continue;
      }
      const paint = new MeshStandardMaterial({ roughness: 0.35 });
      wear(paint, car.id);
      materials.set(car.id, paint);
      const lower = new Mesh(body, paint);
      lower.position.y = 0.6;
      const upper = new Mesh(cabin, glass);
      upper.position.set(0, 1.1, -0.2);
      place.add(lower, upper);
      yield;
    }

    const stopListening = onCoatChange((id) => {
      const material = materials.get(id);
      if (material) wear(material, id);
    });

    return {
      scene,
      camera,
      update({ progress }) {
        camera.position.lerpVectors(start, end, progress);
        camera.lookAt(target);
      },
      resize(width, height) {
        camera.aspect = width / height;
        camera.fov = camera.aspect < 1.3 ? Math.min(75, 40 * Math.sqrt(1.3 / camera.aspect)) : 40;
        camera.updateProjectionMatrix();
      },
      dispose() {
        stopListening();
        for (const item of [body, cabin, glass, grid, ...materials.values()]) item.dispose();
      },
    };
  };
}

function wear(material: MeshStandardMaterial, id: CarId) {
  const { color, metal } = coatOf(id);
  material.color.copy(color);
  material.metalness = metal * 0.4;
}

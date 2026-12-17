import {
  Box3,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  AdditiveBlending,
  Vector2,
  WebGLRenderTarget,
  type MeshStandardMaterial,
  type Texture,
  type WebGLRenderer,
} from "three";
import { TOUR } from "@/content/tour";
import { bayAt, layOut, lightAt, sunAt, switchesOn, type ParkLayout } from "@/lib/park";
import { park } from "@/store/park";
import { FLICKER_SECONDS, flicker, headlight, ownLamps, radial } from "../../cars/lamps";
import { loadCar, type CarModel } from "../../cars/models";
import { daylight } from "../../daylight";
import type { Build } from "../../view";
import { painting, tarmac } from "./ground";

// The picture is a window lying on the ground. Only the eye above it moves, so paint stays flat and cars lean.

const EYE = 15;
const LEAN = { x: 4.5, z: 3 };
const DIVE = 1.15;
const CASTERS = 3;
const NIGHT = new Color(0.27, 0.28, 0.31);
const CASTS = /__(paint|glass|tyre|black|carbon|rim)$/;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (delta: number, speed: number) => (delta > 0 ? 1 - Math.exp(-delta * speed) : 1);

type Parked = {
  place: Group;
  lamps: MeshStandardMaterial[];
  tails: MeshStandardMaterial[];
  flare: SpriteMaterial;
  // middle of the body and the lamps, in the car's own metres
  middle: number;
  lamp: Vector2;
  // seconds since the switch was used
  switched: number;
  lit: boolean;
  on: number;
};

export async function carPark(): Promise<Build> {
  const models = await Promise.all(
    TOUR.map(async (id) => {
      try {
        return await loadCar(id, "light");
      } catch (error) {
        console.error(`The model of ${id} could not be loaded, so its bay stays empty.`, error);
        return null;
      }
    }),
  );
  return function* ({ ground: paper }) {
    const scene = new Scene();
    const camera = new PerspectiveCamera(40, 1, 0.3, 60);
    camera.rotation.x = -Math.PI / 2;
    const sun = new DirectionalLight(0xffffff, 1);
    const sky = new HemisphereLight(0xffffff, 0xffffff, 1);
    scene.add(sun, sun.target, sky);
    const around = daylight();
    let litBy: Texture | undefined;
    yield;

    let repaint = true;
    const paint = painting(() => (repaint = true));
    yield;
    const shadow = new WebGLRenderTarget(1024, 576, { depthBuffer: false });
    const ground = tarmac(paper, paint, shadow.texture);
    scene.add(ground.mesh);
    yield;

    const flarePicture = radial();
    const cars: (Parked | null)[] = [];
    for (const model of models) {
      cars.push(model && parkCar(model, flarePicture));
      const car = cars.at(-1);
      if (car) scene.add(car.place);
      yield;
    }

    // sun shadows: the cars pressed flat onto the ground, away from the sun
    const away = { value: new Vector2() };
    const flat = new ShaderMaterial({
      uniforms: { away },
      vertexShader: `uniform vec2 away;
void main() {
  vec4 at = modelMatrix * vec4( position, 1.0 );
  at.xz += away * max( at.y, 0.0 );
  gl_Position = projectionMatrix * viewMatrix * vec4( at.x, 0.5, at.z, 1.0 );
}`,
      fragmentShader: "void main() { gl_FragColor = vec4( 1.0 ); }",
      side: DoubleSide,
      depthTest: false,
    });
    const above = new OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
    above.position.y = 20;
    above.rotation.x = -Math.PI / 2;
    above.layers.set(CASTERS);

    let renderer: WebGLRenderer;
    let width = 1;
    let height = 1;
    let layout: ParkLayout;
    let castAt = "";
    let room = 0;
    const eye = { x: 0, z: 0 };
    const at = { x: 0, z: 0 };
    let k = 0;
    let dive: { i: number; t: number; done: () => void; told: boolean } | null = null;

    function lay() {
      repaint = false;
      room = park.room;
      layout = layOut(width, height, park.room, paint.measured);
      const { half, row, turned } = layout;
      ground.lay(layout);
      cars.forEach((car, i) => {
        if (!car) return;
        const across = bayAt(layout, i);
        const ahead = (row.tail + row.nose) / 2 - car.middle;
        car.place.position.set(turned ? ahead : across, 0, turned ? across : ahead);
        car.place.rotation.y = turned ? Math.PI / 2 : 0;
        ground.uniforms.lamps.value[i].set(car.lamp.x, ahead + car.lamp.y);
      });
      Object.assign(above, { left: -half.x, right: half.x, top: half.z, bottom: -half.z });
      above.updateProjectionMatrix();
      castAt = "";
      park.place?.(layout);
    }

    // a frustum through the edges of the window
    function look(delta: number) {
      const { half } = layout;
      const { pointer } = park;
      const step = ease(delta, 4);
      eye.x = mix(eye.x, (pointer?.x ?? 0) * LEAN.x, step);
      eye.z = mix(eye.z, (pointer?.y ?? mix(0.8, -0.8, k)) * LEAN.z, step);

      let size = 1;
      let fall = 0;
      const to = dive && cars[dive.i];
      if (dive && to) {
        fall = dive.t * dive.t * (1.6 - 0.6 * dive.t);
        size = Math.pow(1.1 / Math.min(half.x, half.z), fall);
        at.x = to.place.position.x;
        at.z = to.place.position.z;
      }
      const closer = 1 - size;
      const [x, z] = [at.x * closer, at.z * closer];
      const high = 1.5 + (EYE - 1.5) * size;
      const [ex, ez] = [x + eye.x * size, z + eye.z * size];
      camera.position.set(ex, high, ez);
      camera.updateMatrixWorld();
      const near = camera.near / high;
      camera.projectionMatrix.makePerspective(
        (x - half.x * size - ex) * near,
        (x + half.x * size - ex) * near,
        (ez - z + half.z * size) * near,
        (ez - z - half.z * size) * near,
        camera.near,
        camera.far,
        camera.coordinateSystem,
      );
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }

    park.dive = (i, done) => {
      if (!dive) dive = { i, t: 0, done, told: false };
    };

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
      },
      update({ progress, delta }) {
        k = progress;
        if (repaint || room !== park.room) lay();
        if (dive) {
          dive.t = Math.min(1, dive.t + (delta > 0 ? delta / DIVE : 1));
          if (dive.t === 1 && !dive.told) {
            dive.told = true;
            dive.done();
          }
        }

        const light = lightAt(k);
        const { uniforms } = ground;
        uniforms.sun.value.fromArray(light.sun);
        uniforms.sky.value.fromArray(light.sky);
        uniforms.day.value = light.day;
        // the cars never go as dark as the ground
        sky.color.fromArray(light.sky).lerp(NIGHT, 1 - light.day);
        sky.groundColor.copy(sky.color).multiplyScalar(0.6);
        sky.intensity = 1.6;
        sun.color.fromArray(light.sun);
        sun.intensity = 2.6;
        scene.environmentIntensity = mix(0.38, 0.85, light.day);

        const { height: up, x, z } = sunAt(k);
        sun.position.set(-x * Math.cos(up), Math.sin(up), -z * Math.cos(up)).multiplyScalar(20);
        const long = 1 / Math.tan(up);
        away.value.set(x * long, z * long);
        uniforms.soft.value = 0.04 + 0.09 * long;

        cars.forEach((car, i) => {
          if (!car) return;
          const lit = k >= switchesOn(i) || park.over === i || dive?.i === i;
          if (lit !== car.lit) {
            car.lit = lit;
            car.switched = 0;
          }
          car.switched = delta > 0 ? car.switched + delta : FLICKER_SECONDS;
          car.on = lit ? flicker(car.switched) : Math.min(car.on, Math.max(0, 1 - car.switched * 4));
          uniforms.on.value[i] = car.on;
          for (const lamp of car.lamps) lamp.emissiveIntensity = car.on * 1.8;
          for (const tail of car.tails) tail.emissiveIntensity = car.on * 1.3;
          car.flare.opacity = car.on * mix(0.75, 0.3, light.day);
        });
        look(delta);
        park.passed?.(k);
      },
      before() {
        const key = `${away.value.x.toFixed(3)} ${away.value.y.toFixed(3)}`;
        // no sun, no shadows
        if (key === castAt || ground.uniforms.sun.value.x < 0.001) return;
        castAt = key;
        scene.overrideMaterial = flat;
        renderer.setRenderTarget(shadow);
        renderer.render(scene, above);
        renderer.setRenderTarget(null);
        scene.overrideMaterial = null;
      },
      shown(onScreen) {
        if (onScreen || !dive?.told) return;
        dive = null;
      },
      resize(paneWidth, paneHeight) {
        width = paneWidth;
        height = paneHeight;
        shadow.setSize(1024, Math.round((1024 * height) / width));
        lay();
      },
      dispose() {
        park.dive = null;
        litBy?.dispose();
        for (const item of [shadow, flat, flarePicture, paint.names, paint.words, ground.mesh.geometry, ground.mesh.material]) {
          item.dispose();
        }
        for (const car of cars) {
          for (const material of car ? [...car.lamps, ...car.tails, car.flare] : []) material.dispose();
        }
      },
    };
  };
}

function parkCar({ object }: CarModel, picture: Texture): Parked {
  const place = new Group();
  place.add(object);
  place.updateMatrixWorld(true);
  const { lamps, tails } = ownLamps(object);
  const body = new Box3();
  object.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    if (CASTS.test(part.name)) part.layers.enable(CASTERS);
    if (part.name.endsWith("__paint")) body.expandByObject(part);
  });
  const at = headlight(object);
  const flare = new SpriteMaterial({
    map: picture,
    color: 0xdce8ff,
    blending: AdditiveBlending,
    depthWrite: false,
    opacity: 0,
  });
  for (const side of [-1, 1]) {
    const sprite = new Sprite(flare);
    sprite.position.set(at.x * side, at.y + 0.1, at.z + 0.15);
    sprite.scale.setScalar(1.5);
    place.add(sprite);
  }
  return {
    place,
    lamps,
    tails,
    flare,
    middle: (body.min.z + body.max.z) / 2,
    lamp: new Vector2(at.x, at.z),
    switched: FLICKER_SECONDS,
    lit: false,
    on: 0,
  };
}

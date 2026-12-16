import {
  Color,
  DataTexture,
  DataUtils,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Group,
  HalfFloatType,
  HemisphereLight,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  type Texture,
} from "three";
import { getCar } from "@/content/cars";
import { distanceOf, finishOf, RACERS } from "@/lib/race";
import { race } from "@/store/race";
import { coatOf } from "../cars/coat";
import { hasModel, loadCar, type CarModel } from "../cars/models";
import { lettering } from "../lettering";
import type { Build } from "../view";
import { NOISE_GLSL } from "./showroom/plan";

// The cars stand still and the road moves under them.

const LANE = 3.4;
const COUNT = RACERS.length;
const ROAD = LANE * COUNT;
const laneX = (i: number) => (i - (COUNT - 1) / 2) * LANE;
const CAR = { wide: 1.15, high: 1.35, long: 2.45 };
const GRID = { from: -3.2, to: 7.8 };
const BAND = 2.5;
const AXLE = 1.35;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (delta: number, speed: number) => (delta > 0 ? 1 - Math.exp(-delta * speed) : 1);

// -1 bottom, 1 top
const roof = { value: 1 };
const FAR_GLSL = `uniform float roof;
varying vec2 vHigh;
float farOff( vec3 at ) {
  float behind = distance( cameraPosition, at ) - length( cameraPosition );
  return max( smoothstep( 14.0, 80.0, behind ), smoothstep( roof - 0.3, roof, vHigh.x / vHigh.y ) );
}`;

export async function raceStrip(): Promise<Build> {
  const models = await Promise.all(
    RACERS.map(async ({ id }) => {
      if (!hasModel(id)) return null;
      try {
        return await loadCar(id, "light");
      } catch (error) {
        console.error(`The model of ${id} could not be loaded, so its lane stays empty.`, error);
        return null;
      }
    }),
  );
  return function* ({ ground }) {
    const scene = new Scene();
    scene.background = ground;
    const camera = new PerspectiveCamera(40, 1, 0.5, 400);
    const sun = new DirectionalLight(0xfff6ea, 1.9);
    sun.position.set(-9, 13, 8);
    scene.add(new HemisphereLight(0xffffff, 0xb9c0ca, 0.75), sun);
    const around = daylight();
    let litBy: Texture | undefined;
    yield;

    const road = roadway(ground);
    const start = startGrid();
    scene.add(road.mesh, start.mesh);
    yield;
    const times = timeSheet();
    const bands = RACERS.map((racer, i) => {
      const band = finishBand(i, times);
      scene.add(band.mesh);
      return { ...band, from: finishOf(racer) };
    });
    yield;

    const cars: { model: CarModel; place: Group }[] = [];
    const dark: MeshBasicMaterial[] = [];
    for (const [i, model] of models.entries()) {
      const place = new Group();
      place.position.x = laneX(i);
      scene.add(place);
      if (model) {
        place.add(model.object);
        const cast = castShadow(model.object);
        if (cast) {
          place.add(cast);
          dark.push(cast.material as MeshBasicMaterial);
        }
        cars[i] = { model, place };
      }
      yield;
    }

    // camera

    let width = 1;
    let height = 1;
    let up = 0.4;
    let pitch = 0.3;
    const now = { far: 0, x: 0, y: 0 };
    const box = { left: 0, right: 0, low: 0, high: 0 };

    function seenFrom(far: number, spots: readonly number[], ahead: number) {
      const [sin, cos] = [Math.sin(pitch), Math.cos(pitch)];
      box.left = box.low = Infinity;
      box.right = box.high = -Infinity;
      spots.forEach((z, i) => {
        for (const x of [laneX(i) - CAR.wide, laneX(i) + CAR.wide]) {
          for (const y of [0, CAR.high]) {
            for (const end of [z - CAR.long, z + CAR.long + ahead]) {
              const depth = far - y * sin - end * cos;
              const over = y * cos - end * sin;
              // keep it in front of the camera
              if (depth < 1) {
                box.left = box.low = -99;
                box.right = box.high = 99;
                return;
              }
              box.left = Math.min(box.left, x / depth);
              box.right = Math.max(box.right, x / depth);
              box.low = Math.min(box.low, over / depth);
              box.high = Math.max(box.high, over / depth);
            }
          }
        }
      });
    }

    function aim(spots: readonly number[], ahead: number, delta: number) {
      const { free } = race;
      const top = free.bottom > free.top ? free.top : 0;
      roof.value = width < height ? 1 - (2 * top) / height : 1.4;
      const room = Math.max(80, (free.bottom > free.top ? free.bottom : height) - top);
      const across = ((2 * up * width) / height) * 0.93;
      const down = ((2 * up * room) / height) * 0.92;
      let [near, far] = [4, 140];
      for (let i = 0; i < 18; i++) {
        const half = (near + far) / 2;
        seenFrom(half, spots, ahead);
        if (box.right - box.left <= across && box.high - box.low <= down) far = half;
        else near = half;
      }
      seenFrom(far, spots, ahead);
      const pixels = height / (2 * up);
      const covers = (box.high - box.low) * pixels;
      const bottom = top + room - (room - covers) * 0.45;
      const x = ((box.left + box.right) / 2) * pixels;
      const y = height / 2 - box.low * pixels - bottom;
      const step = now.far === 0 ? 1 : ease(delta, 9);
      now.far = mix(now.far, far, step);
      now.x = mix(now.x, x, step);
      now.y = mix(now.y, y, step);

      camera.position.set(0, Math.sin(pitch) * now.far, Math.cos(pitch) * now.far);
      camera.lookAt(0, 0, 0);
      camera.setViewOffset(width, height, now.x, now.y, width, height);
      camera.updateMatrixWorld();
    }

    return {
      scene,
      camera,
      prepare(renderer) {
        const maker = new PMREMGenerator(renderer);
        litBy = maker.fromEquirectangular(around).texture;
        maker.dispose();
        around.dispose();
        scene.environment = litBy;
      },
      update({ delta }) {
        const t = Math.max(0, race.t);
        const gone = RACERS.map((racer) => distanceOf(racer, t));
        const middle = (Math.max(...gone) + Math.min(...gone)) / 2;
        const spots = gone.map((metres) => metres - middle);
        cars.forEach(({ model, place }, i) => {
          place.position.z = spots[i];
          model.roll(gone[i], 0);
        });

        // motion blur
        const before = RACERS.map((racer) => distanceOf(racer, Math.max(0, t - 1 / 60)));
        road.uniforms.blur.value = delta > 0 ? middle - (Math.max(...before) + Math.min(...before)) / 2 : 0;
        road.uniforms.moved.value = middle;
        road.uniforms.gone.value = gone;
        start.mesh.position.z = (GRID.from + GRID.to) / 2 - middle;
        bands.forEach(({ mesh, uniforms, from }, i) => {
          const long = gone[i] - from - CAR.long + 0.9;
          mesh.visible = long > 0.05;
          uniforms.ends.value = [from - middle, long];
          uniforms.paint.value = coatOf(RACERS[i].id).color;
        });
        aim(spots, Math.max(0, 1 - middle / 4) * (GRID.to - CAR.long - 1.6), delta);
      },
      resize(paneWidth, paneHeight) {
        width = paneWidth;
        height = paneHeight;
        const tall = width < height;
        up = tall ? 0.42 : 0.36;
        pitch = tall ? 0.62 : 0.34;
        camera.aspect = width / height;
        camera.fov = (Math.atan(up) * 360) / Math.PI;
        now.far = 0;
      },
      dispose() {
        litBy?.dispose();
        start.picture.dispose();
        times.dispose();
        for (const { mesh } of [road, start, ...bands]) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        for (const material of dark) material.dispose();
      },
    };
  };
}

const VERTEX = `varying vec3 vAt;
varying vec2 vUv2, vHigh;
void main() {
  vec4 at = modelMatrix * vec4( position, 1.0 );
  vAt = at.xyz;
  vUv2 = uv;
  gl_Position = projectionMatrix * viewMatrix * at;
  vHigh = gl_Position.yw;
}`;

function roadway(paper: Color) {
  const uniforms = {
    roof,
    paper: { value: paper },
    moved: { value: 0 },
    blur: { value: 0 },
    gone: { value: RACERS.map(() => 0) },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: `uniform vec3 paper;
uniform float moved, blur;
uniform float gone[ ${COUNT} ];
varying vec3 vAt;
${NOISE_GLSL}
${FAR_GLSL}
// length of line between 0 and r (2.8 m every 7 m)
float lines( float r ) { return floor( r / 7.0 ) * 2.8 + min( mod( r, 7.0 ), 2.8 ); }
void main() {
  float r = vAt.z + moved;
  float x = vAt.x;
  float edge = ${(ROAD / 2).toFixed(2)};
  vec2 fine = vec2( fwidth( x ), fwidth( vAt.z ) );
  float off = farOff( vAt );
  float fast = clamp( blur * 2.6, 0.0, 1.0 );

  float grain = noise( vec2( x * 9.0, r * 7.0 ) ) * 0.6 + noise( vec2( x * 23.0, r * 19.0 ) ) * 0.4;
  float streak = noise( vec2( x * 7.0, r * 0.11 ) ) * 0.5 + noise( vec2( x * 24.0, r * 0.2 ) ) * 0.5;
  // smaller than a pixel it would flicker
  float texture1 = mix( mix( grain, 0.5, clamp( fine.y * 9.0, 0.0, 1.0 ) ), streak, fast ) - 0.5;

  float on = 1.0 - smoothstep( edge + 0.55 - fine.x, edge + 0.55 + fine.x, abs( x ) );
  vec3 tar = vec3( 0.575, 0.612, 0.665 ) * ( 1.0 + texture1 * 0.2 );
  tar = mix( tar, vec3( 0.7, 0.735, 0.785 ), smoothstep( edge + 0.1 - fine.x, edge + 0.1 + fine.x, abs( x ) ) );

  // skid marks
  float lane = clamp( floor( x / ${LANE.toFixed(2)} + ${(COUNT / 2).toFixed(1)} ), 0.0, ${(COUNT - 1).toFixed(1)} );
  int which = int( lane + 0.5 );
  float own = x - ( lane - ${((COUNT - 1) / 2).toFixed(1)} ) * ${LANE.toFixed(2)};
  float track = 1.0 - smoothstep( 0.1, 0.17 + fine.x, abs( abs( own ) - 0.8 ) );
  float from = r + ${AXLE.toFixed(2)};
  float reach = 9.0 + 5.0 * hash( vec2( lane, 3.7 ) );
  float mark = step( 0.0, from ) * step( from, gone[ which ] ) * ( 1.0 - smoothstep( reach * 0.25, reach, from ) );
  tar *= 1.0 - 0.82 * track * mark * ( 0.75 + 0.5 * texture1 );

  // lane dashes
  float spread = max( blur, fine.y ) + 1e-3;
  float dash = ( lines( r + 1000.0 * 7.0 + spread * 0.5 ) - lines( r + 1000.0 * 7.0 - spread * 0.5 ) ) / spread;
  float between = abs( fract( x / ${LANE.toFixed(2)} + ${(COUNT / 2).toFixed(1)} + 0.5 ) - 0.5 ) * ${LANE.toFixed(2)};
  float inner = step( abs( x ), edge - 1.0 );
  float white = dash * inner * ( 1.0 - smoothstep( 0.07, 0.07 + fine.x, between ) ) * min( 1.0, 0.14 / fine.x );
  white = max( white, ( 1.0 - smoothstep( 0.08, 0.08 + fine.x, abs( abs( x ) - edge ) ) ) * min( 1.0, 0.16 / fine.x ) );
  tar = mix( tar, vec3( 0.97 ), white * 0.94 );

  vec3 plain = paper * ( 1.0 + ( fast * ( streak - 0.5 ) * 0.05 ) );
  vec3 color = mix( plain, tar, on );
  gl_FragColor = vec4( mix( color, paper, off ), 1.0 );
  #include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(500, 500).rotateX(-Math.PI / 2), material);
  mesh.position.y = -0.02;
  return { mesh, uniforms };
}

function startGrid() {
  const metre = 2048 / ROAD;
  const long = GRID.to - GRID.from;
  const picture = lettering(2048, Math.round(long * metre), (pen, font) => {
    const at = (z: number) => (z - GRID.from) * metre;
    pen.lineWidth = 0.1 * metre;
    for (const [i, { id }] of RACERS.entries()) {
      const middle = (laneX(i) + ROAD / 2) * metre;
      pen.strokeRect(middle - 1.35 * metre, at(-2.8), 2.7 * metre, 5.6 * metre);
      const { short } = getCar(id);
      let size = 1.75 * metre;
      do pen.font = font((size -= 4));
      while (pen.measureText(short).width > 2.95 * metre);
      pen.fillText(short, middle, at(4.9));
    }
    pen.fillRect(0, at(3), 2048, 0.26 * metre);
  });
  const material = new ShaderMaterial({
    uniforms: { roof, picture: { value: picture } },
    vertexShader: VERTEX,
    fragmentShader: `uniform sampler2D picture;
varying vec3 vAt;
varying vec2 vUv2;
${FAR_GLSL}
void main() {
  gl_FragColor = vec4( vec3( 0.012, 0.016, 0.024 ), texture2D( picture, vUv2 ).r * 0.9 * ( 1.0 - farOff( vAt ) ) );
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(ROAD, long).rotateX(-Math.PI / 2), material);
  mesh.position.y = -0.012;
  mesh.renderOrder = -2;
  return { mesh, picture };
}

const timeSheet = () =>
  lettering(512, 256 * COUNT, (pen, font) => {
    pen.font = font(230);
    RACERS.forEach(({ seconds }, i) => pen.fillText(seconds.toFixed(1), 256, (i + 0.54) * 256));
  });

function finishBand(i: number, times: Texture) {
  const uniforms = {
    roof,
    times: { value: times },
    paint: { value: new Color() },
    ends: { value: [0, 0] },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `uniform float ends[ 2 ];
varying vec3 vAt;
varying vec2 vOn, vHigh;
void main() {
  vOn = vec2( position.x, ( position.z + 0.5 ) * ends[ 1 ] );
  vAt = vec3( position.x * ${BAND.toFixed(2)} + ${laneX(i).toFixed(2)}, -0.006, ends[ 0 ] + vOn.y );
  gl_Position = projectionMatrix * viewMatrix * vec4( vAt, 1.0 );
  vHigh = gl_Position.yw;
}`,
    fragmentShader: `uniform sampler2D times;
uniform vec3 paint;
varying vec3 vAt;
varying vec2 vOn;
${FAR_GLSL}
void main() {
  // stretched, to look right from low down
  vec2 at = vec2( vOn.x * 1.06 + 0.5, 1.0 - ( vOn.y - 0.45 ) / 2.3 );
  float inside = step( 0.0, at.x ) * step( at.x, 1.0 ) * step( 0.0, at.y ) * step( at.y, 1.0 );
  float ink = texture2D( times, vec2( at.x, ( at.y + ${(COUNT - 1 - i).toFixed(1)} ) / ${COUNT.toFixed(1)} ) ).r * inside;
  // dark text on pale paint
  float pale = smoothstep( 0.4, 0.55, dot( paint, vec3( 0.2126, 0.7152, 0.0722 ) ) );
  vec3 color = mix( paint, mix( vec3( 0.98 ), vec3( 0.012, 0.016, 0.024 ), pale ), ink );
  color *= 1.0 - 0.45 * pale * smoothstep( 0.478, 0.485, abs( vOn.x ) );
  gl_FragColor = vec4( color, 1.0 - farOff( vAt ) );
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
  // positions are set in the shader
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, uniforms };
}

// sun shadow
function castShadow(car: Group) {
  let cast: Mesh | undefined;
  car.traverse((part) => {
    if (!(part instanceof Mesh) || !part.name.endsWith("__shadow")) return;
    const material = (part.material as MeshBasicMaterial).clone();
    material.opacity = 0.4;
    cast = new Mesh(part.geometry, material);
    cast.position.set(0.85, 0.001, part.position.z - 0.35);
    cast.scale.set(1.12, 1, 1);
  });
  return cast;
}

// daylight environment map
function daylight() {
  const [width, height] = [256, 128];
  const soft = (value: number, from: number, to: number, edge: number) =>
    Math.min(1, Math.max(0, (value - from) / edge)) * Math.min(1, Math.max(0, (to - value) / edge));
  const data = new Uint16Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    // elevation and azimuth in degrees
    const up = ((row + 0.5) / height - 0.5) * 180;
    for (let column = 0; column < width; column++) {
      const round = ((column + 0.5) / width) * 360 - 180;
      let light = up > 0 ? mix(0.5, 0.26, Math.min(1, up / 25)) : mix(0.3, 0.14, Math.min(1, -up / 30));
      light += 0.9 * soft(up, 1, 9, 3);
      light += 3 * soft(up, 58, 78, 4) * soft(Math.abs(((round + 360) % 90) - 45), -1, 32, 5);
      light += 2.2 * soft(round, -150, -30, 10) * soft(up, 30, 42, 4);
      light += 1.4 * soft(round, 40, 140, 12) * soft(up, 24, 44, 6);
      const i = (row * width + column) * 4;
      data[i] = DataUtils.toHalfFloat(light * 0.97);
      data[i + 1] = DataUtils.toHalfFloat(light);
      data[i + 2] = DataUtils.toHalfFloat(light * 1.05);
      data[i + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

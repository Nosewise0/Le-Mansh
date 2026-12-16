import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import { getCar, type CarId } from "@/content/cars";
import { STOPS, TOUR } from "@/content/tour";
import { getShowroom } from "@/store/showroom";
import { coatOf, onCoatChange } from "../../cars/coat";
import { STRIPES_GLSL } from "../../cars/materials";
import { BAY_WALL, bayOf, GRAIN_GLSL, HALF, UNMIRRORED } from "./plan";

// Opens and shuts at different distances, so it doesn't flicker on the edge.
const OPENS = 0.62;
const SHUTS = 0.38;

const COUNT = 14;
const PITCH = BAY_WALL.width / COUNT;
const STACK = 0.1;
const WALL_OUT = 0.3;
const BLADES_OUT = 0.65;
// seconds
const WAIT = 0.6;
const SLIDES = 0.9;
const OPEN_FOR = WAIT + SLIDES;

type Bay = {
  id: CarId;
  place: number;
  open: boolean;
  clock: number;
  glow: Color;
  white: number;
  stripes: { value: number };
  wall: ShaderMaterial;
  pool: ShaderMaterial;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function bayWalls() {
  const group = new Group();
  const clocks = new Float32Array(TOUR.length);
  const ways = new Float32Array(TOUR.length).fill(1);
  const uniforms = { clocks: { value: clocks }, ways: { value: ways } };
  const names = nameSheet();

  // blades

  const blade = new BoxGeometry(PITCH - 0.012, BAY_WALL.height, 0.05).translate(0, BAY_WALL.height / 2, 0);
  const shape = new InstancedBufferGeometry();
  shape.setIndex(blade.index);
  for (const key of ["position", "normal", "uv"]) shape.setAttribute(key, blade.getAttribute(key));
  const total = COUNT * TOUR.length;
  const homes = new Float32Array(total);
  const bayOfBlade = new Float32Array(total * 3);
  for (let i = 0; i < total; i++) {
    const place = Math.floor(i / COUNT);
    const { side, z } = bayOf(place);
    homes[i] = ((i % COUNT) + 0.5) * PITCH - BAY_WALL.width / 2;
    bayOfBlade.set([place, side, z + BAY_WALL.shift], i * 3);
  }
  shape.setAttribute("home", new InstancedBufferAttribute(homes, 1));
  shape.setAttribute("bay", new InstancedBufferAttribute(bayOfBlade, 3));
  shape.instanceCount = total;

  const steel = new MeshStandardMaterial({ color: 0x2a231d, roughness: 0.5, metalness: 0.6, emissive: 0x050403 });
  steel.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const f = (value: number) => value.toFixed(4);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float home;
attribute vec3 bay;
uniform float clocks[ ${TOUR.length} ];
uniform float ways[ ${TOUR.length} ];
float springy( float s ) {
  s = max( s, 0.0 );
  return 1.0 - exp( -5.5 * s ) * ( cos( 7.0 * s ) + 0.786 * sin( 7.0 * s ) );
}`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `int which = int( bay.x + 0.5 );
float clock = clocks[ which ];
float along = home * bay.y * ways[ which ] + ${f(BAY_WALL.width / 2)};
float side = home < 0.0 ? -1.0 : 1.0;
float angle = -side * 1.5 * springy( clock - along * 0.055 );
mat2 spin = mat2( cos( angle ), -sin( angle ), sin( angle ), cos( angle ) );
vec3 objectNormal = normal;
objectNormal.xz = spin * normal.xz;
objectNormal = vec3( -bay.y * objectNormal.z, objectNormal.y, bay.y * objectNormal.x );`,
      )
      .replace(
        "#include <begin_vertex>",
        `float slid = clamp( ( clock - ${f(WAIT)} ) / ${f(SLIDES)}, 0.0, 1.0 );
slid = slid * slid * ( 3.0 - 2.0 * slid );
float away = abs( home );
float edge = slid * ${f(BAY_WALL.width / 2 - (COUNT / 2) * STACK)};
float stacked = edge + floor( away / ${f(PITCH)} ) * ${f(STACK)} + ${f(STACK / 2)};
vec2 flatAt = spin * position.xz;
float x = side * ( slid > 0.0 ? max( away, stacked ) : away ) + flatAt.x;
vec3 transformed = vec3( bay.y * ( ${f(HALF - BLADES_OUT)} - flatAt.y ), position.y, bay.z + bay.y * x );`,
      );
  };
  const blades = new Mesh(shape, steel);
  // size is set in the shader
  blades.frustumCulled = false;
  group.add(blades);

  // light walls

  const sheet = new PlaneGeometry(BAY_WALL.width, BAY_WALL.height);
  const floor = new PlaneGeometry(BAY_WALL.width * 1.5, 9);
  const bays: Bay[] = TOUR.map((id, place) => {
    const { side, z } = bayOf(place);
    const glow = new Color(0);
    const light = { value: coatOf(id).light.clone() };
    const stripes = { value: 0 };
    const wall = new ShaderMaterial({
      uniforms: { light, power: { value: 0 }, names: { value: names }, row: { value: place }, stripes },
      vertexShader: `varying vec2 vAt;
void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: `uniform vec3 light;
uniform float power, row, stripes;
uniform sampler2D names;
varying vec2 vAt;
${STRIPES_GLSL}
void main() {
  vec2 p = ( vAt - 0.5 ) * vec2( ${BAY_WALL.width.toFixed(2)}, ${BAY_WALL.height.toFixed(2)} );
  float lit = 0.92 - 0.3 * dot( vAt - 0.5, vAt - 0.5 ) * 2.0;
  vec2 joint = abs( fract( vec2( p.x / 1.68, p.y / 1.7 ) + vec2( 0.5, 0.5 ) ) - 0.5 );
  lit *= 1.0 - 0.14 * ( 1.0 - smoothstep( 0.004, 0.012, min( joint.x, joint.y ) ) );
  // dark name on pale paint
  float pale = smoothstep( 0.45, 0.62, dot( light, vec3( 0.2126, 0.7152, 0.0722 ) ) );
  float band = mix( 1.0, stripeAt( vec2( p.x, p.y + 2.55 ) ), stripes );
  vec3 color = light * lit * mix( 1.0, 0.82, pale ) * mix( 0.035, 1.0, band );
  pale *= band;
  vec2 at = vec2( p.x / 7.0 + 0.5, ( p.y - 0.75 ) / 1.75 + 0.5 );
  float inside = step( abs( at.x - 0.5 ), 0.5 ) * step( abs( at.y - 0.5 ), 0.5 );
  float name = texture2D( names, vec2( at.x, ( at.y + ${(TOUR.length - 1).toFixed(1)} - row ) / ${TOUR.length.toFixed(1)} ) ).r * inside;
  color = mix( color, mix( vec3( 0.98, 0.97, 0.94 ), vec3( 0.006, 0.01, 0.02 ), pale ), name );
  gl_FragColor = vec4( mix( vec3( 0.011, 0.009, 0.0075 ), color, power ), 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
      // transparent only for the draw order
      transparent: true,
    });
    const lit = new Mesh(sheet, wall);
    lit.renderOrder = -1;
    lit.position.set(side * (HALF - WALL_OUT), BAY_WALL.height / 2, z + BAY_WALL.shift);
    lit.rotation.y = (-side * Math.PI) / 2;

    const pool = new ShaderMaterial({
      uniforms: { glow: { value: glow } },
      vertexShader: `varying vec2 vAt;
void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: `uniform vec3 glow;
varying vec2 vAt;
void main() {
  float out1 = vAt.y;
  float wide = smoothstep( 0.0, 0.22 + 0.2 * ( 1.0 - out1 ), 0.5 - abs( vAt.x - 0.5 ) );
  gl_FragColor = vec4( glow * wide * out1 * out1 * 0.17, 1.0 );
  #include <colorspace_fragment>
}`,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const ground = new Mesh(floor, pool);
    ground.position.set(side * (HALF - 4.5), 0.002, z + BAY_WALL.shift);
    ground.rotation.set(-Math.PI / 2, 0, (-side * Math.PI) / 2);
    ground.layers.set(UNMIRRORED);
    ground.renderOrder = 1;
    group.add(lit, ground);
    return { id, place, open: false, clock: 0, glow, white: 0, stripes, wall, pool };
  });

  return {
    group,
    glows: bays.map(({ glow }) => glow),
    stripes: bays.map(({ stripes }) => stripes),
    stop: onCoatChange((id) => {
      const bay = bays.find((bay) => bay.id === id);
      if (bay) tint(bay);
    }),
    // stop = scroll in stops, way = 1 in, -1 out
    set(stop: number, way: number, ready: (place: number) => boolean, delta: number) {
      let moving = false;
      const overview = Math.max(1 - stop, stop - (STOPS - 2));
      for (const bay of bays) {
        const near = ready(bay.place) ? Math.max(1 - Math.abs(stop - bay.place - 1), overview) : 0;
        const was = bay.open;
        if (near > OPENS) bay.open = true;
        else if (near < SHUTS) bay.open = false;
        if (bay.open !== was && (bay.clock === 0 || bay.clock === OPEN_FOR)) ways[bay.place] = -way;

        const look = getShowroom().walls[bay.id] ?? "match";
        for (const [now, to, put] of [
          [bay.white, look === "white" ? 1 : 0, (to: number) => (bay.white = to)],
          [bay.stripes.value, look === "stripes" ? 1 : 0, (to: number) => (bay.stripes.value = to)],
        ] as const) {
          if (now === to) continue;
          moving = true;
          const next = delta > 0 ? now + (to - now) * (1 - Math.exp(-delta * 6)) : to;
          put(Math.abs(to - next) < 0.004 ? to : next);
          tint(bay);
        }

        const goal = bay.open ? OPEN_FOR : 0;
        if (bay.clock !== goal) {
          moving = true;
          const step = delta > 0 ? delta : OPEN_FOR;
          bay.clock = bay.open ? Math.min(goal, bay.clock + step) : Math.max(goal, bay.clock - step);
        }
        clocks[bay.place] = bay.clock;
        const power = clamp((bay.clock - 0.1) / 0.7);
        bay.wall.uniforms.power.value = power;
        bay.glow.copy(bay.wall.uniforms.light.value as Color).multiplyScalar(power * (1 - 0.45 * bay.stripes.value));
      }
      return moving;
    },
    dispose: () => names.dispose(),
  };
}

const WHITE = new Color(0xffffff);

function tint(bay: Bay) {
  (bay.wall.uniforms.light.value as Color).copy(coatOf(bay.id).light).lerp(WHITE, bay.white);
}

function nameSheet() {
  const [width, height] = [1024, 256];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height * TOUR.length;
  const pen = canvas.getContext("2d")!;
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 4;
  const family = getComputedStyle(document.body).fontFamily;
  const draw = () => {
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.fillStyle = "#fff";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    TOUR.forEach((id, row) => {
      const name = getCar(id).short;
      let size = 270;
      do pen.font = `700 expanded ${(size -= 6)}px ${family}`;
      while (pen.measureText(name).width > width * 0.94);
      pen.fillText(name, width / 2, (row + 0.54) * height);
    });
    texture.needsUpdate = true;
  };
  draw();
  // the font may still be loading
  void document.fonts.load(`700 100px ${family}`).then(draw, () => {});
  return texture;
}

import {
  BoxGeometry,
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshStandardMaterial,
} from "three";
import { NAME_OUTLINES } from "@/content/logo";
import { WALL } from "./opening";
import { HALF, ROOF_GLSL } from "./plan";

const COUNT = 48;
const PITCH = (HALF * 2) / COUNT;
const THICK = 0.06;
const STACK = 0.085;
const NAME_WIDTH = 15.6;
const NAME_FOOT = 3.3;

// One blade, instanced. The shader places each one from t.
export function bladeWall() {
  const name = nameTexture();
  const blade = new BoxGeometry(PITCH - 0.014, 1, THICK);
  blade.translate(0, 0.5, 0);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(blade.index);
  for (const key of ["position", "normal", "uv"]) geometry.setAttribute(key, blade.getAttribute(key));
  const homes = Float32Array.from({ length: COUNT }, (_, i) => (i + 0.5) * PITCH - HALF);
  geometry.setAttribute("home", new InstancedBufferAttribute(homes, 1));
  geometry.instanceCount = COUNT;

  const uniforms = {
    t: { value: 0 },
    click: { value: 0 },
    hover: { value: 0 },
    lean: { value: 0 },
    light: { value: 0 },
    nameMap: { value: name.texture },
  };
  const material = new MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.42, metalness: 0.75 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const f = (value: number) => value.toFixed(4);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float home;
uniform float t, click, hover, lean;
varying vec2 vPlate;
varying float vFront, vTurned;

// ease with a little overshoot
float springy( float s ) {
  s = max( s, 0.0 );
  return 1.0 - exp( -4.6 * s ) * ( cos( 7.0 * s ) + 0.657 * sin( 7.0 * s ) );
}
float roofAt( float x ) { return ${ROOF_GLSL}; }`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `float side = home < click ? -1.0 : 1.0;
float away = abs( home - click );
float turned = springy( t - ${f(WALL.turn)} - away * ${f(WALL.perMetre)} );
float near = ( home - hover ) / 1.1;
float angle = -side * ( 1.5708 * turned + lean * 0.6 * exp( -near * near ) * ( 1.0 - turned ) );
mat2 spin = mat2( cos( angle ), -sin( angle ), sin( angle ), cos( angle ) );
vec3 objectNormal = normal;
objectNormal.xz = spin * normal.xz;`,
      )
      .replace(
        "#include <begin_vertex>",
        `// The curtain: its edge leaves the click and gathers every blade it meets.
float slid = clamp( ( t - ${f(WALL.slide)} ) / ${f(WALL.slideFor)}, 0.0, 1.0 );
slid = slid * slid * ( 3.0 - 2.0 * slid );
float room = ${f(HALF)} - side * click;
float edge = slid * ( room - room / ${f(PITCH)} * ${f(STACK)} );
float stacked = edge + floor( away / ${f(PITCH)} ) * ${f(STACK)} + ${f(STACK / 2)};
float x = click + side * ( slid > 0.0 ? max( away, stacked ) : away );
vec3 transformed = position;
transformed.xz = spin * position.xz;
transformed.x += x;
transformed.y *= roofAt( transformed.x ) - 0.02;
vPlate = vec2( home + position.x, transformed.y );
vFront = step( 0.5, normal.z );
vTurned = clamp( turned, 0.0, 1.0 );`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D nameMap;
uniform float light;
varying vec2 vPlate;
varying float vFront, vTurned;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float seam = abs( fract( vPlate.y + 0.5 ) - 0.5 );
diffuseColor.rgb *= mix( 0.45, 1.0, smoothstep( 0.008, 0.03, seam ) );
float x = vPlate.x;
float below = max( ${ROOF_GLSL} - vPlate.y, 0.0 );
totalEmissiveRadiance += vec3( 1.0, 0.94, 0.84 ) * vFront * ( 0.16 * exp( -below * 1.5 ) + 0.012 ) * ( 0.7 + 0.3 * smoothstep( 0.0, 0.03, seam ) );
vec2 at = vec2( vPlate.x / ${f(NAME_WIDTH)} + 0.5, ( vPlate.y - ${f(NAME_FOOT)} ) / ${f(NAME_WIDTH * name.ratio)} );
float lit = texture2D( nameMap, at ).r * step( abs( at.x - 0.5 ), 0.5 ) * step( abs( at.y - 0.5 ), 0.5 ) * vFront;
totalEmissiveRadiance += vec3( 0.96, 0.95, 0.92 ) * lit * ( 1.0 - vTurned ) * mix( 0.5, 1.0, smoothstep( 0.0, 0.02, seam ) );
totalEmissiveRadiance += vec3( 1.0, 0.96, 0.9 ) * light * vTurned * 0.16;`,
      );
  };
  const mesh = new Mesh(geometry, material);
  // size is set in the shader
  mesh.frustumCulled = false;
  mesh.position.z = 0.1;
  return { mesh, uniforms, name: name.texture };
}

function nameTexture() {
  const lean = Math.tan((12 * Math.PI) / 180);
  const foot = 216;
  const loops = NAME_OUTLINES.map((loop) => loop.map(([x, y]) => [x + (y - foot) * lean, y] as const));
  const xs = loops.flat().map(([x]) => x);
  const ys = loops.flat().map(([, y]) => y);
  const [left, right, top, bottom] = [Math.min(...xs) - 2, Math.max(...xs) + 2, Math.min(...ys) - 2, Math.max(...ys) + 2];
  const ratio = (bottom - top) / (right - left);

  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = Math.round(2048 * ratio);
  const pen = canvas.getContext("2d")!;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.width / (right - left);
  pen.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
  pen.fillStyle = "#fff";
  pen.beginPath();
  for (const loop of loops) {
    loop.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
    pen.closePath();
  }
  pen.fill();
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 4;
  return { texture, ratio };
}

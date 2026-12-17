import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Matrix4, type Texture } from "three";
import { getCar } from "@/content/cars";
import { TOUR } from "@/content/tour";
import { lettering } from "../../lettering";
import { GRAIN_GLSL, NOISE_GLSL, UNMIRRORED } from "../showroom/plan";

// The cars drive along +z, the wall stands at x = WALL.

export const WALL = 3.6;
const COUNT = TOUR.length;

// left of the front everything has the new colour
const NEW_GLSL = `uniform vec3 before, after;
uniform float front;
float isNew( float z, float y ) { return 1.0 - smoothstep( front - 0.1, front + 0.1, z - ( y - 1.0 ) * 0.2 ); }`;

export function paintedRoom(sharp: boolean) {
  const cell = sharp ? { wide: 2048, high: 340, size: 285 } : { wide: 1024, high: 170, size: 142 };
  // in letter sizes
  const widths = TOUR.map(() => 3);
  const names = lettering(cell.wide, cell.high * COUNT, (pen, font) => {
    pen.font = font(cell.size);
    TOUR.forEach((id, i) => {
      const { short } = getCar(id);
      pen.fillText(short, cell.wide / 2, (i + 0.5) * cell.high);
      widths[i] = pen.measureText(short).width / cell.size;
    });
  });
  const wide = (cell.wide / cell.size).toFixed(4);
  const high = (cell.high / cell.size).toFixed(4);

  const shared = {
    before: { value: new Color(0) },
    after: { value: new Color(0) },
    front: { value: -99 },
  };
  const uniforms = {
    ...shared,
    names: { value: names },
    // car number, -1 is none
    wasName: { value: -1 },
    isName: { value: -1 },
    // middle, base and letter size
    wasAt: { value: new Vector3(0, 2, 1) },
    isAt: { value: new Vector3(0, 2, 1) },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vAt;
void main() {
  vec4 at = modelMatrix * vec4( position, 1.0 );
  vAt = at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`,
    fragmentShader: `uniform sampler2D names;
uniform float wasName, isName;
uniform vec3 wasAt, isAt;
varying vec3 vAt;
${NOISE_GLSL}
${NEW_GLSL}
float letters( vec2 p, float name, vec3 at ) {
  vec2 q = ( p - at.xy ) / at.z;
  // the base of the letters is 0.35 under the middle
  vec2 spot = vec2( q.x / ${wide} + 0.5, ( q.y - 0.35 ) / ${high} + 0.5 );
  vec2 slope = fwidth( p ) / at.z / vec2( ${wide}, ${high} * ${COUNT.toFixed(1)} );
  vec2 inside = step( vec2( 0.0 ), spot ) * step( spot, vec2( 1.0 ) );
  vec2 uv = vec2( spot.x, 1.0 - ( name + 1.0 - spot.y ) / ${COUNT.toFixed(1)} );
  return inside.x * inside.y * step( -0.5, name ) * textureGrad( names, uv, vec2( slope.x, 0.0 ), vec2( 0.0, slope.y ) ).r;
}
void main() {
  vec2 p = vAt.zy;
  float fresh = isNew( p.x, p.y );
  vec3 light = mix( before, after, fresh );

  // folds in the cloth
  float wave = p.x / 0.27 + 0.35 * noise( vec2( p.x * 0.8, 3.0 ) );
  float fold = 0.5 + 0.5 * sin( wave * 6.2832 );
  fold = mix( 0.5, fold, 1.0 - smoothstep( 0.25, 0.8, fwidth( wave ) ) );
  fold *= 0.85 + 0.3 * noise( vec2( p.x * 1.7, 7.0 ) );

  // the slash
  float off = p.y - ( 1.66 + 0.2 * p.x );
  float tall = max( 0.2, 0.74 + 0.035 * p.x );
  float fine = fwidth( off ) + 0.004;
  float burns = smoothstep( 0.0, 0.03, max( light.r, max( light.g, light.b ) ) );
  float lit = burns * ( 1.0 - smoothstep( tall - fine, tall + fine, abs( off ) ) );
  float away = max( abs( off ) - tall, 0.0 );
  float glow = exp( -away * ( off > 0.0 ? 0.85 : 1.5 ) ) * 0.26 * exp( -abs( p.x ) * 0.09 );

  vec3 cloth = vec3( 0.016, 0.018, 0.021 ) * exp( -max( p.y - 2.0, 0.0 ) * 0.28 );
  vec3 color = ( cloth + light * glow ) * ( 0.18 + 0.95 * fold );
  color = mix( color, light * ( 0.8 + 0.2 * fold ), lit );
  color *= smoothstep( -0.25, 0.3, p.y );

  float ink = mix( letters( p, wasName, wasAt ), letters( p, isName, isAt ), step( 0.5, fresh ) );
  vec3 letter = mix( vec3( 0.74, 0.76, 0.8 ) * ( 0.86 + 0.14 * fold ), vec3( 0.003, 0.004, 0.008 ), lit );
  color = mix( color, letter, ink );
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
  });
  const wall = new Mesh(new PlaneGeometry(90, 40).rotateY(-Math.PI / 2).translate(0, 19.9, 0), material);
  wall.position.x = WALL;
  return { wall, names, uniforms, shared, widths };
}

type Shared = ReturnType<typeof paintedRoom>["shared"];

export function wetFloor(shared: Shared, picture: Texture, toPicture: Matrix4) {
  const material = new ShaderMaterial({
    uniforms: { ...shared, picture: { value: picture }, toPicture: { value: toPicture } },
    vertexShader: `uniform mat4 toPicture;
varying vec4 vPicture;
varying vec3 vAt;
void main() {
  vec4 at = modelMatrix * vec4( position, 1.0 );
  vAt = at.xyz;
  vPicture = toPicture * at;
  gl_Position = projectionMatrix * viewMatrix * at;
}`,
    fragmentShader: `uniform sampler2D picture;
varying vec3 vAt;
varying vec4 vPicture;
${NOISE_GLSL}
${NEW_GLSL}
void main() {
  vec2 p = vAt.zx;
  float near = ${WALL.toFixed(1)} - p.y;
  vec3 light = mix( before, after, isNew( p.x, 0.0 ) );
  vec3 eye = normalize( cameraPosition - vAt );
  float wet = smoothstep( 0.25, 0.75, noise( p * 0.45 + 3.0 ) * 0.7 + noise( p * 1.7 ) * 0.3 );
  vec2 uv = vPicture.xy / vPicture.w;
  uv.x += ( noise( p * vec2( 3.0, 1.2 ) ) - 0.5 ) * 0.004;
  uv.y += ( noise( p * vec2( 5.0, 2.0 ) ) - 0.5 ) * 0.005;
  float smear = mix( 0.02, 0.011, wet );
  vec3 mirrored = vec3( 0.0 );
  float total = 0.0;
  for ( int i = 0; i < 7; i++ ) {
    float k = float( i ) / 3.0 - 1.0;
    float weight = 1.0 - 0.7 * abs( k );
    mirrored += pow( min( texture2D( picture, uv + vec2( k * 0.002, k * smear ), 2.3 ).rgb, vec3( 0.86 ) ), vec3( 2.2 ) ) * weight;
    total += weight;
  }
  mirrored /= total;
  float grazing = pow( 1.0 - max( eye.y, 0.0 ), 3.0 );
  vec3 color = vec3( 0.005, 0.0055, 0.0065 ) * ( 0.8 + 0.4 * noise( p * 16.0 ) );
  color += light * 0.1 * exp( -near * 0.42 ) * ( 0.8 + 0.2 * wet );
  color += mirrored * mix( 0.16, 0.7, grazing ) * mix( 0.6, 1.0, wet );
  // dark towards the visitor
  color *= 1.0 - 0.8 * smoothstep( 3.5, 9.5, near );
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(90, 60).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), material);
  mesh.position.y = -0.012;
  mesh.layers.set(UNMIRRORED);
  return mesh;
}

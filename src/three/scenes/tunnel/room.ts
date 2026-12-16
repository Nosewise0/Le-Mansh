import { BackSide, BoxGeometry, Group, Mesh, PlaneGeometry, ShaderMaterial, type Texture } from "three";
import { lettering } from "../../lettering";
import { GRAIN_GLSL } from "../showroom/plan";

const ROOM = { half: 13, high: 9, from: 34, to: -26 };
const FAN = { y: 3.3, radius: 3 };

const AT = `varying vec3 vAt;
varying vec2 vUv2;
void main() {
  vec4 at = modelMatrix * vec4( position, 1.0 );
  vAt = at.xyz;
  vUv2 = uv;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;

// The walls go on below the floor, that's the reflection.
export function room() {
  const uniforms = {
    front: { value: 99 },
    glow: { value: 0 },
    turned: { value: 0 },
  };
  const FRONT_GLSL = `uniform float front, glow;
float frontAt( float z, float wide ) { return glow * exp( -abs( z - front ) * wide ); }`;

  const walls = new Mesh(
    new BoxGeometry(ROOM.half * 2, ROOM.high * 2, ROOM.from - ROOM.to).translate(0, 0, (ROOM.from + ROOM.to) / 2),
    new ShaderMaterial({
      uniforms,
      side: BackSide,
      vertexShader: AT,
      fragmentShader: `${FRONT_GLSL}
uniform float turned;
varying vec3 vAt;
void main() {
  float y = abs( vAt.y );
  bool end = vAt.z < ${(ROOM.to + 0.01).toFixed(2)};
  float deep = smoothstep( 14.0, ${ROOM.to.toFixed(1)}, vAt.z );
  vec3 color = mix( vec3( 0.0012, 0.0052, 0.018 ), vec3( 0.0005, 0.0018, 0.0075 ), smoothstep( 0.0, ${ROOM.high.toFixed(1)}, y ) );
  color += vec3( 0.0012, 0.008, 0.028 ) * exp( -y * 0.55 );
  // panel joints
  float fine = fwidth( vAt.z ) + 1e-4;
  float joint = 1.0 - smoothstep( 0.0, fine + 0.02, abs( fract( vAt.z / 4.0 ) - 0.5 ) * 4.0 );
  if ( ! end ) {
    color *= 1.0 - 0.45 * joint * min( 1.0, 0.04 / fine );
    color *= 1.0 + 1.6 * deep;
    color += vec3( 0.05, 0.16, 0.5 ) * frontAt( vAt.z, 1.3 );
  } else {
    vec2 at = vec2( vAt.x, y - ${FAN.y.toFixed(2)} ) / ${FAN.radius.toFixed(2)};
    float r = length( at );
    float soft = fwidth( r ) * 1.5;
    float angle = atan( at.y, at.x );
    // nine blades
    float blade = fract( ( angle + turned + r * 0.55 ) / 6.283185 * 9.0 );
    float shape = smoothstep( 0.0, 0.06, blade ) * smoothstep( 0.78, 0.7, blade );
    float inside = 1.0 - smoothstep( 1.0 - soft, 1.0, r );
    float hub = 1.0 - smoothstep( 0.24 - soft, 0.24, r );
    vec3 metal = vec3( 0.018, 0.07, 0.2 ) * ( 0.25 + 1.5 * pow( 1.0 - blade, 2.0 ) ) * ( 0.6 + 0.6 * r );
    vec3 fan = mix( vec3( 0.0006, 0.003, 0.012 ), metal, shape );
    fan = mix( fan, vec3( 0.02, 0.06, 0.16 ) * ( 1.2 - 3.0 * r ), hub );
    color = mix( vec3( 0.002, 0.009, 0.03 ) + vec3( 0.01, 0.05, 0.16 ) * exp( -max( r - 1.0, 0.0 ) * 3.2 ), fan, inside );
    // ring lamp
    color += vec3( 0.2, 0.5, 1.0 ) * ( 1.0 - smoothstep( 0.012, 0.02 + soft, abs( r - 1.05 ) ) );
    color += vec3( 0.04, 0.12, 0.4 ) * glow * exp( -abs( front - vAt.z ) * 0.4 );
  }
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
    }),
  );
  walls.renderOrder = -4;

  const floor = new Mesh(
    new PlaneGeometry(ROOM.half * 2, ROOM.from - ROOM.to)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, (ROOM.from + ROOM.to) / 2),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: AT,
      fragmentShader: `${FRONT_GLSL}
varying vec3 vAt;
// antialiased line
float stroke( float off, float wide ) {
  float fine = fwidth( off );
  return ( 1.0 - smoothstep( wide * 0.5, wide * 0.5 + fine, abs( off ) ) ) * min( 1.0, wide / fine + 0.25 );
}
void main() {
  vec2 p = vAt.xz;
  vec3 eye = normalize( cameraPosition - vAt );
  float hides = mix( 0.94, 0.62, pow( 1.0 - max( eye.y, 0.0 ), 2.0 ) );
  float r = length( p );
  vec3 color = vec3( 0.0012, 0.0085, 0.028 ) * ( 1.0 + 0.9 * smoothstep( 9.0, 1.0, r ) );

  // belt
  vec2 in1 = vec2( 1.2, 3.5 ) - abs( p );
  vec2 fine = fwidth( p );
  float belt = smoothstep( 0.0, fine.x, in1.x ) * smoothstep( 0.0, fine.y, in1.y );
  color = mix( color, vec3( 0.0006, 0.0008, 0.0014 ), belt );
  hides = mix( hides, 0.93, belt );
  float rim = max( stroke( in1.x, 0.012 ) * step( 0.0, in1.y ), stroke( in1.y, 0.012 ) * step( 0.0, in1.x ) );

  // turntable
  float ring = stroke( r - 4.1, 0.035 );
  float turn = atan( p.y, p.x ) / 6.283185 * 24.0;
  float across = ( fract( turn ) - 0.5 ) * 6.283185 / 24.0 * r;
  float mark = stroke( across, 0.035 ) * step( 4.35, r ) * step( r, 4.75 );
  float lines = max( max( ring, mark ) * 0.55, rim * 0.3 );
  color = mix( color, vec3( 0.2, 0.36, 0.68 ), lines );
  hides = max( hides, lines );

  color += vec3( 0.06, 0.2, 0.6 ) * frontAt( vAt.z, 1.8 );
  gl_FragColor = vec4( color, hides );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
    }),
  );
  floor.renderOrder = -1;

  const group = new Group();
  group.add(walls, floor);
  return { group, uniforms };
}

export function bigFigure(text: string) {
  const high = 512;
  const edges = (pen: CanvasRenderingContext2D) => {
    const box = pen.measureText(text);
    return {
      width: box.actualBoundingBoxRight + box.actualBoundingBoxLeft,
      height: box.actualBoundingBoxAscent + box.actualBoundingBoxDescent,
      left: box.actualBoundingBoxLeft,
      top: box.actualBoundingBoxAscent,
    };
  };
  const ruler = document.createElement("canvas").getContext("2d")!;
  ruler.font = `700 expanded 400px ${getComputedStyle(document.body).fontFamily}`;
  const size = edges(ruler);
  const wide = Math.ceil((high * size.width) / size.height);
  const picture: Texture = lettering(wide, high, (pen, font) => {
    pen.font = font(400);
    pen.textBaseline = "alphabetic";
    const { width, height, left, top } = edges(pen);
    pen.save();
    pen.translate(3, 3);
    pen.scale((wide - 6) / width, (high - 6) / height);
    pen.fillText(text, left, top);
    pen.restore();
  });
  const uniforms = {
    picture: { value: picture },
    amount: { value: 0 },
    lifted: { value: 0.6 },
  };
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `uniform float lifted;
varying float vUp;
varying vec2 vUv2;
void main() {
  // the lower half is the reflection
  float up = position.y * 2.0 * ( 1.0 + lifted );
  vUp = up;
  vUv2 = uv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4( position.x, up, 0.0, 1.0 );
}`,
    fragmentShader: `uniform sampler2D picture;
uniform float amount, lifted;
varying float vUp;
varying vec2 vUv2;
void main() {
  float at = abs( vUp ) - lifted;
  float ink = at > 0.0 && at < 1.0 ? texture2D( picture, vec2( vUv2.x, at ) ).r : 0.0;
  vec3 color = mix( vec3( 0.022, 0.1, 0.32 ), vec3( 0.16, 0.31, 0.6 ), at );
  gl_FragColor = vec4( color, ink * amount * ( vUp < 0.0 ? 0.6 : 0.96 ) );
  #include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return { mesh, uniforms, shape: wide / high, picture };
}

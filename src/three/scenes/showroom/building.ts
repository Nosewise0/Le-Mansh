import {
  BackSide,
  BoxGeometry,
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  ExtrudeGeometry,
  Group,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  Shape,
  SphereGeometry,
} from "three";
import { lightLine } from "./lines";
import { FRAME, GRAIN_GLSL, HALF, RIDGE, roofAt, WING } from "./plan";

export function frame() {
  const group = new Group();
  const arch = new Shape();
  arch.moveTo(-FRAME.half, 0);
  arch.lineTo(-FRAME.half, FRAME.eaves);
  arch.lineTo(0, FRAME.ridge);
  arch.lineTo(FRAME.half, FRAME.eaves);
  arch.lineTo(FRAME.half, 0);
  arch.lineTo(HALF, 0);
  arch.lineTo(HALF, roofAt(HALF));
  arch.lineTo(0, RIDGE);
  arch.lineTo(-HALF, roofAt(HALF));
  arch.lineTo(-HALF, 0);
  const steel = new MeshStandardMaterial({ color: 0x3a342d, roughness: 0.55, metalness: 0.4, emissive: 0x0d0b09 });
  group.add(new Mesh(new ExtrudeGeometry(arch, { depth: FRAME.depth, bevelEnabled: false }), steel));

  const front = FRAME.depth + 0.04;
  const outline = lightLine(
    [[0, FRAME.ridge], [FRAME.half, FRAME.eaves], [FRAME.half, WING.height], [WING.end, WING.height]],
    { width: 0.17 },
  );
  outline.mesh.position.z = front;
  const under = lightLine([[0, RIDGE - 0.28], [HALF - 0.8, roofAt(HALF - 0.8) - 0.28]], { width: 0.1, reach: 3, glow: 0.5 });
  under.mesh.position.z = 0.75;
  group.add(outline.mesh, under.mesh);
  return group;
}

// the rooms behind the glass are faked in the shader
export function wings() {
  const group = new Group();
  const length = WING.end - FRAME.half;
  const glass = new ShaderMaterial({
    vertexShader: `varying vec3 vAt;
void main() {
  vec4 at = modelMatrix * vec4( position, 1.0 );
  vAt = at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`,
    fragmentShader: `varying vec3 vAt;
const vec3 ROOM = vec3( 8.0, 3.9, 6.0 );
void main() {
  vec3 ray = normalize( vAt - cameraPosition );
  float x = abs( vAt.x ) - ${FRAME.half.toFixed(2)};
  float go = ray.x * sign( vAt.x );
  float back = ROOM.z / max( -ray.z, 1e-4 );
  float level = ( ray.y > 0.0 ? ROOM.y - vAt.y : -vAt.y ) / ( abs( ray.y ) < 1e-4 ? 1e-4 : ray.y );
  float side = ( ( go > 0.0 ? ceil( x / ROOM.x ) : floor( x / ROOM.x ) ) * ROOM.x - x ) / ( abs( go ) < 1e-4 ? 1e-4 : go );
  float far = min( back, min( level, side ) );
  vec3 hit = vec3( x + go * far, vAt.y + ray.y * far, -ray.z * far / ROOM.z );
  float up = clamp( hit.y / ROOM.y, 0.0, 1.0 );
  vec3 warm = vec3( 1.0, 0.93, 0.82 );
  vec3 color;
  if ( far == back ) color = warm * mix( 0.045, 0.34, pow( up, 1.5 ) ) * ( 0.88 + 0.12 * step( 0.03, fract( hit.x / 2.0 ) ) );
  else if ( far == side ) color = warm * mix( 0.03, 0.2, up );
  else if ( ray.y > 0.0 ) color = warm * ( 0.16 + 0.6 * smoothstep( 0.1, 0.03, abs( hit.z - 0.55 ) ) );
  else color = warm * 0.035 * ( 1.0 + hit.z );
  color = color * 0.8 + vec3( 0.004, 0.007, 0.012 );
  float bar = abs( fract( x / 2.0 + 0.5 ) - 0.5 ) * 2.0;
  color *= 0.12 + 0.88 * smoothstep( 0.035, 0.035 + fwidth( bar ) * 1.5, bar );
  color *= 0.3 + 0.7 * smoothstep( 0.02, 0.12, vAt.y );
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
  });
  const roof = new MeshStandardMaterial({ color: 0x24211d, roughness: 0.6, metalness: 0.3, emissive: 0x080706 });
  const pane = new PlaneGeometry(length, WING.height);
  const eaves = new BoxGeometry(length, 0.45, FRAME.depth);
  for (const side of [-1, 1]) {
    const middle = side * (FRAME.half + length / 2);
    const window = new Mesh(pane, glass);
    window.position.set(middle, WING.height / 2, 0);
    const edge = new Mesh(eaves, roof);
    edge.position.set(middle, WING.height - 0.225, FRAME.depth / 2);
    group.add(window, edge);
  }
  return group;
}

export function sky() {
  const material = new ShaderMaterial({
    vertexShader: `varying vec3 vAt;
void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: `varying vec3 vAt;
void main() {
  float up = max( normalize( vAt ).y, 0.0 );
  gl_FragColor = vec4( mix( vec3( 0.0011, 0.0075, 0.02 ), vec3( 0.0006, 0.0021, 0.0065 ), smoothstep( 0.0, 0.45, up ) ), 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
    side: BackSide,
    depthWrite: false,
  });
  const mesh = new Mesh(new SphereGeometry(140, 24, 16), material);
  mesh.renderOrder = -1;
  return mesh;
}

// environment map, with lamps brighter than white
export function surroundings() {
  const [width, height] = [256, 128];
  const data = new Uint16Array(width * height * 4);
  const soft = (value: number, from: number, to: number, edge: number) =>
    Math.min(1, Math.max(0, (value - from) / edge)) * Math.min(1, Math.max(0, (to - value) / edge));
  for (let row = 0; row < height; row++) {
    // elevation and azimuth in degrees
    const up = ((row + 0.5) / height - 0.5) * 180;
    for (let column = 0; column < width; column++) {
      const round = ((column + 0.5) / width) * 360 - 180;
      const building = soft(round, -160, -20, 12);
      const front = soft(round, 35, 145, 16);
      let light = up > 0 ? 0.035 : 0.012;
      light += 2.4 * building * soft(up, 6, 13, 3);
      light += 0.25 * building * soft(up, 0, 30, 8);
      light += 3.2 * soft(up, 62, 74, 4) * soft(Math.abs(((round + 360) % 60) - 30), 8, 40, 5);
      light += 1.5 * front * soft(up, 26, 46, 8);
      light += 1.1 * (soft(round, -20, 25, 10) + soft(Math.abs(round), 158, 200, 10)) * soft(up, 12, 34, 6);
      const i = (row * width + column) * 4;
      data[i] = DataUtils.toHalfFloat(light);
      data[i + 1] = DataUtils.toHalfFloat(light * 0.99);
      data[i + 2] = DataUtils.toHalfFloat(light * 1.0 + 0.006);
      data[i + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

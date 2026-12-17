import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  ShadowMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Matrix4,
  type Texture,
} from "three";
import { GRAIN_GLSL, NOISE_GLSL, UNMIRRORED } from "../showroom/plan";

export const BACK = -12;
export const LAMPS = 7;

// the colours of the stripes, on the letters and on the floor
export const STRIPES = { sky: 0x5ba8ec, blue: 0x0c4ea6, red: 0xd2101e };

// x, z and brightness of each lamp
export const LAMP_GLSL = `uniform vec3 lamps[${LAMPS}];
float lampAt( vec2 p ) {
  float sum = 0.0;
  for ( int i = 0; i < ${LAMPS}; i++ ) {
    vec2 d = p - lamps[i].xy;
    sum += lamps[i].z * exp( -dot( d, d ) / 4.2 );
  }
  return min( sum, 1.3 );
}`;

const PLACE_GLSL = `varying vec3 vAt;
void main() {
  vec4 at = modelMatrix * vec4( position, 1.0 );
  vAt = at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;

export type Lamps = { value: Vector3[] };

export function backWall(lamps: Lamps) {
  const material = new ShaderMaterial({
    uniforms: { lamps },
    vertexShader: PLACE_GLSL,
    fragmentShader: `varying vec3 vAt;
${NOISE_GLSL}
${LAMP_GLSL}
void main() {
  float rib = vAt.x / 0.42;
  float fold = 0.5 + 0.5 * sin( rib * 6.2832 );
  fold = mix( 0.5, fold, 1.0 - smoothstep( 0.25, 0.8, fwidth( rib ) ) );
  float glow = 0.0;
  for ( int i = 0; i < ${LAMPS}; i++ ) glow += lamps[i].z * exp( -pow( ( vAt.x - lamps[i].x ) / 5.0, 2.0 ) );
  vec3 color = vec3( 0.0105, 0.0125, 0.018 ) * ( 0.25 + 0.9 * fold ) * ( 0.35 + 0.3 * min( glow, 2.6 ) );
  color *= exp( -vAt.y * 0.1 ) * smoothstep( -0.1, 0.5, vAt.y );
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(120, 40).translate(0, 20, 0), material);
  mesh.position.z = BACK;
  return mesh;
}

export function hallFloor(lamps: Lamps, picture: Texture, toPicture: Matrix4) {
  const uniforms = {
    lamps,
    picture: { value: picture },
    toPicture: { value: toPicture },
    // nose x, z and the way it looks
    nose: { value: new Vector4(0, 99, 0, 1) },
    beam: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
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
uniform vec4 nose;
uniform float beam;
varying vec3 vAt;
varying vec4 vPicture;
${NOISE_GLSL}
${LAMP_GLSL}
void main() {
  vec2 p = vAt.xz;
  vec3 eye = normalize( cameraPosition - vAt );
  float cloud = noise( p * 0.5 + 3.0 ) * 0.65 + noise( p * 1.9 ) * 0.35;
  float wet = smoothstep( 0.25, 0.75, cloud );
  vec2 uv = vPicture.xy / vPicture.w;
  uv.x += ( noise( p * vec2( 1.5, 5.0 ) ) - 0.5 ) * 0.005;
  uv.y += ( noise( p * vec2( 2.0, 4.0 ) ) - 0.5 ) * 0.005;
  float smear = mix( 0.014, 0.007, wet );
  vec3 mirrored = vec3( 0.0 );
  float total = 0.0;
  for ( int i = 0; i < 7; i++ ) {
    float k = float( i ) / 3.0 - 1.0;
    float weight = 1.0 - 0.7 * abs( k );
    mirrored += pow( min( texture2D( picture, uv + vec2( k * 0.0015, k * smear ), 1.8 ).rgb, vec3( 0.9 ) ), vec3( 2.2 ) ) * weight;
    total += weight;
  }
  mirrored /= total;
  float grazing = pow( 1.0 - max( eye.y, 0.0 ), 3.0 );
  float rough = 0.72 + 0.4 * cloud + 0.16 * noise( p * 22.0 );
  vec3 color = vec3( 0.0115, 0.0125, 0.0155 ) * rough;
  color += vec3( 0.042, 0.045, 0.052 ) * lampAt( p ) * rough;

  // two headlights, as one wide beam
  vec2 d = p - nose.xy;
  float ahead = dot( d, nose.zw );
  float aside = abs( d.x * nose.w - d.y * nose.z );
  float wide = 0.75 + max( ahead, 0.0 ) * 0.36;
  float light = smoothstep( -0.1, 0.7, ahead ) * ( 1.0 - smoothstep( wide * 0.8, wide, aside ) ) * exp( -max( ahead, 0.0 ) * 0.3 );
  color += vec3( 0.075, 0.08, 0.09 ) * light * beam * rough;

  color += mirrored * mix( 0.14, 0.62, grazing ) * mix( 0.55, 1.0, wet );
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(120, 60).rotateX(-Math.PI / 2), material);
  mesh.position.y = -0.012;
  mesh.layers.set(UNMIRRORED);

  const shade = new Mesh(new PlaneGeometry(60, 40).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.72 }));
  shade.receiveShadow = true;
  shade.renderOrder = 3;
  shade.layers.set(UNMIRRORED);
  return { mesh, shade, uniforms };
}

// a soft shaft of light under a lamp
export function lampShaft(lamp: Vector3) {
  const material = new ShaderMaterial({
    uniforms: { lamp: { value: lamp } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: `varying vec3 vFrom;
varying vec3 vOut;
varying float vDown;
void main() {
  vDown = 1.0 - uv.y;
  vec4 at = viewMatrix * modelMatrix * vec4( position, 1.0 );
  vFrom = -at.xyz;
  vOut = normalMatrix * normal;
  gl_Position = projectionMatrix * at;
}`,
    fragmentShader: `uniform vec3 lamp;
varying vec3 vFrom;
varying vec3 vOut;
varying float vDown;
void main() {
  float face = abs( dot( normalize( vFrom ), normalize( vOut ) ) );
  float alpha = pow( face, 3.0 ) * ( 1.0 - smoothstep( 0.0, 0.95, vDown ) ) * 0.11 * lamp.z;
  gl_FragColor = vec4( vec3( 0.86, 0.92, 1.0 ) * alpha, 1.0 );
}`,
  });
  const mesh = new Mesh(new CylinderGeometry(0.2, 1.75, 8, 40, 1, true).translate(0, 4, 0), material);
  mesh.layers.set(UNMIRRORED);
  mesh.renderOrder = 5;
  return mesh;
}

const FLAT_GLSL = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4( position, 1.0 );
}`;

const onFloor = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };

// a painted line on the floor
export function floorLine(width: number, length: number) {
  const material = new ShaderMaterial({
    ...onFloor,
    vertexShader: FLAT_GLSL,
    fragmentShader: `varying vec2 vUv;
void main() {
  gl_FragColor = vec4( vec3( 0.42, 0.44, 0.47 ), 0.75 );
  #include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(width, length).rotateX(-Math.PI / 2), material);
  mesh.layers.set(UNMIRRORED);
  mesh.renderOrder = 1;
  return mesh;
}

// the parking space the car is on its way to
export function parkingSpace() {
  const size = new Vector2(2.5, 5.3);
  const shown = { value: 0 };
  const material = new ShaderMaterial({
    ...onFloor,
    uniforms: { shown, size: { value: size } },
    vertexShader: FLAT_GLSL,
    fragmentShader: `uniform float shown;
uniform vec2 size;
varying vec2 vUv;
void main() {
  vec2 edge = ( 0.5 - abs( vUv - 0.5 ) ) * size;
  float line = 1.0 - smoothstep( 0.075, 0.075 + fwidth( edge.x ) + fwidth( edge.y ), min( edge.x, edge.y ) );
  gl_FragColor = vec4( vec3( 0.86, 0.88, 0.91 ), line * shown );
  #include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(size.x, size.y).rotateX(-Math.PI / 2), material);
  mesh.position.y = 0.004;
  mesh.layers.set(UNMIRRORED);
  mesh.renderOrder = 2;
  return { mesh, shown };
}

// Three stripes the car leaves behind.
const POINTS = 420;
const APART = 0.14;
const WIDE = 0.29;

export function carTrail() {
  const places = new BufferAttribute(new Float32Array(POINTS * 6), 3).setUsage(DynamicDrawUsage);
  // how far along, and which side
  const along = new BufferAttribute(new Float32Array(POINTS * 4), 2).setUsage(DynamicDrawUsage);
  const corners: number[] = [];
  for (let i = 0; i < POINTS - 1; i++) {
    const a = i * 2;
    corners.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", places);
  geometry.setAttribute("along", along);
  geometry.setIndex(corners);
  const uniforms = {
    total: { value: 0 },
    sky: { value: new Color(STRIPES.sky) },
    blue: { value: new Color(STRIPES.blue) },
    red: { value: new Color(STRIPES.red) },
  };
  const material = new ShaderMaterial({
    ...onFloor,
    side: DoubleSide,
    uniforms,
    vertexShader: `attribute vec2 along;
varying vec2 vAlong;
void main() {
  vAlong = along;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: `uniform float total;
uniform vec3 sky, blue, red;
varying vec2 vAlong;
void main() {
  float s = vAlong.y * 1.5 + 1.5;
  float fine = fwidth( s );
  vec3 color = mix( red, blue, smoothstep( 1.0 - fine, 1.0 + fine, s ) );
  color = mix( color, sky, smoothstep( 2.0 - fine, 2.0 + fine, s ) );
  float old = total - vAlong.x;
  float alpha = 0.92 * ( 1.0 - smoothstep( 16.0, ${(POINTS * APART * 0.6).toFixed(1)}, old ) );
  alpha *= 1.0 - smoothstep( 3.0 - 2.0 * fine, 3.0, s );
  gl_FragColor = vec4( color * 0.85, alpha );
  #include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.y = 0.006;
  mesh.frustumCulled = false;
  mesh.layers.set(UNMIRRORED);
  mesh.renderOrder = 2;

  let count = 0;
  const last = new Vector2(NaN, NaN);
  let lastYaw = 0;
  let lifted = false;
  // "far back" is too old to see
  const FAR_BACK = -1e5;
  const put = (i: number, x: number, z: number, yaw: number, at = uniforms.total.value) => {
    const sx = Math.cos(yaw) * WIDE;
    const sz = -Math.sin(yaw) * WIDE;
    places.setXYZ(i * 2, x - sx, 0, z - sz);
    places.setXYZ(i * 2 + 1, x + sx, 0, z + sz);
    along.setXY(i * 2, at, -1);
    along.setXY(i * 2 + 1, at, 1);
  };
  return {
    mesh,
    // the next stripe starts somewhere else
    lift() {
      lifted = count > 0;
    },
    clear() {
      count = 0;
      lifted = false;
      uniforms.total.value = 0;
      geometry.setDrawRange(0, 0);
    },
    add(x: number, z: number, yaw: number) {
      const moved = count > 0 && !lifted ? Math.hypot(x - last.x, z - last.y) : APART;
      if (moved < APART) return;
      if (count > POINTS - 3) {
        // forget the oldest quarter
        const drop = POINTS / 4;
        places.array.copyWithin(0, drop * 6);
        along.array.copyWithin(0, drop * 4);
        count -= drop;
      }
      if (lifted) {
        put(count++, last.x, last.y, lastYaw, FAR_BACK);
        put(count++, x, z, yaw, FAR_BACK);
        lifted = false;
      }
      uniforms.total.value += moved;
      last.set(x, z);
      lastYaw = yaw;
      put(count++, x, z, yaw);
      geometry.setDrawRange(0, Math.max(0, count - 1) * 6);
      places.needsUpdate = along.needsUpdate = true;
    },
  };
}

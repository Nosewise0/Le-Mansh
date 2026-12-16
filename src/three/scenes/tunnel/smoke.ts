import {
  AdditiveBlending,
  BufferAttribute,
  DataTexture,
  DoubleSide,
  FloatType,
  InstancedBufferGeometry,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
} from "three";
import { POINTS, type Threads } from "./air";

export const shared = {
  now: { value: 0 },
  pane: { value: new Vector2(1, 1) },
  front: { value: 99 },
  // px
  thick: { value: 1.5 },
};

const ribbon = (() => {
  let made: InstancedBufferGeometry | undefined;
  return (count: number) => {
    if (!made) {
      made = new InstancedBufferGeometry();
      const corners = new Float32Array(POINTS * 2 * 3);
      const order: number[] = [];
      for (let n = 0; n < POINTS; n++) {
        corners.set([n, -1, 0, n, 1, 0], n * 6);
        if (n < POINTS - 1) order.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 2, n * 2 + 1, n * 2 + 3);
      }
      made.setAttribute("position", new BufferAttribute(corners, 3));
      made.setIndex(order);
    }
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", made.getAttribute("position"));
    geometry.setIndex(made.getIndex());
    geometry.instanceCount = count;
    return geometry;
  };
})();

export function smoke(threads: Threads, plume = false) {
  const picture = (type: typeof FloatType | typeof UnsignedByteType, data: Float32Array | Uint8Array) => {
    const made = new DataTexture(data as Uint8Array<ArrayBuffer>, POINTS, threads.count, RGBAFormat, type);
    made.needsUpdate = true;
    return made;
  };
  const places = picture(FloatType, threads.places);
  const looks = picture(UnsignedByteType, threads.looks);
  const uniforms = { ...shared, places: { value: places }, looks: { value: looks }, amount: { value: 0 } };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `uniform sampler2D places, looks;
uniform float now, thick, front;
uniform vec2 pane;
varying float vSide, vLight, vSpeed;
void main() {
  int n = int( position.x );
  vec4 at = texelFetch( places, ivec2( n, gl_InstanceID ), 0 );
  vec4 look = texelFetch( looks, ivec2( n, gl_InstanceID ), 0 );
  vec3 before = texelFetch( places, ivec2( max( n - 1, 0 ), gl_InstanceID ), 0 ).xyz;
  vec3 after = texelFetch( places, ivec2( min( n + 1, ${POINTS - 1} ), gl_InstanceID ), 0 ).xyz;
  float own = fract( sin( float( gl_InstanceID ) * 12.9898 ) * 43758.5453 );
  // wobble
  vec3 sway = look.g * 0.09 * vec3( sin( now * 2.3 + at.z * 3.0 + own * 40.0 ), cos( now * 2.9 + at.z * 2.2 + own * 60.0 ), 0.0 );
  mat4 toPane = projectionMatrix * viewMatrix;
  vec4 a = toPane * vec4( before + sway, 1.0 );
  vec4 b = toPane * vec4( after + sway, 1.0 );
  gl_Position = toPane * vec4( at.xyz + sway, 1.0 );
  vec2 way = ( b.xy / b.w - a.xy / a.w ) * pane;
  way = length( way ) > 1e-4 ? normalize( way ) : vec2( 1.0, 0.0 );
  float wide = thick * clamp( 10.0 / gl_Position.w, 0.7, 2.2 );
  gl_Position.xy += vec2( -way.y, way.x ) * position.y * wide / pane * gl_Position.w;

  // puffs
  float since = fract( ( now - at.w ) / ${plume ? "0.55" : "1.5"} + own );
  float puff = exp( -since * 5.0 ) * smoothstep( 1.0, 0.96, since );
  vLight = look.b * ( ${plume ? "0.3 + 0.6 * puff" : "0.055 + ( 0.14 + 0.6 * own * own ) * puff"} );
  // fade right in front of the camera
  vLight *= smoothstep( 3.0, 8.5, gl_Position.w );
  vLight *= 1.0 + 2.0 * exp( -abs( at.z - front ) * 2.2 );
  vLight *= 1.0 + 1.6 * smoothstep( 0.35, 0.1, look.r * 2.0 );
  vSide = position.y;
  vSpeed = look.r * 2.0;
}`,
    fragmentShader: `uniform float amount;
varying float vSide, vLight, vSpeed;
void main() {
  // slow = red, calm = white, fast = blue
  vec3 color = mix( vec3( 1.0, 0.035, 0.03 ), vec3( 0.5, 0.66, 0.95 ), smoothstep( 0.12, 0.72, vSpeed ) );
  color = mix( color, vec3( 0.03, 0.2, 1.0 ) * 1.3, smoothstep( 1.1, 1.36, vSpeed ) );
  float body = 1.0 - vSide * vSide;
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  // after the colour conversion, or overlapping smoke turns white
  gl_FragColor.rgb *= vLight * amount * body;
}`,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(ribbon(threads.count), material);
  // positions are set in the shader
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return {
    mesh,
    uniforms,
    set(next: Threads) {
      (places.image.data as unknown as Float32Array).set(next.places);
      (looks.image.data as unknown as Uint8Array).set(next.looks);
      places.needsUpdate = looks.needsUpdate = true;
    },
    dispose() {
      places.dispose();
      looks.dispose();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
export type Smoke = ReturnType<typeof smoke>;

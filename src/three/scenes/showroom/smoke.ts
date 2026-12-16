import { BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, type Vector3 } from "three";
import { NOISE_GLSL, UNMIRRORED } from "./plan";

export type Puff = { at: Vector3; drift: Vector3; born: number };

// No state, every puff is worked out from when it was born.
export function smoke() {
  const uniforms = { t: { value: 0 }, /** Pixels per metre, one metre away. */ scale: { value: 1 } };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `attribute vec3 drift;
attribute vec2 life;
uniform float t, scale;
varying float vThick, vSeed;
void main() {
  float age = t - life.x;
  float left = 1.0 - age / 2.1;
  vSeed = life.y;
  vThick = age < 0.0 ? 0.0 : smoothstep( 0.0, 0.12, age ) * max( left, 0.0 ) * max( left, 0.0 );
  vec3 at = position + drift * ( 1.0 - exp( -age * 2.6 ) ) * 0.4 + vec3( 0.0, age * 0.42, 0.0 );
  vec4 seen = modelViewMatrix * vec4( at, 1.0 );
  gl_Position = projectionMatrix * seen;
  gl_PointSize = vThick > 0.0 ? min( ( 0.5 + 2.3 * sqrt( max( age, 0.0 ) ) ) * scale / max( -seen.z, 0.5 ), 700.0 ) : 0.0;
  if ( vThick <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`,
    fragmentShader: `varying float vThick, vSeed;
${NOISE_GLSL}
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float round1 = 1.0 - smoothstep( 0.1, 1.0, length( p ) );
  float torn = noise( p * 2.1 + vSeed * 40.0 ) * 0.65 + noise( p * 4.7 - vSeed * 17.0 ) * 0.35;
  float thick = round1 * smoothstep( 0.1, 0.85, torn + round1 * 0.35 ) * vThick * 0.55;
  if ( thick < 0.003 ) discard;
  gl_FragColor = vec4( mix( vec3( 0.2, 0.19, 0.185 ), vec3( 0.42, 0.41, 0.4 ), 0.5 - 0.5 * p.y ), thick );
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(new BufferGeometry(), material);
  points.frustumCulled = false;
  points.layers.set(UNMIRRORED);
  points.renderOrder = 3;

  let first = 0;
  let last = 0;
  return {
    points,
    uniforms,
    fill(puffs: readonly Puff[]) {
      const numbers = (read: (puff: Puff, i: number) => number[], size: number) =>
        new Float32BufferAttribute(puffs.flatMap(read), size);
      points.geometry.dispose();
      points.geometry = new BufferGeometry()
        .setAttribute("position", numbers(({ at }) => at.toArray(), 3))
        .setAttribute("drift", numbers(({ drift }) => drift.toArray(), 3))
        .setAttribute("life", numbers(({ born }, i) => [born, (i * 0.618) % 1], 2));
      first = Math.min(...puffs.map(({ born }) => born));
      last = Math.max(...puffs.map(({ born }) => born)) + 2.1;
    },
    set(t: number) {
      uniforms.t.value = t;
      points.visible = t > first && t < last;
    },
  };
}

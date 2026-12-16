import { AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial } from "three";

type Point = readonly [x: number, y: number];

// distance to the line, so the glow has no seams in the corners
export function lightLine(points: readonly Point[], { width = 0.14, reach = 3.6, glow = 1 } = {}) {
  const geometry = band(points, reach);

  const vec = ([x, y]: Point) => `vec2( ${x.toFixed(3)}, ${y.toFixed(3)} )`;
  const pieces = points
    .slice(1)
    .map((point, i) => `d = min( d, piece( p, ${vec(points[i])}, ${vec(point)} ) );`)
    .join("\n");
  const material = new ShaderMaterial({
    uniforms: { power: { value: 1 } },
    vertexShader: `varying vec2 vAt;
void main() {
  vAt = position.xy;
  vec4 at = vec4( position, 1.0 );
  #ifdef USE_INSTANCING
    at = instanceMatrix * at;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * at;
}`,
    fragmentShader: `uniform float power;
varying vec2 vAt;
float piece( vec2 p, vec2 a, vec2 b ) {
  vec2 ab = b - a;
  return length( p - a - ab * clamp( dot( p - a, ab ) / dot( ab, ab ), 0.0, 1.0 ) );
}
void main() {
  vec2 p = vec2( abs( vAt.x ), vAt.y );
  float d = 1e3;
  ${pieces}
  float edge = fwidth( d );
  float core = 1.0 - smoothstep( ${(width / 2).toFixed(3)} - edge, ${(width / 2).toFixed(3)} + edge, d );
  float fade = 1.0 - smoothstep( ${(reach * 0.5).toFixed(2)}, ${reach.toFixed(2)}, d );
  float halo = ( exp( -d * 3.2 ) * 0.5 + exp( -d * 0.95 ) * 0.085 ) * fade * ${glow.toFixed(2)};
  gl_FragColor = vec4( ( vec3( 1.0, 0.985, 0.95 ) * core + vec3( 0.93, 0.95, 1.0 ) * halo ) * power, 1.0 );
  #include <colorspace_fragment>
}`,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
  });
  return { mesh: new Mesh(geometry, material), power: material.uniforms.power as { value: number } };
}

function band(points: readonly Point[], reach: number) {
  const samples: Point[] = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25);
    for (let k = 0; k <= steps; k++) samples.push([ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps]);
  }
  const end = Math.max(...samples.map(([x]) => x)) + reach;
  const positions: number[] = [];
  for (let from = 0; from < end; from++) {
    const to = Math.min(end, from + 1);
    let low = Infinity;
    let high = -Infinity;
    for (const [x, y] of samples) {
      const away = Math.max(0, from - x, x - to);
      if (away > reach) continue;
      const tall = Math.sqrt(reach * reach - away * away);
      low = Math.min(low, y - tall);
      high = Math.max(high, y + tall);
    }
    for (const side of [1, -1]) {
      const [a, b] = [from * side, to * side];
      positions.push(a, low, 0, b, low, 0, b, high, 0, a, low, 0, b, high, 0, a, high, 0);
    }
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3));
}

import { type Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4, type Texture } from "three";
import { getCar } from "@/content/cars";
import { TOUR } from "@/content/tour";
import { bayAt, COUNT, type ParkLayout } from "@/lib/park";
import { lettering } from "../../lettering";
import { GRAIN_GLSL, NOISE_GLSL } from "../showroom/plan";

// The painted ground. Everything on it is worked out per pixel: light, shadow, paint and beams.

const CELL = { wide: 1024, high: 256, size: 150, left: 24 };
const WORDS = { wide: 2048, high: 512, base: 480 };

export function painting(changed: () => void) {
  const measured = { capToWidth: 0.22, longest: 4.4, widths: TOUR.map(() => 3) };
  const names = lettering(CELL.wide, CELL.high * COUNT, (pen, font) => {
    pen.font = font(CELL.size);
    pen.textAlign = "left";
    TOUR.forEach((id, i) => {
      const { short } = getCar(id);
      pen.fillText(short, CELL.left, (i + 0.53) * CELL.high);
      measured.widths[i] = pen.measureText(short).width / CELL.size;
    });
    measured.longest = Math.max(...measured.widths);
    changed();
  });
  const words = lettering(WORDS.wide, WORDS.high, (pen, font) => {
    const text = "All six";
    pen.textAlign = "left";
    pen.textBaseline = "alphabetic";
    pen.font = font(100);
    const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right } = pen.measureText(text);
    const size = (100 * (WORDS.wide - 8)) / (left + right);
    pen.font = font(size);
    pen.fillText(text, 4 + (left * size) / 100, WORDS.base);
    measured.capToWidth = pen.measureText("A").actualBoundingBoxAscent / WORDS.wide;
    changed();
  });
  return { names, words, measured };
}

export function tarmac(paper: Color, { names, words, measured }: ReturnType<typeof painting>, pressed: Texture) {
  const uniforms = {
    paper: { value: paper },
    names: { value: names },
    words: { value: words },
    pressed: { value: pressed },
    sun: { value: new Vector3() },
    sky: { value: new Vector3() },
    day: { value: 1 },
    soft: { value: 0.05 },
    turned: { value: 0 },
    half_: { value: new Vector2(1, 1) },
    // first bay, pitch, tail end, nose end
    row: { value: new Vector4() },
    // size, gap to the bay
    name: { value: new Vector2() },
    widths: { value: measured.widths },
    // left, width, baseline
    big: { value: new Vector3() },
    on: { value: TOUR.map(() => 0) },
    // half the distance between the lamps, and how far ahead they are
    lamps: { value: TOUR.map(() => new Vector2(0.7, 2)) },
  };
  const n = COUNT;
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 vAt;
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: `uniform vec3 paper, sun, sky, big;
uniform sampler2D names, words, pressed;
uniform float day, soft, turned;
uniform vec2 half_, name;
uniform vec4 row;
uniform float widths[ ${n} ];
uniform float on[ ${n} ];
uniform vec2 lamps[ ${n} ];
varying vec2 vAt;
${NOISE_GLSL}
float shade( vec2 at ) { return texture2D( pressed, vec2( at.x, -at.y ) / half_ * 0.5 + 0.5 ).r; }
float band( float x, float half_w, float fine ) { return ( 1.0 - smoothstep( half_w - fine, half_w + fine, abs( x ) ) ) * min( 1.0, half_w * 2.0 / fine ); }
void main() {
  // q: across the bays, and ahead of the cars
  vec2 q = turned > 0.5 ? vAt.yx : vAt;
  float fine = max( fwidth( q.x ), 1e-4 );
  float bay = ( q.x - row.x ) / row.y;
  int i = int( clamp( floor( bay + 0.5 ), 0.0, ${(n - 1).toFixed(1)} ) );
  float own = q.x - row.x - float( i ) * row.y;

  // white paint catches what light is left
  float late = smoothstep( 0.8, 1.0, 1.0 - day );
  float grain = noise( vAt * 34.0 ) * 0.6 + noise( vAt * 11.0 ) * 0.4;
  vec3 ground = paper * ( 1.0 + ( grain - 0.5 ) * 0.035 + ( noise( vAt * 0.7 ) - 0.5 ) * 0.03 );

  // where the cars came from
  float behind = row.z + 0.5 - q.y;
  float tracks = band( abs( q.x - row.x - floor( bay + 0.5 ) * row.y ) - 0.74, 0.085, fine ) * smoothstep( -0.5, 0.6, behind );
  tracks *= turned > 0.5 ? step( -0.5, bay ) * step( bay, ${(n - 0.5).toFixed(1)} ) : 1.0;
  ground *= 1.0 - 0.055 * tracks;

  // bay lines
  float edge = ( fract( bay ) - 0.5 ) * row.y;
  float real = turned > 0.5 ? step( -0.6, bay ) * step( bay, ${(n - 0.4).toFixed(1)} ) : 1.0;
  float inside = smoothstep( row.z - fine, row.z + fine, q.y ) * ( 1.0 - smoothstep( row.w - fine, row.w + fine, q.y ) );
  float lines = max( band( edge, 0.036, fine ) * inside, band( q.y - row.w, 0.036, fine ) * band( edge, 0.24, fine ) ) * real;
  ground = mix( ground, mix( vec3( 0.47, 0.5, 0.56 ), vec3( 6.5, 6.0, 5.2 ), late ), lines * 0.9 );

  // big words
  vec2 spot = vec2( ( vAt.x - big.x ) / big.y, ( vAt.y - big.z ) / ( big.y * ${(WORDS.high / WORDS.wide).toFixed(4)} ) + ${(WORDS.base / WORDS.high).toFixed(4)} );
  float inWords = step( 0.0, spot.x ) * step( spot.x, 1.0 ) * step( 0.0, spot.y ) * step( spot.y, 1.0 );
  float ink = texture2D( words, vec2( spot.x, 1.0 - spot.y ) ).r * inWords;
  ground = mix( ground, vec3( 0.0035, 0.004, 0.006 ), ink );

  // the name in front of this car
  float size = name.x;
  float middle = row.x + float( i ) * row.y;
  vec2 from = turned > 0.5 ? vec2( row.w + name.y, middle ) : vec2( middle - widths[ i ] * size * 0.5, row.w + name.y );
  vec2 cell = vec2( ${(CELL.wide / CELL.size).toFixed(4)}, ${(CELL.high / CELL.size).toFixed(4)} ) * size;
  vec2 in_ = ( vAt - from ) / cell + vec2( ${(CELL.left / CELL.wide).toFixed(4)}, 0.5 );
  vec2 fade = smoothstep( vec2( 0.0 ), vec2( 0.04, 0.2 ), in_ ) * smoothstep( vec2( 0.0 ), vec2( 0.04, 0.2 ), 1.0 - in_ );
  vec2 uv_ = vec2( in_.x, 1.0 - ( float( i ) + in_.y ) / ${n.toFixed(1)} );
  // the cells meet at the bays, so the slopes must not see the jump
  vec2 slope = vec2( fine ) / cell / vec2( 1.0, ${n.toFixed(1)} );
  float letters = textureGrad( names, uv_, vec2( slope.x, 0.0 ), vec2( 0.0, slope.y ) ).r * step( 0.001, fade.x * fade.y );
  float halo = textureGrad( names, uv_, vec2( 0.035, 0.0 ), vec2( 0.0, 0.035 / ${(n * 0.25).toFixed(2)} ) ).r * fade.x * fade.y;
  ground = mix( ground, mix( vec3( 0.105, 0.118, 0.15 ), vec3( 13.0, 12.0, 10.0 ), late ), letters );

  // sun
  float dark = 0.0;
  if ( sun.x > 0.001 ) for ( int k = 0; k < 8; k++ ) {
    float turn = float( k ) * 2.399 + grain * 2.0;
    dark += shade( vAt + vec2( cos( turn ), sin( turn ) ) * soft * sqrt( ( float( k ) + 0.5 ) / 8.0 ) );
  }
  vec3 light = sky + sun * ( 1.0 - dark / 8.0 );

  // headlights
  float beams = 0.0, red = 0.0, all = 0.0;
  vec3 tinted = vec3( 0.0 );
  for ( int k = 0; k < ${n}; k++ ) {
    if ( on[ k ] < 0.004 ) continue;
    all += on[ k ] / ${n.toFixed(1)};
    float x = q.x - row.x - float( k ) * row.y;
    float ahead = q.y - lamps[ k ].y;
    if ( ahead > 0.0 ) {
      float reach = smoothstep( 0.1, 1.0, ahead ) / ( 1.0 + ahead * 0.16 );
      float wide = 0.05 + ahead * 0.3;
      vec2 off = abs( vec2( x - lamps[ k ].x, x + lamps[ k ].x ) ) / wide;
      vec2 two = ( 1.0 - smoothstep( 0.7, 1.15, off ) ) * ( 1.0 - 0.4 * off * off );
      float beam = on[ k ] * reach * ( two.x + two.y );
      beams += beam;
      tinted += beam * ( k == 4 ? vec3( 1.0, 0.9, 0.76 ) : k < 2 ? vec3( 1.0, 0.97, 0.94 ) : vec3( 0.84, 0.93, 1.0 ) );
    } else {
      float back = row.z - 0.1 - q.y;
      red += on[ k ] * exp( -x * x * 0.9 ) * exp( -back * back * 1.6 ) ;
    }
  }
  float night = 1.0 - day;
  light += tinted * mix( 0.08, 0.105, night ) + vec3( 0.5, 0.012, 0.015 ) * red * 0.3 * night;

  vec3 color = ground * light;
  // a lit name: blue by day, white at night
  vec3 shine = mix( vec3( 0.011, 0.144, 0.651 ), vec3( 1.0 ), smoothstep( 0.15, 0.7, night ) );
  color = mix( color, shine, letters * on[ i ] );
  // white paint that shines back at night
  vec3 bright = vec3( 0.16, 0.18, 0.23 ) + vec3( 0.72, 0.7, 0.66 ) * max( all, min( 1.0, beams ) );
  color = mix( color, bright * ( 0.94 + grain * 0.12 ), ink * smoothstep( 0.82, 0.93, night ) );
  color += vec3( 0.6, 0.78, 1.0 ) * halo * on[ i ] * night * 0.3;
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(120, 120).rotateX(-Math.PI / 2), material);
  mesh.position.y = -0.02;

  return {
    mesh,
    uniforms,
    lay(layout: ParkLayout) {
      const { turned, half, pitch, row, name, words: big } = layout;
      uniforms.turned.value = turned ? 1 : 0;
      uniforms.half_.value.set(half.x, half.z);
      uniforms.row.value.set(bayAt(layout, 0), pitch, row.tail, row.nose);
      uniforms.name.value.set(name.size, name.ahead);
      uniforms.big.value.set(big.left, big.width, big.base);
    },
  };
}

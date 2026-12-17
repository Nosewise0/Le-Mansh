import { BufferAttribute, BufferGeometry, Color, Group, Mesh, RepeatWrapping, ShaderMaterial, Vector2 } from "three";
import { STUNTS } from "@/content/stunts";
import { COUNT, roadAt, slide, STEP } from "@/lib/slide";
import { lettering } from "../../lettering";
import { GRAIN_GLSL, NOISE_GLSL } from "../showroom/plan";

// The road across is measured in px of a 570 px card, from its far edge down.
const CARD = 570;
const FEET = 64;
const ACROSS = [0, 30, FEET, 110, 160, 200, 240];
const PIECES = COUNT * 24;

const WORDS = { width: 4096, height: 160 };
const REPEATS = 3;

function words() {
  return lettering(WORDS.width, WORDS.height, (pen, font) => {
    const { width, height } = WORDS;
    pen.font = font(146);
    pen.textAlign = "left";
    const parts = ["STAY ON THE THROTTLE", "TURN IN", "KICK THE TAIL OUT"];
    const long = parts.map((part) => pen.measureText(part).width);
    const arrows = 250;
    const gap = 70;
    const total = long.reduce((sum, w) => sum + w + arrows + 2 * gap, 0);
    pen.save();
    // squeezed to fill the loop exactly
    pen.scale(width / total, 1);
    let x = gap / 2;
    parts.forEach((part, i) => {
      pen.fillText(part, x, height / 2 + 8);
      x += long[i] + gap;
      for (let n = 0; n < 3; n++) {
        const left = x + n * 82;
        pen.beginPath();
        pen.moveTo(left, 22);
        pen.lineTo(left + 40, 22);
        pen.lineTo(left + 84, height / 2);
        pen.lineTo(left + 40, height - 22);
        pen.lineTo(left, height - 22);
        pen.lineTo(left + 44, height / 2);
        pen.fill();
      }
      x += arrows + gap;
    });
    pen.restore();
  });
}

function strip() {
  const points: number[] = [];
  const places: number[] = [];
  const faces: number[] = [];
  const row = ACROSS.length;
  for (let i = 0; i <= PIECES; i++) {
    const at = (i / PIECES) * COUNT;
    const { height, slope } = roadAt(at);
    for (const down of ACROSS) {
      const off = (FEET - down) / CARD;
      points.push(at * STEP - Math.sin(slope) * off, height + Math.cos(slope) * off, 0);
      places.push(at, down);
    }
    if (i === PIECES) break;
    for (let j = 0; j < row - 1; j++) {
      const a = i * row + j;
      faces.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute("place", new BufferAttribute(new Float32Array(places), 2));
  shape.setIndex(faces);
  return shape;
}

const VERTEX = `
attribute vec2 place;
varying vec2 vPlace;
void main() {
  vPlace = place;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const FRAGMENT = `
#define COUNT ${COUNT}
#define STRIDE ${(STEP * CARD).toFixed(1)}
uniform sampler2D words;
uniform vec3 glow;
uniform vec3 colours[ COUNT ];
uniform float tails[ COUNT ];
// strength, signed by the side it lies on, then length in cards
uniform vec2 marks[ COUNT ];
uniform vec2 view;
varying vec2 vPlace;
${NOISE_GLSL}
float band( float y, float a, float b, float soft ) { return smoothstep( a - soft, a + soft, y ) * ( 1.0 - smoothstep( b - soft, b + soft, y ) ); }
int cardAt( float at ) { return int( mod( at + 0.5, float( COUNT ) ) ); }

float rubber( float from, float side, float y ) {
  int i = cardAt( from );
  vec2 mark = marks[ i ];
  float away = ( vPlace.x - from ) * side;
  float lies = clamp( mark.x * side, 0.0, 1.0 );
  if ( lies < 0.01 || away < 0.0 ) return 0.0;
  float swing = sin( away * 2.6 + float( i ) ) * 16.0 * smoothstep( 0.0, 0.5, away );
  float two = band( y, 68.0 + swing, 80.0 + swing, 2.0 ) + band( y, 104.0 + swing * 1.3, 117.0 + swing * 1.3, 2.0 );
  float tread = 0.72 + 0.28 * noise( vec2( vPlace.x * 260.0, y * 0.9 ) );
  return two * lies * tread * ( 1.0 - smoothstep( mark.y * 0.6, max( mark.y, 0.01 ), away ) );
}

void main() {
  float x = vPlace.x * STRIDE, y = vPlace.y;
  float aa = fwidth( y ) * 0.75;
  float grit = noise( vec2( x, y ) * 0.85 );
  float worn = noise( vec2( x * 0.035, y * 0.06 ) );
  vec3 asphalt = mix( vec3( 0.045, 0.045, 0.056 ), glow * 0.3, 0.25 ) * ( 0.62 + 0.5 * grit ) * ( 0.8 + 0.4 * worn );

  // old rubber
  float turn = vPlace.x * 6.28318 / float( COUNT );
  float one = 96.0 + 34.0 * sin( turn * 5.0 ), other = 92.0 + 40.0 * sin( turn * 3.0 + 2.0 );
  float old = band( y, one, one + 9.0, 3.0 ) + band( y, one + 30.0, one + 38.0, 3.0 ) + band( y, other, other + 12.0, 4.0 );
  asphalt *= 1.0 - 0.42 * min( old, 1.0 ) * ( 0.5 + worn );

  vec2 letter = vec2( x * ${REPEATS}.0 / ( STRIDE * float( COUNT ) ), 1.0 - ( y - 87.0 ) / 66.0 );
  float text = texture2D( words, letter ).r * step( 87.0, y ) * step( y, 153.0 );
  float paint = text * ( 0.5 + 0.42 * smoothstep( 0.15, 0.6, grit ) * smoothstep( 0.1, 0.5, worn ) );
  paint = max( paint, band( y, 7.0, 11.0, aa ) * ( 0.45 + 0.4 * worn ) );
  float fresh = max( rubber( floor( vPlace.x ), 1.0, y ), rubber( ceil( vPlace.x ), -1.0, y ) );

  // water: the card above shows in it
  float nearest = floor( vPlace.x + 0.5 );
  int i = cardAt( nearest );
  float off = ( vPlace.x - nearest ) * STRIDE;
  float wet = smoothstep( 0.35, 0.75, noise( vec2( x * 0.011, y * 0.035 ) + 7.0 ) );
  float wide = 1.0 - smoothstep( 150.0, 225.0, abs( off ) );
  float run = exp( -max( y - 62.0, 0.0 ) / 46.0 ) * step( 40.0, y );
  float streak = 0.45 + 0.55 * noise( vec2( x * 0.13, y * 0.012 ) );
  vec3 colour = asphalt + colours[ i ] * wide * run * streak * ( 0.25 + 0.75 * wet ) * 0.4;
  colour += glow * wet * ( 0.02 + 0.07 * streak );
  colour = mix( colour, vec3( 0.6, 0.6, 0.64 ), paint );
  colour *= 1.0 - 0.88 * min( fresh, 1.0 );

  // contact shadow, wider where the tail is
  float lean = clamp( off / 195.0 * tails[ i ], 0.0, 1.0 );
  float under = exp( -abs( y - 64.0 - 50.0 * lean ) / ( 12.0 + 26.0 * lean ) );
  colour *= 1.0 - 0.8 * under * ( 1.0 - smoothstep( 180.0, 206.0, abs( off ) ) );

  float red = step( 0.5, fract( vPlace.x * 60.0 / float( COUNT ) ) );
  vec3 kerb = mix( vec3( 0.62, 0.61, 0.62 ), vec3( 0.46, 0.01, 0.02 ), red ) * ( 0.72 + 0.35 * grit );
  kerb *= 0.65 + 0.6 * smoothstep( 160.0, 178.0, y );
  colour = mix( colour, kerb, smoothstep( 159.0 - aa, 159.0 + aa, y ) );
  colour = mix( colour, vec3( 0.003 ), smoothstep( 179.0 - aa, 179.0 + aa, y ) );

  float side = abs( gl_FragCoord.x / view.x - 0.5 );
  colour *= 1.12 - 1.1 * side * side;

  float solid = smoothstep( 0.0, aa * 2.0, y ) * ( 1.0 - smoothstep( 192.0 - aa, 192.0 + aa, y ) );
  float shade = 0.42 * exp( -max( y - 192.0, 0.0 ) / 14.0 ) * step( 190.0, y ) * ( 1.0 - smoothstep( 220.0, 240.0, y ) );
  gl_FragColor = vec4( colour * solid, max( solid, shade ) );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`;

export function road(glow: Color) {
  const shape = strip();
  const text = words();
  text.wrapS = RepeatWrapping;
  const tails = STUNTS.map(() => 0);
  const marks = STUNTS.map(() => new Vector2());
  const view = new Vector2(1, 1);
  const look = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      words: { value: text },
      glow: { value: glow },
      colours: { value: STUNTS.map((stunt) => new Color(stunt.glow)) },
      tails: { value: tails },
      marks: { value: marks },
      view: { value: view },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
  const group = new Group();
  for (const loop of [-1, 0, 1]) {
    const mesh = new Mesh(shape, look);
    mesh.position.x = loop * COUNT * STEP;
    mesh.renderOrder = -1;
    group.add(mesh);
  }

  return {
    group,
    view,
    update(delta: number) {
      group.position.x = (Math.floor(slide.at / COUNT) * COUNT - slide.at) * STEP;
      const pace = Math.abs(slide.speed);
      const way = Math.sign(slide.speed);
      slide.cards.forEach(({ tail }, i) => {
        tails[i] = tail.value;
        const mark = marks[i];
        const hard = Math.min(1, Math.max(0, (pace - 1.6) / 4)) * Math.min(1, Math.abs(tail.value) * 3);
        if (hard > 0.02) {
          if (mark.x * way < 0) mark.set(0, 0);
          mark.x = way * Math.max(Math.abs(mark.x), hard);
          mark.y = Math.min(0.98, mark.y + pace * delta);
        }
        mark.x *= Math.exp(-delta / 2.4);
        if (!delta || Math.abs(mark.x) < 0.015) mark.set(0, 0);
      });
    },
    dispose() {
      shape.dispose();
      text.dispose();
      look.dispose();
    },
  };
}

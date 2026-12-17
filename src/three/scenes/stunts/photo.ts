import {
  Color,
  ImageBitmapLoader,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector4,
} from "three";
import type { Photo } from "@/content/stunts";
import { GRAIN_GLSL, NOISE_GLSL } from "../showroom/plan";

const VERTEX = `
varying vec2 vAt;
void main() {
  vAt = vec2( uv.x, 1.0 - uv.y );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const FRAGMENT = `
uniform sampler2D photo;
uniform sampler2D large;
// red is depth, green is smoke
uniform sampler2D depth;
uniform float shown;
uniform float sharp;
// left, top, width, height as shares of the photo
uniform vec4 crop;
uniform vec4 part;
uniform vec2 look;
uniform vec2 drift;
uniform float time;
uniform float shape;
uniform float foot;
uniform float shade;
uniform vec3 glow;
varying vec2 vAt;
${NOISE_GLSL}

vec3 colourAt( vec2 at ) {
  return sharp > 0.5 ? texture2D( large, at ).rgb : texture2D( photo, ( at - crop.xy ) / crop.zw ).rgb;
}

void main() {
  vec2 at = part.xy + vAt * part.zw;
  // step towards the point the eye really meets
  vec2 p = at;
  for ( int i = 0; i < 4; i++ ) p = mix( p, at + look * ( texture2D( depth, p ).r - 0.45 ), 0.7 );

  float smoke = texture2D( depth, p ).g;
  vec2 grid = p * vec2( shape, 1.0 );
  float a = fract( time * 0.13 + 0.4 * noise( grid * 5.0 ) ), b = fract( a + 0.5 );
  vec2 wind = grid * 9.0 - drift * time * 0.35;
  vec2 curl = vec2( noise( wind ), noise( wind + 31.0 ) ) - 0.5;
  vec2 flow = ( drift * 0.06 + curl * 0.045 ) / vec2( shape, 1.0 );
  // don't pull the car into its smoke
  flow *= min( smoke, min( texture2D( depth, p - flow * 0.5 ).g, texture2D( depth, p + flow * 0.5 ).g ) );
  vec3 colour = mix( colourAt( p - flow * ( a - 0.5 ) ), colourAt( p - flow * ( b - 0.5 ) ), abs( 2.0 * a - 1.0 ) );
  colour *= 1.0 + smoke * 0.22 * ( noise( grid * 4.0 - drift * time * 0.25 ) - 0.5 );

  colour = mix( glow * 0.35, colour, shown );
  // dark behind the words
  colour *= 1.0 - foot * 0.97 * smoothstep( 0.42, 0.92, vAt.y );
  colour *= 1.0 - foot * 0.45 * ( 1.0 - smoothstep( 0.0, 0.2, vAt.y ) );
  gl_FragColor = vec4( colour * shade, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`;

const loader = new ImageBitmapLoader();
loader.setOptions({ premultiplyAlpha: "none", colorSpaceConversion: "none" });

export async function loadPicture(name: string, colour: boolean) {
  const picture = new Texture(await loader.loadAsync(`/stunts/${name}.webp`));
  // rows run from the top, as in the shader
  picture.flipY = false;
  picture.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  picture.generateMipmaps = colour;
  picture.minFilter = colour ? LinearMipmapLinearFilter : LinearFilter;
  picture.anisotropy = colour ? 4 : 1;
  picture.needsUpdate = true;
  return picture;
}

export function photoLook({ crop, drift, width, height }: Photo, glow: string) {
  const [left, top, right, bottom] = crop;
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      photo: { value: null },
      large: { value: null },
      depth: { value: null },
      shown: { value: 0 },
      sharp: { value: 0 },
      crop: { value: new Vector4(left, top, right - left, bottom - top) },
      part: { value: new Vector4(0, 0, 1, 1) },
      look: { value: new Vector2() },
      drift: { value: new Vector2(drift[0], drift[1]) },
      time: { value: 0 },
      shape: { value: width / height },
      foot: { value: 1 },
      shade: { value: 1 },
      glow: { value: new Color(glow) },
    },
    // not see-through, but this way renderOrder puts it over the road
    transparent: true,
  });
}

// The part of the photo that fills a frame of this shape. pan is -1 to 1.
export function cover(
  { width, height, focus }: Photo,
  shape: number,
  zoom: number,
  pan: { x: number; y: number },
  into: Vector4,
) {
  const own = width / height;
  const high = Math.min(1, own / shape) / zoom;
  const wide = (high * shape) / own;
  const start = (middle: number, side: number, by: number) => {
    const room = 1 - side;
    const rest = Math.min(Math.max(middle - side / 2, 0), room);
    return by < 0 ? rest * (1 + by) : rest + (room - rest) * by;
  };
  into.set(start(focus[0], wide, pan.x), start(focus[1], high, pan.y), wide, high);
}

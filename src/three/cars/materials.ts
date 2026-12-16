import { Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, Vector4, type Texture } from "three";
import type { CarId } from "@/content/cars";
import { FIRST_RIB, HALF, RIB_GAP, RIDGE, SLOPE } from "../scenes/showroom/plan";
import { coatOf, onCoatChange } from "./coat";
import endings from "./endings.json";

// Part names end in their material, like wheel_FL__tyre. One shared material per ending.

type Look = { color: string; roughness: number; metalness: number; opacity?: number };

export type Pictures = {
  paint: Texture;
  shadow: Texture;
  own: MeshStandardMaterial;
};

const shared = new Map<string, MeshStandardMaterial>();

export function materialFor(part: string, carId: CarId, { paint, shadow, own }: Pictures) {
  const ending = part.split("__")[1];
  if (ending === "paint") return paintMaterial(carId, paint);
  if (ending === "shadow") return shadowMaterial(shadow);

  let material = shared.get(ending);
  if (!material) {
    const look = (endings as Record<string, Look>)[ending];
    if (!look) throw new Error(`The part "${part}" does not end in a known material`);
    const { opacity = 1, ...rest } = look;
    material = new MeshStandardMaterial({ ...rest, opacity, transparent: opacity < 1, side: DoubleSide });
    // or three.js sets the glass up twice per frame
    material.forceSinglePass = true;
    material.name = ending;
    shared.set(ending, material);
  }
  return own.map ? withPicture(material, own.map, own.emissiveMap) : material;
}

function withPicture(material: MeshStandardMaterial, picture: Texture, glow: Texture | null) {
  const key = `${material.name}/${picture.uuid}`;
  let pictured = shared.get(key);
  if (!pictured) {
    pictured = material.clone();
    pictured.color.set(0xffffff);
    pictured.map = picture;
    pictured.alphaTest = material.transparent ? 0 : 0.5;
    picture.anisotropy = 4;
    if (glow) {
      pictured.emissiveMap = glow;
      pictured.emissive.set(0xffffff);
    }
    shared.set(key, pictured);
  }
  return pictured;
}

const float = (value: number) => `( ${value.toFixed(4)} )`;

export type LightWall = {
  color: { value: Color };
  // x, centre z, half width, height
  place: { value: Vector4 };
  stripes: { value: number };
  lines: { value: number };
};

export const STRIPES_GLSL = `float stripeAt( vec2 at ) {
  float x = abs( fract( ( at.x + at.y * 0.213 ) / 1.2 ) - 0.5 ) * 1.2;
  return 1.0 - smoothstep( 0.24, 0.27, x );
}`;

// take it back after drawing the car
export const lightWallOf = (paint: MeshStandardMaterial) => paint.userData.lightWall as LightWall;

// alpha says what a pixel is: 1 = paint, 2/3 = stripe, 0 = badge
function paintMaterial(carId: CarId, picture: Texture) {
  const { roughness, metalness } = endings.paint;
  const material = new MeshStandardMaterial({ map: picture, roughness, metalness, side: DoubleSide });
  material.name = "paint";
  const covers = { value: 0 };
  const wall: LightWall = { color: { value: new Color(0) }, place: { value: new Vector4() }, stripes: { value: 0 }, lines: { value: 0 } };
  material.userData.lightWall = wall;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.covers = covers;
    shader.uniforms.wallColor = wall.color;
    shader.uniforms.wallPlace = wall.place;
    shader.uniforms.wallStripes = wall.stripes;
    shader.uniforms.hallLines = wall.lines;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vStands;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvStands = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float covers, wallStripes, hallLines;
uniform vec3 wallColor;
uniform vec4 wallPlace;
varying vec3 vStands;
${STRIPES_GLSL}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        // light wall reflection
        vec3 toEye = normalize( vViewPosition );
        vec3 bounce = inverseTransformDirection( reflect( -toEye, normal ), viewMatrix );
        float far = ( wallPlace.x - vStands.x ) / ( abs( bounce.x ) < 1e-3 ? 1e-3 : bounce.x );
        vec3 meets = vStands + bounce * far;
        float met = step( 0.0, far )
          * ( 1.0 - smoothstep( wallPlace.z - 0.35, wallPlace.z + 0.35, abs( meets.z - wallPlace.y ) ) )
          * ( 1.0 - smoothstep( wallPlace.w - 0.4, wallPlace.w + 0.4, abs( meets.y ) ) );
        met *= mix( 1.0, 1.5 * stripeAt( vec2( ( meets.z - wallPlace.y ) * sign( wallPlace.x ), meets.y ) ), wallStripes );
        // panel gaps would only sparkle
        float calm = 1.0 - smoothstep( 0.35, 1.1, length( fwidth( normal ) ) );
        float graze = calm * pow( 1.0 - saturate( dot( toEye, normal ) ), 4.0 );
        float faces = saturate( inverseTransformDirection( normal, viewMatrix ).x * sign( wallPlace.x ) );
        totalEmissiveRadiance += wallColor * ( met * ( 0.09 + 0.75 * graze ) + faces * 0.16 * diffuseColor.rgb );
        // light line reflections
        float sideOf = bounce.x < 0.0 ? -1.0 : 1.0;
        float toWall = ( sideOf * ${float(HALF)} - vStands.x ) / ( abs( bounce.x ) < 1e-3 ? 1e-3 * sideOf : bounce.x );
        float rise = bounce.y + ${float(SLOPE)} * abs( bounce.x );
        float toRoof = rise > 1e-3 ? ( ${float(RIDGE)} - ${float(SLOPE)} * sideOf * vStands.x - vStands.y ) / rise : 1e4;
        vec3 hits = vStands + bounce * min( toWall, toRoof );
        float apart = abs( fract( ( hits.z - ${float(FIRST_RIB)} ) / ${float(RIB_GAP)} + 0.5 ) - 0.5 ) * ${float(RIB_GAP)};
        float blur = clamp( fwidth( hits.z ), 0.02, 4.0 );
        float line = ( 1.0 - smoothstep( 0.09, 0.2 + blur, apart ) ) * min( 1.0, 0.35 / blur + 0.12 );
        line *= step( 0.0, hits.y ) * step( hits.z, 1.0 ) * max( 1.0 - met, 0.0 );
        float gloss = 0.045 + 0.955 * calm * pow( 1.0 - saturate( dot( toEye, normal ) ), 5.0 );
        totalEmissiveRadiance += hallLines * line * calm * gloss * 4.5;`,
      )
      .replace(
        "#include <map_fragment>",
        `vec4 picture = texture2D( map, vMapUv );
        float isPaint = smoothstep( 0.69, 0.78, picture.a );
        float isCovered = covers * smoothstep( 0.56, 0.64, picture.a );
        vec3 coat = diffuseColor.rgb * mix( vec3( 1.0 ), picture.rgb, isPaint );
        // no white fringe on badges
        float bled = picture.a * ( 1.0 - smoothstep( 0.56, 0.64, picture.a ) );
        vec3 kept = max( picture.rgb - bled * ( 1.0 - diffuseColor.rgb ), 0.0 );
        diffuseColor.rgb = mix( kept, coat, max( isPaint, isCovered ) );`,
      );
  };

  const wear = () => {
    const coat = coatOf(carId);
    material.color.copy(coat.color);
    // nothing to reflect yet
    material.metalness = coat.metal * 0.4;
    covers.value = coat.covers;
  };
  wear();
  onCoatChange((changed) => {
    if (changed === carId) wear();
  });
  return material;
}

function shadowMaterial(picture: Texture) {
  const material = new MeshBasicMaterial({
    color: 0x000000,
    alphaMap: picture,
    opacity: 0.85,
    transparent: true,
    depthWrite: false,
  });
  material.name = "shadow";
  return material;
}

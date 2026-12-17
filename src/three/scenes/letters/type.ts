import { Color, ExtrudeGeometry, MeshStandardMaterial, Path, Shape } from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import shapes from "@/content/letters.json";
import { SITE_NAME } from "@/content/site";
import { LAMP_GLSL, STRIPES, type Lamps } from "./hall";

// letters.json is traced from Archivo, in capital heights. "solids" are the convex pieces for the physics.

type Glyph = { advance: number; outline: number[][]; holes: number[][][]; solids: number[][][] };

// metres
export const CAP = 1.75;
export const DEPTH = 0.66;
const BEVEL = 0.028;
const TIGHT = 0.05;
const SPACE = 0.42;

export type Letter = {
  // its middle on the line, from the start of the row
  x: number;
  row: number;
  width: number;
  geometry: ExtrudeGeometry;
  // corners of each convex piece, x y z in a row
  solids: Float32Array[];
};

const glyphOf = (letter: string) => {
  const glyph = (shapes as Record<string, Glyph>)[letter];
  if (!glyph) throw new Error(`letters.json has no "${letter}"`);
  return glyph;
};

export const WORDS = SITE_NAME.toUpperCase().split(" ");

export function* makeLetters(): Generator<void, Letter[]> {
  const letters: Letter[] = [];
  for (const [row, word] of WORDS.entries()) {
    let x = 0;
    for (const sign of word) {
      const { advance, outline, holes, solids } = glyphOf(sign);
      const xs = outline.map(([px]) => px);
      const lowest = Math.min(...outline.map(([, py]) => py));
      const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
      // around the middle of the body
      const at = ([px, py]: number[]): [number, number] => [(px - middle) * CAP, (py - lowest - 0.5) * CAP];

      const trace = <T extends Path>(path: T, points: number[][]) => {
        points.forEach((point, i) => (i ? path.lineTo(...at(point)) : path.moveTo(...at(point))));
        path.closePath();
        return path;
      };
      const shape = trace(new Shape(), outline);
      shape.holes = holes.map((hole) => trace(new Path(), hole));
      const geometry = new ExtrudeGeometry(shape, {
        depth: DEPTH - 2 * BEVEL,
        bevelThickness: BEVEL,
        bevelSize: BEVEL,
        bevelOffset: -BEVEL,
        bevelSegments: 2,
      }).translate(0, 0, BEVEL - DEPTH / 2);

      letters.push({
        x: (x + middle) * CAP,
        row,
        width: (Math.max(...xs) - Math.min(...xs)) * CAP,
        geometry: toCreasedNormals(geometry, 0.32) as ExtrudeGeometry,
        solids: solids.map((piece) =>
          Float32Array.from(piece.flatMap((point) => [-1, 1].flatMap((side) => [...at(point), (side * DEPTH) / 2]))),
        ),
      });
      geometry.dispose();
      x += advance - TIGHT;
      yield;
    }
  }
  return letters;
}

// the middle of every letter, on one row or on two
export function arrange(letters: Letter[], rows: boolean, apart: number) {
  const ends = WORDS.map((_, row) => {
    const own = letters.filter((letter) => letter.row === row);
    const from = own[0].x - own[0].width / 2;
    const to = own.at(-1)!.x + own.at(-1)!.width / 2;
    return { from, wide: to - from };
  });
  const gap = SPACE * CAP;
  const whole = ends.reduce((sum, { wide }) => sum + wide, 0) + gap * (ends.length - 1);
  const widest = Math.max(...ends.map(({ wide }) => wide));
  const places = letters.map(({ x, row }) => {
    const { from } = ends[row];
    if (rows) return { x: x - from - widest / 2, z: (row - (ends.length - 1) / 2) * apart };
    const before = ends.slice(0, row).reduce((sum, { wide }) => sum + wide + gap, 0);
    return { x: x - from + before - whole / 2, z: 0 };
  });
  return { places, wide: rows ? widest : whole };
}

export function letterPaint(lamps: Lamps) {
  const material = new MeshStandardMaterial({ color: 0xd3d6db, roughness: 0.45, metalness: 0.15 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      lamps,
      sky: { value: new Color(STRIPES.sky) },
      blue: { value: new Color(STRIPES.blue) },
      red: { value: new Color(STRIPES.red) },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vIn;\nvarying vec3 vOut;\nvarying vec3 vStands;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvIn = position;\nvOut = normal;\nvStands = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vIn;
varying vec3 vOut;
varying vec3 vStands;
uniform vec3 sky, blue, red;
${LAMP_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
// three stripes around the sides, front to back
float s = ( 0.5 - vIn.z / ${DEPTH.toFixed(3)} - 0.26 ) / 0.17;
float fine = fwidth( s );
vec3 stripe = mix( sky, blue, smoothstep( 1.0 - fine, 1.0 + fine, s ) );
stripe = mix( stripe, red, smoothstep( 2.0 - fine, 2.0 + fine, s ) );
float striped = smoothstep( -fine, fine, s ) * ( 1.0 - smoothstep( 3.0 - fine, 3.0 + fine, s ) ) * step( abs( vOut.z ), 0.5 );
diffuseColor.rgb = mix( diffuseColor.rgb, stripe, striped );`,
      )
      .replace(
        "#include <opaque_fragment>",
        "outgoingLight *= 0.2 + 0.95 * min( lampAt( vStands.xz ), 1.1 ) * ( 0.8 + 0.14 * min( vStands.y, 2.5 ) );\n#include <opaque_fragment>",
      );
  };
  return material;
}

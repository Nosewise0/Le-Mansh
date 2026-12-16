import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Material,
} from "three";
import { TOUR } from "@/content/tour";
import { lightLine } from "./lines";
import { lightAt } from "./opening";
import { bayOf, FIRST_RIB, GRAIN_GLSL, HALF, HALL_DEPTH, RIB_GAP, RIDGE, roofAt } from "./plan";

const RIBS = Math.floor((HALL_DEPTH + FIRST_RIB) / RIB_GAP) + 1;

const LAMP = { width: 3.3, depth: 1.8, height: 4.7 };

export function hall() {
  const group = new Group();
  const eaves = roofAt(HALF);
  const light = { value: 0 };

  const outline = [[-HALF, 0], [-HALF, eaves], [0, RIDGE], [HALF, eaves], [HALF, 0]];
  const back = -HALL_DEPTH;
  const points = outline.slice(1).flatMap(([x2, y2], i) => {
    const [x1, y1] = outline[i];
    const along = [x1, y1, 0, x2, y2, 0, x2, y2, back, x1, y1, 0, x2, y2, back, x1, y1, back];
    const end = [0, 0, back, x1, y1, back, x2, y2, back];
    return [...along, ...end];
  });
  const walls = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
  const shell = new ShaderMaterial({
    uniforms: { light },
    vertexShader: `varying vec3 vAt;
void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: `uniform float light;
varying vec3 vAt;
void main() {
  // fade the folds where they get too fine
  float end = step( vAt.z, ${(0.05 - HALL_DEPTH).toFixed(2)} );
  float across = mix( vAt.z, vAt.x, end ) * 5.0;
  float fine = clamp( fwidth( across ) * 1.6, 0.0, 1.0 );
  float fold = mix( 0.62 + 0.38 * smoothstep( 0.1, 0.4, abs( fract( across ) - 0.5 ) ), 0.85, fine );
  float rib = abs( fract( ( vAt.z - ${FIRST_RIB.toFixed(2)} ) / ${RIB_GAP.toFixed(1)} + 0.5 ) - 0.5 ) * ${RIB_GAP.toFixed(1)};
  float near = exp( -rib * 1.5 ) * ( 1.0 - end );
  float low = exp( -vAt.y * 0.22 );
  vec3 color = vec3( 1.0, 0.8, 0.62 ) * fold * ( 0.0045 + 0.007 * low + 0.016 * near );
  color *= mix( 1.0, 0.35, end );
  gl_FragColor = vec4( color * light, 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`,
    side: DoubleSide,
  });
  group.add(new Mesh(walls, shell));

  const move = new Matrix4();
  const many = (shape: BufferGeometry, material: Material, count: number, at: (i: number) => number[]) => {
    const all = new InstancedMesh(shape, material, count);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = at(i);
      all.setMatrixAt(i, move.makeTranslation(x, y, z));
    }
    group.add(all);
    return all;
  };

  const rib = lightLine(
    [[0, RIDGE - 0.25], [HALF - 0.2, eaves - 0.25], [HALF - 0.2, 0]],
    { width: 0.075, reach: 0.8, glow: 0.28 },
  );
  const ribs = many(rib.mesh.geometry, rib.mesh.material, RIBS, (i) => [0, 0, FIRST_RIB - i * RIB_GAP]);
  // before the light walls, or the glow covers their names
  ribs.renderOrder = -2;

  const over = (i: number) => {
    const { side, z } = bayOf(i);
    return [side * 2.3, LAMP.height, z + 2.6];
  };
  const black = new MeshBasicMaterial({ color: 0x030303 });
  const shade = new MeshBasicMaterial({ color: 0x000000 });
  const face = new PlaneGeometry(LAMP.width - 0.14, LAMP.depth - 0.14).rotateX(Math.PI / 2).translate(0, -0.056, 0);
  const boxes = many(new BoxGeometry(LAMP.width, 0.1, LAMP.depth), black, TOUR.length, over);
  const faces = many(face, shade, TOUR.length, over);
  const cables = many(new BoxGeometry(0.025, 6, 0.025).translate(0, 3, 0), black, TOUR.length * 2, (i) => {
    const [x, y, z] = over(i >> 1);
    return [x + (i % 2 ? 0.7 : -0.7), y, z];
  });
  const lamps = [boxes, faces, cables];
  // they move, and the bounds don't
  for (const part of lamps) part.frustumCulled = false;
  const raised = TOUR.map(() => 0);

  return {
    group,
    raise(place: number, amount: number) {
      if (raised[place] === amount) return;
      raised[place] = amount;
      const [x, y, z] = over(place);
      const high = y + amount * 5.5;
      boxes.setMatrixAt(place, move.makeTranslation(x, high, z));
      faces.setMatrixAt(place, move);
      cables.setMatrixAt(place * 2, move.makeTranslation(x - 0.7, high, z));
      cables.setMatrixAt(place * 2 + 1, move.makeTranslation(x + 0.7, high, z));
      for (const part of lamps) part.instanceMatrix.needsUpdate = true;
    },
    set(t: number) {
      light.value = lightAt(t);
      rib.power.value = light.value;
      shade.color.setRGB(1, 0.965, 0.9).multiplyScalar(light.value);
    },
  };
}

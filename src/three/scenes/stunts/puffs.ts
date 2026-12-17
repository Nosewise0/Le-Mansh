import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import { pivotOf, SHAPE, slide, STEP } from "@/lib/slide";
import { NOISE_GLSL } from "../showroom/plan";

const MOST = 56;

const VERTEX = `
attribute vec4 puff;
attribute float seed;
varying vec2 vAt;
varying float vAge;
varying float vSeed;
void main() {
  vAt = uv;
  vAge = puff.w;
  vSeed = seed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position.xy * puff.z + puff.xy, 0.0, 1.0 );
}`;

const FRAGMENT = `
uniform vec3 glow;
varying vec2 vAt;
varying float vAge;
varying float vSeed;
${NOISE_GLSL}
void main() {
  vec2 p = vAt - 0.5;
  float a = noise( p * 4.0 + vSeed * 17.0 + vAge * 0.8 ) * 0.65 + noise( p * 9.0 - vSeed * 9.0 - vAge ) * 0.35;
  float soft = 1.0 - smoothstep( 0.08, 0.5, length( p ) + ( a - 0.5 ) * 0.28 );
  float strength = smoothstep( 0.0, 0.08, vAge ) * pow( 1.0 - vAge, 1.6 );
  vec3 colour = mix( vec3( 0.62 ), glow * 1.8, 0.3 ) * ( 0.65 + 0.5 * a );
  gl_FragColor = vec4( colour, soft * ( 0.35 + 0.65 * a ) * strength * 0.75 );
  #include <colorspace_fragment>
}`;

// tyre smoke, in card heights
export function tyreSmoke(glow: Color) {
  const square = new PlaneGeometry(1, 1);
  const shape = new InstancedBufferGeometry();
  shape.index = square.index;
  shape.setAttribute("position", square.getAttribute("position"));
  shape.setAttribute("uv", square.getAttribute("uv"));
  const places = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage);
  shape.setAttribute("puff", places);
  shape.setAttribute("seed", new InstancedBufferAttribute(Float32Array.from({ length: MOST }, () => Math.random()), 1));
  const look = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { glow: { value: glow } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(shape, look);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;

  const puffs = Array.from({ length: MOST }, () => ({ at: 0, up: 0, along: 0, rise: 0, age: 1, life: 1, size: 0 }));
  const due = slide.cards.map(() => 0);
  let next = 0;

  return {
    mesh,
    update(delta: number, reach: number) {
      const pace = Math.abs(slide.speed);
      const way = Math.sign(slide.speed);
      slide.cards.forEach((card, i) => {
        const tail = card.tail.value;
        const slip = Math.min(1, Math.max(0, (pace - 1.4) / 4)) * Math.min(1, Math.abs(tail) * 3);
        if (slip < 0.05 || Math.abs(card.at - slide.at) > reach) return;
        due[i] += delta * 15 * slip;
        if (due[i] < 1) return;
        due[i] = 0;
        // from the foot of the tail
        const back = (0.36 - pivotOf(tail) * way * 0.1) * SHAPE * way;
        next = (next + 1) % MOST;
        Object.assign(puffs[next], {
          at: card.at + (back * Math.cos(card.slope)) / STEP,
          up: card.height + back * Math.sin(card.slope) + 0.02,
          along: way * (0.15 + Math.random() * 0.35),
          rise: 0.12 + Math.random() * 0.2,
          age: 0,
          life: 0.9 + Math.random() * 1.1,
          size: 0.22 + 0.3 * slip + Math.random() * 0.16,
        });
      });

      let alive = false;
      puffs.forEach((puff, i) => {
        puff.age = delta ? Math.min(1, puff.age + delta / puff.life) : 1;
        const on = puff.age < 1;
        alive ||= on;
        puff.at += puff.along * delta;
        puff.up += puff.rise * delta;
        const size = on ? puff.size * (0.5 + 1.3 * Math.sqrt(puff.age)) : 0;
        places.setXYZW(i, (puff.at - slide.at) * STEP, puff.up, size, puff.age);
      });
      mesh.visible = alive;
      if (alive) places.needsUpdate = true;
    },
    dispose() {
      square.dispose();
      shape.dispose();
      look.dispose();
    },
  };
}

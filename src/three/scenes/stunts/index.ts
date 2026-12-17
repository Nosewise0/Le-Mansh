import {
  Color,
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
  type Texture,
} from "three";
import { STUNTS } from "@/content/stunts";
import { COUNT, move, pivotOf, SHAPE, slide, STEP, TILT, VERGE, WAVE } from "@/lib/slide";
import { stunts } from "@/store/stunts";
import type { Build } from "../../view";
import { GRAIN_GLSL } from "../showroom/plan";
import { cover, loadPicture, photoLook } from "./photo";
import { tyreSmoke } from "./puffs";
import { road } from "./road";

// One unit is one CSS pixel at z = 0, so the words in the page can sit on the photos.

const NO_PAN = { x: 0, y: 0 };
// seconds
const GROW = 0.75;
const PASS = 0.8;

const { clamp, lerp } = MathUtils;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const towards = (delta: number, rate: number) => 1 - Math.exp(-delta * rate);

const ROOM = `
uniform vec3 glow;
uniform vec4 pane;
void main() {
  vec2 at = ( gl_FragCoord.xy - pane.xy ) / pane.zw - 0.5;
  float far = length( at * vec2( 1.6, 1.05 ) );
  gl_FragColor = vec4( glow * mix( 1.0, 0.26, smoothstep( 0.0, 1.0, far ) ), 1.0 );
  #include <colorspace_fragment>
  ${GRAIN_GLSL}
}`;

type Full = {
  i: number;
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  large: Texture | null;
  ready: boolean;
  gone: boolean;
};

export const sideways: Build = function* () {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const square = new PlaneGeometry(1, 1);
  const glow = new Color(STUNTS[0].glow);
  const colours = STUNTS.map((stunt) => new Color(stunt.glow));
  const textures: Texture[] = [];
  const waiting: (() => void)[] = [];
  const size = { width: 1, height: 1 };
  let fitted = "";
  let disposed = false;
  let time = 0;

  const pane = new Vector4(0, 0, 1, 1);
  const roomLook = new ShaderMaterial({
    vertexShader: "void main() { gl_Position = vec4( position.xy * 2.0, 1.0, 1.0 ); }",
    fragmentShader: ROOM,
    uniforms: { glow: { value: glow }, pane: { value: pane } },
    depthTest: false,
    depthWrite: false,
  });
  const wall = new Mesh(square, roomLook);
  wall.frustumCulled = false;
  wall.renderOrder = -2;
  scene.add(wall);

  const line = new Group();
  const track = road(glow);
  const smoke = tyreSmoke(glow);
  line.add(track.group, smoke.mesh);
  scene.add(line);
  // the part of the canvas this section gets, in real pixels
  wall.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(pane);
    track.view.set(pane.z, pane.w);
  };
  yield;

  const cards = STUNTS.map((stunt) => {
    const look = photoLook(stunt.photo, stunt.glow);
    const mesh = new Mesh(square, look);
    const card = { stunt, look, mesh, ready: false };
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    cover(stunt.photo, SHAPE, stunt.photo.zoom, NO_PAN, look.uniforms.part.value);
    scene.add(mesh);
    void Promise.all([loadPicture(`${stunt.id}-card`, true), loadPicture(`${stunt.id}-depth`, false)]).then(
      (pictures) => {
        if (disposed) return pictures.forEach((picture) => picture.dispose());
        textures.push(...pictures);
        waiting.push(() => {
          [look.uniforms.photo.value, look.uniforms.depth.value] = pictures;
          card.ready = true;
        });
      },
      () => {},
    );
    return card;
  });

  const pointer = new Vector2();
  const step = new Matrix4();
  const placed = new Matrix4();

  // the foot stands on the road, the card turns round its front
  const pose = (i: number) => {
    const { at, height, slope, tail } = slide.cards[i];
    const high = stunts.card;
    const pivot = pivotOf(tail.value) * SHAPE * high;
    placed.makeTranslation((at - slide.at) * STEP * high, size.height / 2 - stunts.foot + height * high, 0);
    placed.multiply(step.makeRotationZ(slope * TILT));
    placed.multiply(step.makeTranslation(pivot, 0, 0));
    placed.multiply(step.makeRotationY(-tail.value));
    placed.multiply(step.makeTranslation(-pivot, high / 2, 0));
    return placed;
  };

  // the photo over the whole screen, and the one it replaces
  let full: Full | null = null;
  let last: Full | null = null;
  let grown = 0;
  let passed = 1;
  let way = 1;

  const drop = (shot: Full | null) => {
    if (!shot) return;
    shot.gone = true;
    scene.remove(shot.mesh);
    shot.mesh.material.dispose();
    shot.large?.dispose();
  };

  const raise = (i: number): Full => {
    const { stunt, look } = cards[i];
    const own = photoLook(stunt.photo, stunt.glow);
    for (const name of ["photo", "depth", "shown"]) own.uniforms[name].value = look.uniforms[name].value;
    // the card may never have been on screen
    if (cards[i].ready) own.uniforms.shown.value = 1;
    own.depthTest = false;
    const mesh = new Mesh(square, own);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    const shot: Full = { i, mesh, large: null, ready: false, gone: false };
    void loadPicture(stunt.id, true).then(
      (large) => {
        if (shot.gone) return large.dispose();
        shot.large = own.uniforms.large.value = large;
        own.uniforms.sharp.value = 1;
        shot.ready = true;
      },
      () => (shot.ready = true),
    );
    return shot;
  };

  const lay = (shot: Full, grow: number, across: number, shade: number) => {
    const { photo } = cards[shot.i].stunt;
    const { uniforms } = shot.mesh.material;
    if (cards[shot.i].ready && !uniforms.photo.value) {
      uniforms.photo.value = cards[shot.i].look.uniforms.photo.value;
      uniforms.depth.value = cards[shot.i].look.uniforms.depth.value;
      uniforms.shown.value = 1;
    }
    const high = lerp(stunts.card, size.height, grow);
    const wide = lerp(stunts.card * SHAPE, size.width, grow);
    const pan = { x: pointer.x * 0.8 * grow, y: pointer.y * 0.8 * grow };
    cover(photo, wide / high, lerp(photo.zoom, 1.04, grow), pan, uniforms.part.value);
    uniforms.foot.value = 1 - 0.35 * grow;
    uniforms.shade.value = shade;
    uniforms.look.value.set(-pointer.x, -pointer.y).multiplyScalar(0.035);
    uniforms.time.value = time + shot.i * 7;
    pose(shot.i);
    step.makeTranslation(across * size.width, 0, 0);
    const { elements } = shot.mesh.matrix;
    for (let n = 0; n < 16; n++) elements[n] = lerp(placed.elements[n], step.elements[n], grow);
    shot.mesh.matrix.multiply(step.makeScale(wide, high, 1));
    shot.mesh.visible = true;
  };

  const showFull = (delta: number) => {
    const { open } = stunts;
    if (open !== null && full?.i !== open && !last) {
      if (full && grown === 0) drop(full);
      else if (full) {
        last = full;
        grown = 1;
        passed = 0;
        way = (open - full.i + COUNT) % COUNT <= COUNT / 2 ? 1 : -1;
      }
      full = raise(open);
    }
    if (!full) return;

    const goal = open === null ? 0 : 1;
    if (last) {
      if (full.ready) passed = delta ? Math.min(1, passed + delta / PASS) : 1;
    } else if (full.ready || goal === 0) {
      grown = delta ? clamp(grown + (Math.sign(goal - grown) * delta) / GROW, 0, 1) : goal;
    }
    if (last && passed === 1) {
      drop(last);
      last = null;
    }
    if (last) {
      const t = ease(passed);
      lay(last, 1, -0.3 * way * t, 1 - 0.6 * t);
      lay(full, 1, way * (1 - t), 1);
      last.mesh.renderOrder = 10;
      full.mesh.renderOrder = 11;
      full.mesh.visible = full.ready;
    } else if (grown > 0) {
      lay(full, ease(grown), 0, 1);
      full.mesh.renderOrder = 10;
    } else if (goal === 0) {
      drop(full);
      full = null;
    }
  };

  const fit = () => {
    const { head, low } = stunts;
    const key = `${size.width}x${size.height}/${head}/${low}`;
    if (key === fitted) return;
    fitted = key;
    const { width, height } = size;
    const room = height - head;
    // the top wave, the card and the road below it
    const above = 1 + 1.1 * WAVE;
    const needs = above + WAVE + VERGE * (low ? 0.6 : 1);
    stunts.width = width;
    stunts.height = height;
    stunts.card = Math.round(Math.min(room / needs, height * (low ? 0.66 : 0.54), width * 1.04));
    stunts.foot = head + above * stunts.card + Math.max(0, room - needs * stunts.card) * 0.55;
    stunts.eye = 1900 * Math.max(0.5, stunts.card / 570);
    camera.fov = MathUtils.radToDeg(2 * Math.atan(height / 2 / stunts.eye));
    camera.aspect = width / height;
    camera.near = stunts.eye / 20;
    camera.far = stunts.eye * 3;
    camera.position.z = stunts.eye;
    camera.updateProjectionMatrix();
  };

  return {
    scene,
    camera,

    update({ delta }) {
      fit();
      time += delta;
      move(delta);
      // one upload per frame
      waiting.shift()?.();

      const high = stunts.card;
      const reach = size.width / 2 / (STEP * high) + 0.8;
      pointer.lerp(stunts.pointer, delta ? towards(delta, 5) : 0);
      glow.lerp(colours[slide.middle], delta ? towards(delta, 4.5) : 1);

      line.position.y = size.height / 2 - stunts.foot;
      line.scale.setScalar(high);
      track.update(delta);
      smoke.update(delta, reach);

      showFull(delta);
      const covered = grown === 1 && !last;
      line.visible = !covered;
      cards.forEach(({ look, mesh, ready }, i) => {
        const { at, tail } = slide.cards[i];
        const away = at - slide.at;
        mesh.visible = !covered && Math.abs(away) < reach && !(full?.i === i && grown > 0);
        if (!mesh.visible) return;
        mesh.matrix.copy(pose(i)).multiply(step.makeScale(SHAPE * high, high, 1));
        const { uniforms } = look;
        if (ready) uniforms.shown.value += (1 - uniforms.shown.value) * (delta ? towards(delta, 6) : 1);
        uniforms.look.value.set(
          clamp(away * 0.028 + tail.value * 0.07 - pointer.x * 0.016, -0.06, 0.06),
          -pointer.y * 0.012,
        );
        uniforms.shade.value = 1 - 0.3 * Math.abs(tail.value);
        uniforms.time.value = time + i * 7;
      });
      stunts.place?.();
    },

    resize(width, height) {
      size.width = width;
      size.height = height;
    },

    dispose() {
      disposed = true;
      drop(full);
      drop(last);
      for (const texture of textures) texture.dispose();
      for (const { look } of cards) look.dispose();
      track.dispose();
      smoke.dispose();
      roomLook.dispose();
      square.dispose();
    },
  };
};

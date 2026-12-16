import { Color, WebGLRenderer, type Object3D } from "three";
import { Builder, type Job } from "./builder";
import { Resolution } from "./resolution";
import { SCENES } from "./scenes";
import type { View } from "./view";

const SOLO_LAYER = 31;

type Options = {
  host: HTMLElement;
  pixelRatio: number;
  isReducedMotion: () => boolean;
  onLost: () => void;
};

type Slot = Job & {
  section: HTMLElement;
  pane: Element;
  track: Element;
  left: number;
  top: number;
  width: number;
  height: number;
  progress: number;
  awake: boolean;
  sized: string;
};

export class Stage {
  readonly firstScene: Promise<void>;
  private showFirst!: () => void;
  private renderer: WebGLRenderer;
  private slots: Slot[];
  private builder: Builder;
  private resolution: Resolution;
  private observer: ResizeObserver;
  private moving = false;
  private lastTop = 0;

  constructor(private options: Options) {
    const { host, pixelRatio, onLost } = options;
    this.firstScene = new Promise((resolve) => (this.showFirst = resolve));
    this.resolution = new Resolution(pixelRatio);

    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setClearColor(new Color(cssVar(document.documentElement, "--night")));
    this.renderer.domElement.addEventListener("webglcontextlost", onLost);
    host.append(this.renderer.domElement);

    this.slots = SCENES.map((entry) => {
      const section = document.getElementById(entry.id)!;
      return {
        entry,
        section,
        pane: section.querySelector("[data-pane]")!,
        track: section.querySelector("[data-track]")!,
        ground: new Color(cssVar(section, "--ground")),
        state: "waiting",
        view: null,
        visible: false,
        near: false,
        built: 0,
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        progress: 0,
        sized: "",
        awake: false,
      };
    });

    this.builder = new Builder(
      this.slots,
      {
        compile: async (view) => {
          view.prepare?.(this.renderer);
          await this.renderer.compileAsync(view.scene, view.camera);
        },
        drawPart: this.drawPart,
      },
      (job) => {
        (job as Slot).section.dataset.staged = "";
      },
    );

    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resize();
  }

  tick(deltaMs: number) {
    this.measure();
    const building = this.builder.step();
    for (const slot of this.slots) {
      if (slot.view && slot.awake !== slot.visible) {
        slot.awake = slot.visible;
        slot.view.shown?.(slot.visible);
      }
    }
    const drawn = this.slots.filter((slot) => slot.visible && slot.view);

    if (building) this.forgetFrames();
    else if (drawn.length > 0) {
      const scenes = drawn.map((slot) => slot.entry.id).join("+");
      if (this.resolution.sample(deltaMs, scenes, this.moving)) {
        this.renderer.setPixelRatio(this.resolution.ratio);
      }
    }

    if (drawn.length > 0) this.draw(drawn, deltaMs);
    if (this.builder.settled) this.showFirst();
  }

  get progress() {
    return this.builder.progress;
  }

  // read every box first, so there is only one layout
  private measure() {
    const canvas = this.options.host.getBoundingClientRect();
    const pageTop = this.slots[0].track.getBoundingClientRect().top;
    this.moving = pageTop !== this.lastTop;
    this.lastTop = pageTop;
    for (const slot of this.slots) {
      const pane = slot.pane.getBoundingClientRect();
      const track = slot.track.getBoundingClientRect();
      const travel = track.height - pane.height;
      slot.left = pane.left - canvas.left;
      slot.top = pane.top - canvas.top;
      slot.width = pane.width;
      slot.height = pane.height;
      slot.progress =
        travel > 1 ? Math.min(1, Math.max(0, (canvas.top - track.top) / travel)) : slot.entry.still;
      slot.visible =
        pane.width > 0 && slot.top < canvas.height && slot.top + pane.height > 0;
      slot.near =
        track.top < canvas.bottom + canvas.height && track.bottom > canvas.top - canvas.height;
    }
  }

  // draw one part in a corner, so it is uploaded before it's needed
  private drawPart = ({ scene, camera }: View, part: Object3D) => {
    const { renderer } = this;
    const { mask } = camera.layers;
    const { frustumCulled } = part;
    camera.layers.set(SOLO_LAYER);
    part.layers.enable(SOLO_LAYER);
    part.frustumCulled = false;
    scene.traverse((object) => {
      if ("isLight" in object) object.layers.enable(SOLO_LAYER);
    });

    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, 2, 2);
    renderer.setScissor(0, 0, 2, 2);
    renderer.render(scene, camera);

    camera.layers.mask = mask;
    part.layers.disable(SOLO_LAYER);
    part.frustumCulled = frustumCulled;
  };

  private draw(slots: Slot[], deltaMs: number) {
    const { renderer } = this;
    // cap, for hidden tabs
    const delta = this.options.isReducedMotion() ? 0 : Math.min(deltaMs, 100) / 1000;
    const canvasHeight = this.options.host.clientHeight;

    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const slot of slots) {
      const { left, top, width, height, progress } = slot;
      const view = slot.view!;
      const size = `${width}x${height}`;
      if (size !== slot.sized) {
        view.resize(width, height);
        slot.sized = size;
      }
      view.update({ progress, delta });
      view.before?.();
      // WebGL counts from the bottom
      const bottom = canvasHeight - top - height;
      renderer.setViewport(left, bottom, width, height);
      renderer.setScissor(left, bottom, width, height);
      renderer.render(view.scene, view.camera);
    }
  }

  private forgetFrames() {
    if (this.resolution.restart()) this.renderer.setPixelRatio(this.resolution.ratio);
  }

  private resize = () => {
    const { clientWidth, clientHeight } = this.options.host;
    this.renderer.setSize(Math.max(1, clientWidth), Math.max(1, clientHeight), false);
    this.forgetFrames();
  };

  dispose() {
    this.showFirst();
    this.observer.disconnect();
    this.builder.dispose();
    for (const { section } of this.slots) delete section.dataset.staged;
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("webglcontextlost", this.options.onLost);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }
}

function cssVar(element: Element, name: string) {
  return getComputedStyle(element).getPropertyValue(name).trim();
}

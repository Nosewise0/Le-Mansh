import type { Color, Object3D } from "three";
import type { Build, SceneEntry, View } from "./view";

const BUDGET_MS = 4;

export type Job = {
  entry: SceneEntry;
  ground: Color;
  visible: boolean;
  near: boolean;
  state: "waiting" | "loading" | "building" | "compiling" | "drawing" | "ready" | "failed";
  built: number;
  pieces?: ReturnType<Build>;
  fresh?: { view: View; parts: Object3D[]; next: number };
  view: View | null;
};

type Renderer = {
  compile: (view: View) => Promise<unknown>;
  drawPart: (view: View, part: Object3D) => void;
};

const isDone = ({ state }: Job) => state === "ready" || state === "failed";

// Builds scenes a few ms per frame. Whatever is near goes first.
export class Builder {
  private disposed = false;

  constructor(
    private jobs: Job[],
    private renderer: Renderer,
    private onReady: (job: Job) => void,
  ) {}

  step(): boolean {
    const job = this.next();
    if (!job) return false;
    try {
      if (job.state === "waiting") this.load(job);
      const end = performance.now() + BUDGET_MS;
      while ((job.state === "building" || job.state === "drawing") && performance.now() < end) {
        if (job.state === "building") this.build(job);
        else this.draw(job);
      }
    } catch (error) {
      this.fail(job, error);
    }
    return true;
  }

  get settled() {
    return this.jobs.every((job) => !job.visible || isDone(job));
  }

  get progress() {
    const seen = this.jobs.filter((job) => job.visible).map(jobProgress);
    return seen.length > 0 ? Math.min(...seen) : 1;
  }

  private next(): Job | undefined {
    const open = this.jobs.filter((job) => !isDone(job));
    return (
      open.find((job) => job.visible) ??
      open.find((job) => job.near) ??
      (this.jobs.some((job) => job.visible && job.entry.id === "showroom") ? open[0] : undefined)
    );
  }

  private load(job: Job) {
    job.state = "loading";
    job.entry.load().then(
      (build) => {
        if (this.disposed) return;
        job.pieces = build({ ground: job.ground });
        job.state = "building";
      },
      (error) => this.fail(job, error),
    );
  }

  private build(job: Job) {
    const piece = job.pieces!.next();
    job.built++;
    if (!piece.done) return;

    const view = piece.value;
    const parts: Object3D[] = [];
    view.scene.traverse((object) => {
      if ("material" in object) parts.push(object);
    });
    job.pieces = undefined;
    job.fresh = { view, parts, next: 0 };
    job.state = "compiling";
    this.renderer.compile(view).then(
      () => {
        if (!this.disposed) job.state = "drawing";
      },
      (error) => this.fail(job, error),
    );
  }

  private draw(job: Job) {
    const fresh = job.fresh!;
    if (fresh.next < fresh.parts.length) {
      this.renderer.drawPart(fresh.view, fresh.parts[fresh.next++]);
      return;
    }
    job.view = fresh.view;
    job.fresh = undefined;
    job.state = "ready";
    this.onReady(job);
  }

  // one broken scene shouldn't take down the rest
  private fail(job: Job, error: unknown) {
    if (this.disposed) return;
    console.error(`The ${job.entry.id} scene could not be built.`, error);
    job.state = "failed";
    job.pieces = undefined;
    job.fresh?.view.dispose();
    job.fresh = undefined;
  }

  dispose() {
    this.disposed = true;
    for (const job of this.jobs) {
      job.view?.dispose();
      job.fresh?.view.dispose();
      job.view = null;
      job.fresh = undefined;
    }
  }
}

function jobProgress({ state, built, fresh }: Job): number {
  switch (state) {
    case "waiting":
      return 0;
    case "loading":
      return 0.1;
    case "building":
      return 0.1 + 0.5 * (built / (built + 6));
    case "compiling":
    case "drawing":
      return 0.6 + 0.4 * (fresh!.next / Math.max(1, fresh!.parts.length));
    default:
      return 1;
  }
}

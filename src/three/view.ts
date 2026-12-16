import type { Camera, Color, Scene, WebGLRenderer } from "three";
import type { SceneId } from "@/content/site";

export type Frame = {
  // 0 to 1
  progress: number;
  // seconds, 0 with reduced motion
  delta: number;
};

export type View = {
  scene: Scene;
  camera: Camera;
  prepare?(renderer: WebGLRenderer): void;
  update(frame: Frame): void;
  before?(): void;
  shown?(onScreen: boolean): void;
  resize(width: number, height: number): void;
  dispose(): void;
};

export type BuildContext = {
  ground: Color;
};

// each yield lets the page draw a frame
export type Build = (context: BuildContext) => Generator<void, View>;

export type SceneEntry = {
  id: SceneId;
  load: () => Promise<Build>;
  // progress to show with reduced motion
  still: number;
};

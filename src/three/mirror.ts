import {
  HalfFloatType,
  LinearMipmapLinearFilter,
  Matrix4,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from "three";
import { ONLY_MIRRORED } from "./scenes/showroom/plan";

// What a wet floor at y = 0 reflects.
export function mirrorPicture(share: number, maxSide: number) {
  const target = new WebGLRenderTarget(4, 4, {
    type: HalfFloatType,
    colorSpace: SRGBColorSpace,
    // mipmaps for the blur
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  // same colour space as the canvas, or three.js swaps every shader twice a frame
  Object.assign(target, { isXRRenderTarget: true });
  const below = new PerspectiveCamera();
  below.layers.enable(ONLY_MIRRORED);
  const toPicture = new Matrix4();
  const eye = new Vector3();
  const ahead = new Vector3();

  return {
    target,
    toPicture,
    draw(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
      camera.updateMatrixWorld();
      eye.setFromMatrixPosition(camera.matrixWorld);
      ahead.set(0, 0, -1).transformDirection(camera.matrixWorld);
      below.position.set(eye.x, -eye.y, eye.z);
      below.up.set(0, -1, 0);
      below.lookAt(eye.x + ahead.x, -eye.y - ahead.y, eye.z + ahead.z);
      below.updateMatrixWorld();
      below.projectionMatrix.copy(camera.projectionMatrix);
      below.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      toPicture
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(below.projectionMatrix)
        .multiply(below.matrixWorldInverse);
      renderer.setRenderTarget(target);
      renderer.render(scene, below);
      renderer.setRenderTarget(null);
    },
    resize(width: number, height: number) {
      const scale = Math.min(share, maxSide / Math.max(width, height));
      target.setSize(Math.ceil(width * scale), Math.ceil(height * scale));
    },
  };
}

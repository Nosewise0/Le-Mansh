import { SRGBColorSpace, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from "three";

// Draws a scene once into a picture of its own and hands it over as a canvas.
export function photographer(width: number, height: number) {
  const target = new WebGLRenderTarget(width, height, { samples: 4, colorSpace: SRGBColorSpace });
  // plain bytes that already hold screen colours, so the canvas shaders fit as they are
  target.texture.internalFormat = "RGBA8";
  Object.assign(target, { isXRRenderTarget: true });

  return {
    target,
    async take(renderer: WebGLRenderer, scene: Scene, camera: Camera): Promise<HTMLCanvasElement> {
      const bytes = new Uint8Array(width * height * 4);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const reading = renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, bytes);
      renderer.setRenderTarget(null);
      await reading;

      const canvas = document.createElement("canvas");
      Object.assign(canvas, { width, height });
      const pen = canvas.getContext("2d")!;
      const image = pen.createImageData(width, height);
      const { data } = image;
      const row = width * 4;
      for (let y = 0; y < height; y++) {
        // WebGL starts at the bottom
        data.set(bytes.subarray((height - 1 - y) * row, (height - y) * row), y * row);
      }
      // see-through edges come multiplied by their alpha
      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3];
        if (alpha === 0 || alpha === 255) continue;
        for (let c = i; c < i + 3; c++) data[c] = Math.min(255, (data[c] * 255) / alpha);
      }
      pen.putImageData(image, 0, 0);
      return canvas;
    },
  };
}

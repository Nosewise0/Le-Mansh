import { CanvasTexture } from "three";

export function lettering(
  width: number,
  height: number,
  draw: (pen: CanvasRenderingContext2D, font: (size: number) => string) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d")!;
  const picture = new CanvasTexture(canvas);
  picture.anisotropy = 8;
  const family = getComputedStyle(document.body).fontFamily;
  const again = () => {
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = pen.strokeStyle = "#fff";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    draw(pen, (size) => `700 expanded ${size}px ${family}`);
    picture.needsUpdate = true;
  };
  again();
  void document.fonts.load(`700 100px ${family}`).then(again, () => {});
  return picture;
}

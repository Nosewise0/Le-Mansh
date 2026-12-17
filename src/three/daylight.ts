import { DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, RGBAFormat } from "three";

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// daylight environment map
export function daylight() {
  const [width, height] = [256, 128];
  const soft = (value: number, from: number, to: number, edge: number) =>
    Math.min(1, Math.max(0, (value - from) / edge)) * Math.min(1, Math.max(0, (to - value) / edge));
  const data = new Uint16Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    // elevation and azimuth in degrees
    const up = ((row + 0.5) / height - 0.5) * 180;
    for (let column = 0; column < width; column++) {
      const round = ((column + 0.5) / width) * 360 - 180;
      let light = up > 0 ? mix(0.5, 0.26, Math.min(1, up / 25)) : mix(0.3, 0.14, Math.min(1, -up / 30));
      light += 0.9 * soft(up, 1, 9, 3);
      light += 3 * soft(up, 58, 78, 4) * soft(Math.abs(((round + 360) % 90) - 45), -1, 32, 5);
      light += 2.2 * soft(round, -150, -30, 10) * soft(up, 30, 42, 4);
      light += 1.4 * soft(round, 40, 140, 12) * soft(up, 24, 44, 6);
      const i = (row * width + column) * 4;
      data[i] = DataUtils.toHalfFloat(light * 0.97);
      data[i + 1] = DataUtils.toHalfFloat(light);
      data[i + 2] = DataUtils.toHalfFloat(light * 1.05);
      data[i + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

import { gsap } from "@/lib/gsap";

const SECONDS = 0.9;

export function foldSheet(sheet: HTMLElement, header: HTMLElement) {
  const { clientWidth: width, clientHeight: height } = sheet;
  const bar = header.getBoundingClientRect();
  const css = getComputedStyle(header);
  const color = gsap.utils.interpolate(
    css.getPropertyValue("--night").trim(),
    css.getPropertyValue("--slab").trim(),
  );
  const skew = getComputedStyle(header, "::before").transform;
  const lean = skew === "none" ? 0 : (-new DOMMatrixReadOnly(skew).c * bar.height) / 2;
  const { interpolate, clamp } = gsap.utils;

  const fold = { t: 0 };
  return gsap.to(fold, {
    t: 1,
    duration: SECONDS,
    onUpdate() {
      const { t } = fold;
      const sides = clamp(0, 1, (t - 0.45) / 0.55);
      const bottom = interpolate(height, bar.height, t);
      const left = (edge: number) => `${interpolate(0, edge, sides)}px`;
      const right = (edge: number) => `${interpolate(width, edge, sides)}px`;
      sheet.style.clipPath = `polygon(${left(bar.left + lean)} 0, ${right(bar.right + lean)} 0, ${right(bar.right - lean)} ${bottom}px, ${left(bar.left - lean)} ${bottom}px)`;
      sheet.style.backgroundColor = color(t);
      // switch, don't blend: halfway both would be the same grey
      if (t > 0.5) header.dataset.landing = "bar";
    },
  });
}

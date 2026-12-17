import type Lenis from "lenis";

let lenis: Lenis | undefined;

export function setLenis(next: Lenis | undefined) {
  lenis = next;
}

export const headingFor = () => (lenis?.isScrolling === "smooth" ? lenis.targetScroll : window.scrollY);

export function jumpTo(top: number) {
  if (!lenis) return window.scrollTo({ top, behavior: "instant" });
  lenis.resize();
  lenis.scrollTo(top, { immediate: true, force: true });
}

const inOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

export function glideTo(top: number, seconds: number, done: () => void) {
  if (!lenis) {
    window.scrollTo({ top, behavior: "instant" });
    done();
    return;
  }
  // Lenis notices size changes late
  lenis.resize();
  if (Math.abs(lenis.actualScroll - top) < 1) {
    done();
    return;
  }
  lenis.scrollTo(top, { duration: seconds, easing: inOut, onComplete: done });
}

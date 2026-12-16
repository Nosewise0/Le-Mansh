import type Lenis from "lenis";

let lenis: Lenis | undefined;

export function setLenis(next: Lenis | undefined) {
  lenis = next;
}

export const headingFor = () => (lenis?.isScrolling === "smooth" ? lenis.targetScroll : window.scrollY);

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

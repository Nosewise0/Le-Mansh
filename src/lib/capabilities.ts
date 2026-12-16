export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

// add ?webgl=off to test the fallback
export function hasWebGL(): boolean {
  if (new URLSearchParams(window.location.search).get("webgl") === "off") return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export function maxPixelRatio(): number {
  const phone = window.matchMedia("(pointer: coarse) and (max-width: 900px)").matches;
  return phone ? 1.5 : 2;
}

import { STOPS } from "@/content/tour";
import { getShowroom, setShowroom } from "@/store/showroom";
import { glideTo, headingFor, jumpTo } from "./scroll";

// Snaps the hall to whole stops, one screen each.

const SLIP = 0.06;
const REST_MS = 130;
const LAST = STOPS - 1;

const section = () => document.getElementById("showroom")!;
const screen = () => section().querySelector<HTMLElement>("[data-pane]")!.offsetHeight;
const inStops = (top: number) => (top - section().offsetTop) / screen();

// 0 = door, 1 = first car
export const scrollStop = () => inStops(window.scrollY);

export const isOpen = () => {
  const { phase } = getShowroom();
  return phase === "opening" || phase === "inside";
};

let goal: number | null = 0;
let gliding = false;
export const goalStop = () => goal;

export function goToStop(stop: number, then?: () => void) {
  const to = Math.min(LAST, Math.max(0, stop));
  if (getShowroom().phase === "opening" && to > 0) setShowroom({ hurry: true });
  const far = Math.abs(to - scrollStop());
  goal = to;
  gliding = true;
  glideTo(section().offsetTop + to * screen(), Math.min(2.4, 0.9 + far * 0.22), () => {
    gliding = false;
    then?.();
  });
}

export function landOn(stop: number) {
  goal = stop;
  gliding = false;
  jumpTo(section().offsetTop + stop * screen());
}

export const step = (way: 1 | -1) => goToStop((goal ?? Math.round(scrollStop())) + way);

function settle() {
  if (!isOpen() || gliding) return;
  const s = inStops(headingFor());
  if (getShowroom().around && goal !== null) {
    if (Math.abs(s - goal) <= 0.5) return goToStop(goal);
    setShowroom({ around: null });
  }
  const from = goal;
  if (s < -0.5 || s > LAST + (from === null || from === LAST ? SLIP : 0.9)) {
    goal = null;
    return;
  }
  let to = Math.round(s);
  if (from !== null && Math.abs(s - from) > SLIP) {
    to = s > from ? Math.ceil(s - SLIP) : Math.floor(s + SLIP);
  }
  goToStop(to);
}

const KEYS: Record<string, 1 | -1> = {
  ArrowRight: 1,
  ArrowDown: 1,
  PageDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
  PageUp: -1,
};

export function watchTour() {
  let timer = 0;
  let touching = false;
  const wait = () => {
    clearTimeout(timer);
    if (!touching) timer = window.setTimeout(settle, REST_MS);
  };
  const interrupt = () => {
    if (getShowroom().around) return;
    gliding = false;
    wait();
  };
  const onTouch = ({ type, touches }: TouchEvent) => {
    touching = touches.length > 0;
    if (type === "touchstart") interrupt();
    else wait();
  };
  const onKey = (event: KeyboardEvent) => {
    const way = KEYS[event.key];
    if (!way || !isOpen() || event.defaultPrevented || getShowroom().around) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (document.querySelector("dialog[open]")) return;
    const s = scrollStop();
    const at = goal ?? Math.round(s);
    if (s < -SLIP || s > LAST + SLIP) return;
    if (way > 0 && at >= LAST) return;
    event.preventDefault();
    if (at + way >= 0) step(way);
  };

  const listening = new AbortController();
  const { signal } = listening;
  window.addEventListener("wheel", interrupt, { passive: true, signal });
  window.addEventListener("scroll", () => !gliding && wait(), { passive: true, signal });
  for (const type of ["touchstart", "touchend", "touchcancel"] as const) {
    window.addEventListener(type, onTouch, { passive: true, signal });
  }
  window.addEventListener("keydown", onKey, { signal });
  return () => {
    clearTimeout(timer);
    listening.abort();
    goal = 0;
    gliding = false;
  };
}

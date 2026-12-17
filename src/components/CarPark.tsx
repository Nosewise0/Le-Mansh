"use client";

import { useEffect, useRef } from "react";
import { getCar } from "@/content/cars";
import { placeOf, TOUR } from "@/content/tour";
import { REDUCED_MOTION } from "@/lib/capabilities";
import { bayAt, IS_DARK } from "@/lib/park";
import { landOn } from "@/lib/tour-scroll";
import { park } from "@/store/park";
import { getDoor, look, setShowroom } from "@/store/showroom";

// ms, the cover closes while the camera still falls
const COVER = { after: 700, close: 400, open: 600 };
// the showroom may still be loading its cars
const MAX_WAIT_MS = 20000;

const frames = async (count: number) => {
  for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
};

async function walkIn(i: number) {
  const since = performance.now();
  park.over = null;
  // it only works on screen
  landOn(0);
  while (!getDoor()?.land()) {
    if (performance.now() - since > MAX_WAIT_MS) return;
    await frames(1);
  }
  setShowroom({ around: null });
  // the section grows first
  await frames(2);
  landOn(placeOf(TOUR[i]) + 1);
  look.drop = 1;
  await frames(4);
}

export function CarPark() {
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    const root = rootRef.current!;
    const section = root.closest<HTMLElement>(".section")!;
    const items = [...listRef.current!.children] as HTMLElement[];

    park.place = (layout) => {
      const { turned, scale, half, pitch, row, name, words } = layout;
      const [x, y] = [(at: number) => (at + half.x) * scale, (at: number) => (at + half.z) * scale];
      items.forEach((item, i) => {
        const across = bayAt(layout, i) - pitch / 2;
        const long = row.nose - row.tail + name.ahead + name.size * (turned ? 4.5 : 0.8);
        const [left, top] = turned ? [row.tail, across] : [across, row.tail];
        const [wide, high] = turned ? [Math.min(long, half.x - row.tail), pitch] : [pitch, long];
        Object.assign(item.style, {
          left: `${x(left)}px`,
          top: `${y(top)}px`,
          width: `${wide * scale}px`,
          height: `${high * scale}px`,
        });
      });
      root.style.setProperty("--left", `${x(words.left)}px`);
      root.style.setProperty("--base", `${y(words.base)}px`);
    };
    park.passed = (k) => {
      section.dataset.ground = k > IS_DARK ? "dark" : "light";
    };

    const point = ({ pointerType, clientX, clientY }: PointerEvent) => {
      if (pointerType !== "mouse") return;
      const box = root.getBoundingClientRect();
      park.pointer = {
        x: ((clientX - box.left) / box.width) * 2 - 1,
        y: ((clientY - box.top) / box.height) * 2 - 1,
      };
    };
    const leave = () => (park.pointer = null);
    root.addEventListener("pointermove", point);
    root.addEventListener("pointerleave", leave);
    const sizes = new ResizeObserver(() => (park.room = root.offsetHeight));
    sizes.observe(root);
    return () => {
      root.removeEventListener("pointermove", point);
      root.removeEventListener("pointerleave", leave);
      sizes.disconnect();
      section.dataset.ground = "light";
      Object.assign(park, { place: null, passed: null, pointer: null, over: null });
    };
  }, []);

  const pick = async (i: number) => {
    if (busyRef.current) return;
    if (document.documentElement.dataset.webgl !== "on") {
      document.getElementById("showroom")!.scrollIntoView();
      return;
    }
    busyRef.current = true;
    const cover = coverRef.current!;
    cover.dataset.on = "";
    const { dive } = park;
    const still = !dive || window.matchMedia(REDUCED_MOTION).matches;
    const closing = cover.animate([{ opacity: 0, visibility: "visible" }, { opacity: 1, visibility: "visible" }], {
      delay: still ? 0 : COVER.after,
      duration: still ? 0 : COVER.close,
      fill: "forwards",
    });
    if (!still) await new Promise<void>((done) => dive(i, done));
    await closing.finished;
    await walkIn(i);
    const opening = cover.animate([{ opacity: 1, visibility: "visible" }, { opacity: 0, visibility: "visible" }], {
      duration: still ? 0 : COVER.open,
    });
    closing.cancel();
    delete cover.dataset.on;
    await opening.finished;
    document.querySelector<HTMLElement>(".tour .card .button")?.focus({ preventScroll: true });
    busyRef.current = false;
  };

  const over = (i: number | null) => () => {
    if (!busyRef.current) park.over = i;
  };

  return (
    <div ref={rootRef} className="park">
      <h2 id="above-title">All six</h2>
      <p>Pick a car to walk around it.</p>
      <ul ref={listRef}>
        {TOUR.map((id, i) => {
          const { maker, name, short } = getCar(id);
          return (
            <li key={id}>
              <button
                type="button"
                aria-label={`${maker} ${name}, walk around it`}
                onClick={() => void pick(i)}
                onPointerEnter={({ pointerType }) => pointerType === "mouse" && over(i)()}
                onPointerLeave={over(null)}
                onFocus={({ currentTarget }) => currentTarget.matches(":focus-visible") && over(i)()}
                onBlur={over(null)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/cars/${id}/side.webp`} alt="" loading="lazy" />
                <span>{short}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div ref={coverRef} className="park-cover" aria-hidden="true">
        <p>Opening the showroom</p>
      </div>
    </div>
  );
}

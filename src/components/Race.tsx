"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getCar } from "@/content/cars";
import { REDUCED_MOTION } from "@/lib/capabilities";
import { gsap } from "@/lib/gsap";
import { COUNTDOWN, END, LAMPS, lampsLit, LAST, RACERS, speedOf } from "@/lib/race";
import { usePaint } from "@/store/paints";
import { race } from "@/store/race";

const MOST_OF_IT = 0.7;

type Phase = "waiting" | "running" | "done";

export function Race() {
  const [phase, setPhase] = useState<Phase>("waiting");
  const [still, setStill] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const lampsRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLUListElement>(null);
  const phaseRef = useRef<Phase>("waiting");

  const go = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);
  const start = useCallback(() => {
    race.t = -COUNTDOWN;
    go("running");
  }, [go]);

  useEffect(() => {
    const root = rootRef.current!;
    const section = root.closest<HTMLElement>(".section")!;
    const pane = section.querySelector<HTMLElement>("[data-pane]")!;
    const lamps = [...lampsRef.current!.children] as HTMLElement[];
    const rows = [...boardRef.current!.children] as HTMLElement[];
    const reduced = window.matchMedia(REDUCED_MOTION);
    let seen = false;
    let shown = NaN;

    const write = (element: Element, text: string) => {
      if (element.textContent !== text) element.textContent = text;
    };
    const show = () => {
      const { t } = race;
      if (t === shown) return;
      shown = t;
      const lit = lampsLit(t);
      lamps.forEach((lamp, i) => lamp.toggleAttribute("data-lit", i < lit));
      lampsRef.current!.toggleAttribute("data-out", t > 0.5);
      // cut off, not rounded
      write(clockRef.current!, (Math.floor(Math.min(LAST, Math.max(0, t)) * 10 + 1e-6) / 10).toFixed(1));
      RACERS.forEach((racer, i) => {
        const row = rows[i];
        const done = t >= racer.seconds;
        const speed = speedOf(racer, t);
        row.toggleAttribute("data-done", done);
        row.style.setProperty("--done", String(speed / 100));
        write(row.querySelector("b")!, done ? racer.seconds.toFixed(1) : String(Math.floor(speed)));
        write(row.querySelector("small")!, done ? "s" : "km/h");
        write(row.querySelector("em")!, done ? racer.place : "");
      });
    };

    const frame = (_: number, deltaMs: number) => {
      if (phaseRef.current === "waiting" && seen) {
        const ready = section.dataset.staged !== undefined || document.documentElement.dataset.webgl === "off";
        if (ready) start();
      } else if (phaseRef.current === "running") {
        // a hidden tab carries on where it was
        race.t = Math.min(END, race.t + Math.min(deltaMs, 100) / 1000);
        if (race.t === END) go("done");
      }
      show();
    };
    gsap.ticker.add(frame);

    const settle = () => {
      setStill(reduced.matches);
      if (!reduced.matches) return;
      race.t = END;
      go("done");
    };
    settle();
    reduced.addEventListener("change", settle);

    const watch = new IntersectionObserver(([{ intersectionRatio }]) => (seen = intersectionRatio >= MOST_OF_IT), {
      threshold: [0, MOST_OF_IT],
    });
    watch.observe(pane);

    const measure = () => {
      const { top } = pane.getBoundingClientRect();
      race.free.top = root.querySelector(".race-head")!.getBoundingClientRect().bottom - top;
      race.free.bottom = root.querySelector(".race-foot")!.getBoundingClientRect().top - top;
    };
    const sizes = new ResizeObserver(measure);
    for (const element of [pane, ...root.children]) sizes.observe(element);

    return () => {
      gsap.ticker.remove(frame);
      reduced.removeEventListener("change", settle);
      watch.disconnect();
      sizes.disconnect();
      race.t = -COUNTDOWN;
      phaseRef.current = "waiting";
    };
  }, [go, start]);

  return (
    <div ref={rootRef} className="race">
      <div className="race-head">
        <div>
          <h2 id="race-title">0 to 100</h2>
          <p>Six cars leave together. Each one reaches 100 km/h in the time its maker gives for it.</p>
        </div>
        <div ref={lampsRef} className="race-lamps" aria-hidden="true">
          {Array.from({ length: LAMPS }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="race-clock">
          <p aria-hidden="true">
            <span ref={clockRef}>0.0</span>
            <small>s</small>
          </p>
          {!still && (
            <button type="button" className="button" inert={phase !== "done"} onClick={start}>
              Race again
            </button>
          )}
        </div>
      </div>

      <div className="race-foot">
        {/* screen readers only get the result */}
        <ul ref={boardRef} aria-hidden="true">
          {RACERS.map(({ id }) => (
            <Row key={id} id={id} />
          ))}
        </ul>
        <ol className="sr-only">
          {[...RACERS]
            .sort((a, b) => a.seconds - b.seconds)
            .map(({ id, seconds, place }) => (
              <li key={id}>
                {place}: {getCar(id).maker} {getCar(id).name}, {seconds.toFixed(1)} seconds
              </li>
            ))}
        </ol>
        <p>The times are the makers’ own. The pull in between follows one curve for all six.</p>
      </div>
    </div>
  );
}

function Row({ id }: { id: (typeof RACERS)[number]["id"] }) {
  const { maker, short } = getCar(id);
  const { color } = usePaint(id);
  const first = RACERS.find((racer) => racer.id === id)!.place === "First";
  return (
    <li data-first={first ? "" : undefined} style={{ "--paint": color } as React.CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/cars/${id}/side.webp`} alt="" loading="lazy" />
      <i />
      <p>
        <b>0</b> <small>km/h</small> <em />
      </p>
      <p>
        <strong>{short}</strong> {maker}
      </p>
    </li>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getCar } from "@/content/cars";
import { TUNNEL } from "@/content/tunnel";
import { glideTo } from "@/lib/scroll";
import { tunnel } from "@/store/tunnel";

const LAST = TUNNEL.length - 1;
// so it doesn't flicker between two cars
const STICKY = 0.1;
const ENOUGH = 0.6;

export function Tunnel() {
  const [here, setHere] = useState(0);
  const [pressure, setPressure] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);

  const show = useCallback((next: number) => {
    tunnel.here = next;
    setHere(next);
  }, []);

  const boxes = () => {
    const section = rootRef.current!.closest(".section")!;
    return {
      pane: section.querySelector<HTMLElement>("[data-pane]")!,
      track: section.querySelector<HTMLElement>("[data-track]")!,
    };
  };

  useEffect(() => {
    const { pane, track } = boxes();
    const travel = () => track.offsetHeight - pane.offsetHeight;

    const onScroll = () => {
      // no long scroll with reduced motion, only the buttons
      if (travel() < 1) return;
      const at = (-track.getBoundingClientRect().top / travel()) * LAST;
      const from = tunnel.here;
      if (Math.abs(at - from) < 0.5 + STICKY) return;
      const next = Math.min(LAST, Math.max(0, Math.round(at)));
      if (next !== from) show(next);
    };
    const point = ({ clientX, clientY }: PointerEvent) => {
      const box = pane.getBoundingClientRect();
      tunnel.pointer = {
        x: ((clientX - box.left) / box.width) * 2 - 1,
        y: 1 - ((clientY - box.top) / box.height) * 2,
      };
    };
    const let1 = () => (tunnel.pointer = null);
    const lift = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") let1();
    };

    const listening = new AbortController();
    const { signal } = listening;
    window.addEventListener("scroll", onScroll, { passive: true, signal });
    pane.addEventListener("pointerdown", point, { signal });
    pane.addEventListener("pointermove", point, { signal });
    pane.addEventListener("pointerup", lift, { signal });
    pane.addEventListener("pointercancel", let1, { signal });
    pane.addEventListener("pointerleave", let1, { signal });

    const watch = new IntersectionObserver(
      ([{ intersectionRatio }]) => {
        if (intersectionRatio >= ENOUGH) tunnel.seen = true;
      },
      { threshold: [0, ENOUGH] },
    );
    watch.observe(pane);
    const sizes = new ResizeObserver(() => {
      tunnel.words = footRef.current!.offsetHeight / pane.offsetHeight;
    });
    sizes.observe(pane);
    sizes.observe(footRef.current!);
    onScroll();
    return () => {
      listening.abort();
      watch.disconnect();
      sizes.disconnect();
      Object.assign(tunnel, { here: 0, pressure: false, seen: false, pointer: null });
    };
  }, [show]);

  const choose = (next: number) => {
    const { pane, track } = boxes();
    const travel = track.offsetHeight - pane.offsetHeight;
    if (travel < 1) return show(next);
    const top = track.getBoundingClientRect().top + window.scrollY;
    glideTo(top + (travel * next) / LAST, 0.9 + 0.25 * Math.abs(next - here), () => {});
  };
  const press = () => {
    tunnel.pressure = !pressure;
    setPressure(!pressure);
  };

  const { id, measure, figure, line } = TUNNEL[here];
  const { maker, name } = getCar(id);
  return (
    <div ref={rootRef} className="tunnel">
      <h2 id="wind-tunnel-title" className="sr-only">
        Wind tunnel
      </h2>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="tunnel-still" src={`/cars/${id}/side.webp`} alt="" loading="lazy" />
      <div ref={footRef} className="tunnel-foot">
        <div className="tunnel-words" aria-live="polite">
          <div key={id}>
            <p className="tunnel-figure">
              {measure} <b>{figure}</b>
            </p>
            <h3>
              {maker} {name}
            </h3>
            <p>{line}</p>
          </div>
        </div>
        <div className="tunnel-side">
          <div className="tunnel-controls">
            <p className="tunnel-legend" data-on={pressure ? "" : undefined} aria-hidden={!pressure}>
              <i />
              <span>Air pulls</span>
              <span>Air pushes</span>
            </p>
            <button type="button" className="tunnel-press" aria-pressed={pressure} onClick={press}>
              {pressure ? "Show the paint" : "Show the pressure"}
            </button>
            <ul aria-label="Cars in the tunnel">
              {TUNNEL.map((car, i) => (
                <li key={car.id}>
                  <button type="button" aria-current={i === here ? "true" : undefined} onClick={() => choose(i)}>
                    {getCar(car.id).short}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <p className="tunnel-note">
            <span>The smoke is an illustration from a simple simulation, not test data. </span>
            The figure is {maker}’s own.
          </p>
        </div>
      </div>
    </div>
  );
}

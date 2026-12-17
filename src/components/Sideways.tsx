"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STUNTS } from "@/content/stunts";
import { glideTo } from "@/lib/scroll";
import { COUNT, hold, nudge, pivotOf, pull, release, rollBy, rollToCard, settle, SHAPE, slide, STEP, TILT } from "@/lib/slide";
import { stunts } from "@/store/stunts";
import { Arrows } from "./Arrows";

// px before a press counts as a drag
const DRAG_FROM = 6;
const LOW = "(max-height: 30rem) and (orientation: landscape)";

const isFlat = () => document.documentElement.dataset.webgl !== "on";
const number = (i: number) => String(i + 1).padStart(2, "0");

export function Sideways() {
  const [photo, setPhoto] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const wheelRef = useRef<SVGSVGElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const draggedRef = useRef(false);

  const toSection = useCallback(() => {
    const { top } = rootRef.current!.closest(".section")!.getBoundingClientRect();
    glideTo(window.scrollY + top, 0.5, () => {});
  }, []);

  const show = useCallback((i: number) => {
    stunts.open = i;
    setPhoto(i);
    rollToCard(i);
  }, []);

  const open = (i: number) => {
    if (draggedRef.current || dialogRef.current!.open) return;
    if (!isFlat()) toSection();
    show(i);
    dialogRef.current!.showModal();
    closeRef.current!.focus();
  };

  const closed = () => {
    stunts.open = null;
    stunts.pointer.x = stunts.pointer.y = 0;
    const root = rootRef.current!;
    root.dataset.back = "";
    setTimeout(() => delete root.dataset.back, 1000);
    const button = listRef.current!.children[photo].querySelector("button");
    button?.focus({ preventScroll: !isFlat() });
  };

  const along = (cards: number) => {
    const list = listRef.current!;
    if (isFlat()) list.scrollBy({ left: cards * (list.children[1] as HTMLElement).offsetWidth * 1.2, behavior: "smooth" });
    else rollBy(cards);
  };

  const arrows = (event: React.KeyboardEvent, step: (cards: number) => void) => {
    const cards = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!cards) return;
    event.preventDefault();
    step(cards);
  };
  const turnPhoto = (cards: number) => show((photo + cards + COUNT) % COUNT);

  useEffect(() => {
    const root = rootRef.current!;
    const list = listRef.current!;
    const items = [...list.children] as HTMLElement[];
    const frame = root.closest<HTMLElement>(".frame")!;
    const low = window.matchMedia(LOW);
    let card = 0;

    const measure = () => {
      stunts.head = headRef.current!.getBoundingClientRect().bottom - frame.getBoundingClientRect().top;
      stunts.low = low.matches;
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(headRef.current!);
    sizes.observe(frame);

    stunts.place = () => {
      const { card: high, foot, width, eye } = stunts;
      const wide = high * SHAPE;
      if (high !== card) {
        card = high;
        list.style.setProperty("--card", `${high}px`);
        list.style.perspective = `${eye}px`;
      }
      const reach = width / 2 / (STEP * high) + 0.8;
      slide.cards.forEach(({ at, height, slope, tail }, i) => {
        const away = at - slide.at;
        const far = Math.abs(away) > reach;
        items[i].toggleAttribute("data-far", far);
        const x = width / 2 + away * STEP * high - wide / 2;
        const y = foot - height * high - high;
        const pivot = pivotOf(tail.value) * wide;
        // same order as pose() in the scene
        items[i].style.transform =
          `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${-slope * TILT}rad) ` +
          `translateX(${pivot.toFixed(2)}px) rotateY(${-tail.value}rad) translateX(${(-pivot).toFixed(2)}px)`;
      });
      wheelRef.current!.style.rotate = `${(slide.cards[slide.middle].tail.value * -150).toFixed(1)}deg`;
    };

    let press: { id: number; x: number; y: number; moved: boolean } | null = null;
    const down = (event: PointerEvent) => {
      draggedRef.current = false;
      if (press || event.button !== 0 || isFlat()) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "mouse") {
        stunts.pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
        stunts.pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
      }
      if (press?.id !== event.pointerId) return;
      const x = event.clientX - press.x;
      if (!press.moved) {
        if (Math.abs(x) < DRAG_FROM || Math.abs(x) < Math.abs(event.clientY - press.y)) return;
        press.moved = draggedRef.current = true;
        press.x = event.clientX;
        list.setPointerCapture(event.pointerId);
        root.dataset.dragging = "";
        hold();
        return;
      }
      pull(-x / (STEP * stunts.card));
    };
    const up = (event: PointerEvent) => {
      if (press?.id !== event.pointerId) return;
      if (press.moved) release();
      press = null;
      // after the click that ends the drag
      setTimeout(() => (draggedRef.current = false));
      delete root.dataset.dragging;
    };
    const leave = () => (stunts.pointer.x = stunts.pointer.y = 0);

    let quiet: ReturnType<typeof setTimeout>;
    const wheel = (event: WheelEvent) => {
      if (isFlat() || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      // or the browser goes back a page
      event.preventDefault();
      nudge(event.deltaX / (STEP * stunts.card));
      clearTimeout(quiet);
      quiet = setTimeout(settle, 140);
    };

    // without 3D the list scrolls, and the glow is CSS
    const scrolled = () => {
      if (!isFlat()) return;
      const middle = list.scrollLeft + list.clientWidth / 2;
      const far = items.map((item) => Math.abs(item.offsetLeft + item.offsetWidth / 2 - middle));
      root.style.setProperty("--shine", STUNTS[far.indexOf(Math.min(...far))].glow);
    };
    const resized = () => {
      if (stunts.open !== null && !isFlat()) toSection();
    };

    const listening = new AbortController();
    const { signal } = listening;
    list.addEventListener("pointerdown", down, { signal });
    root.addEventListener("pointermove", move, { signal });
    list.addEventListener("pointerup", up, { signal });
    list.addEventListener("pointercancel", up, { signal });
    root.addEventListener("pointerleave", leave, { signal });
    list.addEventListener("wheel", wheel, { signal, passive: false });
    list.addEventListener("scroll", scrolled, { signal, passive: true });
    window.addEventListener("resize", resized, { signal });
    return () => {
      listening.abort();
      clearTimeout(quiet);
      sizes.disconnect();
      release();
      stunts.place = null;
      stunts.open = null;
    };
  }, [toSection]);

  const { title, line, car, by, url, source, id } = STUNTS[photo];
  return (
    <div ref={rootRef} className="sideways">
      <div ref={headRef} className="sideways-head">
        <h2 id="stunts-title">Sideways</h2>
        <div>
          <p>
            Fourteen photos on a bend that never ends. <br />
            Throw them and they slide like the cars on them.
          </p>
          <div className="sideways-drive">
            <p aria-hidden="true">
              <svg ref={wheelRef} viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.6">
                <circle cx="18" cy="18" r="15.5" />
                <path d="M3 16.5c8-5 22-5 30 0M14.5 33V22.5L11 19M21.5 33V22.5L25 19M14.5 22.5h7" />
              </svg>
              Drag to drive
            </p>
            <Arrows label="photo" step={along} />
          </div>
        </div>
      </div>

      <ul ref={listRef} onKeyDown={(event) => arrows(event, along)} aria-label="Photos">
        {STUNTS.map((stunt, i) => (
          <li key={stunt.id} onClick={() => open(i)} onFocus={() => !draggedRef.current && rollToCard(i)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/stunts/${stunt.id}-card.webp`} alt="" loading="lazy" draggable={false} />
            <span aria-hidden="true">{number(i)}</span>
            <h3>{stunt.title}</h3>
            <p>{stunt.line}</p>
            <div>
              <p>
                <strong>{stunt.car}</strong>
                <a
                  href={stunt.url}
                  target="_blank"
                  rel="noreferrer"
                  draggable={false}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (draggedRef.current) event.preventDefault();
                  }}
                >
                  Photo by {stunt.by}
                </a>
              </p>
              <button type="button" aria-label={`Open ${stunt.title}`}>
                Open
              </button>
            </div>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialogRef}
        className="photo"
        aria-labelledby="photo-title"
        data-lenis-prevent
        onClose={closed}
        onKeyDown={(event) => arrows(event, turnPhoto)}
        onPointerMove={(event) => {
          stunts.pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
          stunts.pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={id} src={`/stunts/${id}.webp`} alt="" loading="lazy" />
        <div aria-live="polite">
          <span aria-hidden="true">
            {number(photo)} / {COUNT}
          </span>
          <h3 id="photo-title">{title}</h3>
          <p>{line}</p>
          <p>
            <strong>{car}</strong>
            <a href={url} target="_blank" rel="noreferrer">
              Photo by {by} on {source}
            </a>
          </p>
        </div>
        <Arrows label="photo" step={turnPhoto} />
        <button ref={closeRef} type="button" className="photo-close" onClick={() => dialogRef.current!.close()}>
          Close
        </button>
      </dialog>
    </div>
  );
}

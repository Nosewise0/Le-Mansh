"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { STOPS } from "@/content/tour";
import { goToStop, step } from "@/lib/tour-scroll";
import { getDoor, getShowroom, look, spin, useShowroom } from "@/store/showroom";

// px before a press counts as a drag
const DRAG_FROM = 6;
// px sideways to count as a swipe
const SWIPE_FROM = 36;

type Press = { id: number; x: number; y: number; dragX: number; dragY: number; moved: boolean };

export function ShowroomControls() {
  const { phase, here, total, over, around } = useShowroom();
  const tagRef = useRef<HTMLSpanElement>(null);
  const paneRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const tag = tagRef.current!;
    const pane = tag.closest(".section")!.querySelector<HTMLElement>("[data-pane]")!;
    paneRef.current = pane;
    let press: Press | null = null;
    let pinch: { id: number; x: number; y: number; apart: number } | null = null;

    // -1 to 1
    const at = ({ clientX, clientY }: PointerEvent) => {
      const box = pane.getBoundingClientRect();
      const x = clientX - box.left;
      const y = clientY - box.top;
      tag.style.translate = `${x + 14}px ${y + 14}px`;
      return { x: (x / box.width) * 2 - 1, y: 1 - (y / box.height) * 2 };
    };
    const down = ({ button, pointerId: id, clientX: x, clientY: y }: PointerEvent) => {
      if (press && !pinch && getShowroom().around) {
        pinch = { id, x, y, apart: Math.hypot(x - press.x, y - press.y) };
        return;
      }
      if (button !== 0 || press) return;
      press = { id, x, y, dragX: look.dragX, dragY: look.dragY, moved: false };
    };
    const move = (event: PointerEvent) => {
      const mouse = event.pointerType === "mouse";
      if (mouse) look.pointer = at(event);
      if (pinch && press && [press.id, pinch.id].includes(event.pointerId)) {
        const finger = event.pointerId === pinch.id ? pinch : press;
        finger.x = event.clientX;
        finger.y = event.clientY;
        const apart = Math.max(20, Math.hypot(pinch.x - press.x, pinch.y - press.y));
        spin.zoom *= pinch.apart / apart;
        pinch.apart = apart;
        return;
      }
      if (press?.id !== event.pointerId) return;
      const x = event.clientX - press.x;
      const y = event.clientY - press.y;
      if (!press.moved) {
        if (Math.hypot(x, y) < DRAG_FROM) return;
        press.moved = true;
        pane.setPointerCapture(event.pointerId);
        pane.dataset.dragging = "";
      }
      if (getShowroom().around) {
        spin.held = true;
        spin.turn += x / pane.clientWidth;
        spin.lift += y / pane.clientHeight;
        press.x = event.clientX;
        press.y = event.clientY;
        return;
      }
      if (!mouse && getShowroom().phase === "inside" && !getShowroom().around) return;
      look.dragX = press.dragX + x / pane.clientWidth;
      // vertical touch scrolls the page
      if (mouse) look.dragY = press.dragY + y / pane.clientHeight;
    };
    const up = (event: PointerEvent) => {
      if (pinch && (event.pointerId === pinch.id || event.pointerId === press?.id)) {
        if (press && event.pointerId === press.id) press = { ...press, id: pinch.id, x: pinch.x, y: pinch.y };
        pinch = null;
        return;
      }
      if (press?.id !== event.pointerId) return;
      const { phase, around } = getShowroom();
      const x = event.clientX - press.x;
      // the browser took the finger for scrolling
      if (event.type === "pointerup") {
        if (!press.moved) getDoor()?.open(at(event));
        else if (event.pointerType !== "mouse" && phase === "inside" && !around && Math.abs(x) > SWIPE_FROM) {
          setTimeout(step, 30, x < 0 ? 1 : -1);
        }
      }
      press = null;
      spin.held = false;
      delete pane.dataset.dragging;
    };
    const leave = () => {
      look.pointer = null;
      if (!press?.moved) press = null;
    };

    const listening = new AbortController();
    const { signal } = listening;
    pane.addEventListener("pointerdown", down, { signal });
    pane.addEventListener("pointermove", move, { signal });
    pane.addEventListener("pointerup", up, { signal });
    pane.addEventListener("pointercancel", up, { signal });
    pane.addEventListener("pointerleave", leave, { signal });
    return () => {
      listening.abort();
      look.pointer = null;
    };
  }, []);

  useEffect(() => {
    paneRef.current!.toggleAttribute("data-over", over);
  }, [over]);

  const walkable = phase === "opening" || phase === "inside";
  useLayoutEffect(() => {
    const section = paneRef.current?.closest<HTMLElement>(".section");
    if (!section) return;
    section.dataset.phase = phase;
    section.toggleAttribute("data-around", around !== null);
    // keep Lenis off the wheel here
    section.toggleAttribute("data-lenis-prevent", around !== null);
    const track = section.querySelector<HTMLElement>("[data-track]")!;
    track.style.setProperty("--screens", String(walkable ? STOPS : 1));
  }, [phase, walkable, around]);
  useEffect(() => {
    if (phase === "opening") goToStop(0);
  }, [phase]);

  const busy = phase === "opening" || phase === "closing";
  const label =
    phase === "arriving" ? `${here} of ${total} cars here` : "Open the showroom";
  return (
    <>
      <div className="door" inert={phase === "inside"} data-busy={busy || phase === "inside" ? "" : undefined}>
        <button
          type="button"
          aria-disabled={phase === "arriving" || busy}
          className="button"
          onClick={() => getDoor()?.open()}
        >
          {label}
        </button>
        <p>Press the building, or drag to look around</p>
      </div>
      <span ref={tagRef} className="door-tag" data-on={over ? "" : undefined} aria-hidden="true">
        Open
      </span>
    </>
  );
}

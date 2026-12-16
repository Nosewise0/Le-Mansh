"use client";

import { useEffect, useRef, useState } from "react";
import { getCar, LICENCES, type Car, type CarId } from "@/content/cars";
import { placeOf, TOUR } from "@/content/tour";
import { goToStop } from "@/lib/tour-scroll";
import { setPaint, usePaint } from "@/store/paints";
import { getShowroom, setShowroom, spin, useShowroom, type ViewName, type WallLook } from "@/store/showroom";
import { topSpeed } from "./Tour";

const VIEWS: [ViewName, string][] = [
  ["three-quarter", "Three quarter"],
  ["front", "Front"],
  ["side", "Side"],
  ["rear", "Rear"],
  ["top", "Top"],
];
const WALLS: [WallLook, string][] = [
  ["match", "To match"],
  ["white", "White"],
  ["stripes", "Stripes"],
];
const BASIS = { dry: ", dry", din: "" };

const KEY_TURN = 0.06;

export function lookAt(id: CarId | null) {
  setShowroom({ around: id, view: id && "three-quarter" });
  if (id) goToStop(placeOf(id) + 1);
}

export function CloseUp() {
  const { around, view, walls, lampsOff } = useShowroom();
  const [shown, setShown] = useState<CarId>(around ?? TOUR[0]);
  const rootRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // keep the last car while it slides out
  if (around && around !== shown) setShown(around);
  const car: Car = getCar(shown);
  const open = around !== null;

  useEffect(() => {
    if (open) backRef.current!.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    bodyRef.current!.scrollTop = 0;
  }, [shown]);

  useEffect(() => {
    if (!open) return;
    const section = rootRef.current!.closest<HTMLElement>(".section")!;
    const body = bodyRef.current!;

    const onWheel = (event: WheelEvent) => {
      // leave browser zoom alone
      if (event.ctrlKey) return;
      const overBody = event.target instanceof Node && body.contains(event.target);
      if (overBody && body.scrollHeight > body.clientHeight) return;
      event.preventDefault();
      const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      if (!body.parentElement!.contains(event.target as Node)) {
        spin.zoom *= Math.exp(Math.max(-200, Math.min(200, event.deltaY * lines)) * 0.0012);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      const { key, target } = event;
      if (document.querySelector("dialog[open]")) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (key === "Escape") return lookAt(null);
      // arrows inside a radio group belong to the group
      if (target instanceof HTMLInputElement || (target instanceof Node && body.contains(target))) return;
      if (key === "ArrowLeft") spin.turn -= KEY_TURN;
      else if (key === "ArrowRight") spin.turn += KEY_TURN;
      else if (key === "ArrowUp") spin.lift += KEY_TURN;
      else if (key === "ArrowDown") spin.lift -= KEY_TURN;
      else if (key === "+" || key === "=") spin.zoom *= 0.88;
      else if (key === "-") spin.zoom *= 1.14;
      else if (key !== "PageUp" && key !== "PageDown") return;
      event.preventDefault();
    };
    section.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      section.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const next = (way: 1 | -1) => lookAt(TOUR[(placeOf(shown) + way + TOUR.length) % TOUR.length]);
  const wall = walls[shown] ?? "match";
  const lit = !lampsOff[shown];
  const { engine, power, torque, torqueOf, zeroTo100, topSpeed: top, weight } = car.figures;
  return (
    <div ref={rootRef} className="closeup" inert={!open} data-on={open ? "" : undefined}>
      <button ref={backRef} type="button" className="closeup-back" onClick={() => lookAt(null)}>
        <svg viewBox="0 0 16 12" aria-hidden="true">
          <path d="M6 1 1 6l5 5M1 6h14" />
        </svg>
        Back to the hall
      </button>

      <div className="closeup-views" role="group" aria-label="View">
        {VIEWS.map(([name, label]) => (
          <button
            key={name}
            type="button"
            aria-pressed={view === name}
            onClick={() => setShowroom({ view: name })}
          >
            {label}
          </button>
        ))}
        <span>or drag to turn it</span>
      </div>

      <aside className="closeup-panel" aria-label={`${car.maker} ${car.name}`}>
        <div ref={bodyRef} className="closeup-body">
          <h3>
            {car.maker} {car.name}
          </h3>
          <p>{car.line}</p>
          <Paints id={shown} car={car} />

          <fieldset className="closeup-wall">
            <legend>Light wall</legend>
            {WALLS.map(([look, label]) => (
              <label key={look}>
                <input
                  type="radio"
                  name="wall"
                  className="sr-only"
                  checked={wall === look}
                  onChange={() => setShowroom({ walls: { ...getShowroom().walls, [shown]: look } })}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>

          <label className="closeup-lamps">
            Headlights
            <input
              type="checkbox"
              role="switch"
              className="sr-only"
              checked={lit}
              onChange={() => setShowroom({ lampsOff: { ...getShowroom().lampsOff, [shown]: lit } })}
            />
            <i />
          </label>

          <dl>
            {(
              [
                ["Engine", engine],
                ["Power", `${power.toLocaleString("en")} PS`],
                [`Torque${torqueOf ? `, ${torqueOf}` : ""}`, `${torque.toLocaleString("en")} Nm`],
                ["0 to 100", `${zeroTo100.toFixed(1)} s`],
                [`Top speed${top.kind === "limited" ? ", limited" : ""}`, topSpeed(car)],
                weight
                  ? [`Weight${BASIS[weight.basis]}`, `${weight.kg.toLocaleString("en")} kg`]
                  : ["Weight", "Not published"],
              ] as const
            ).map(([label, figure]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{figure}</dd>
              </div>
            ))}
          </dl>
          <p className="closeup-credit">
            3D model by{" "}
            <a href={car.model.url} target="_blank" rel="noreferrer">
              {car.model.author}
            </a>
            , changed,{" "}
            <a href={LICENCES[car.model.licence]} target="_blank" rel="noreferrer license">
              {car.model.licence}
            </a>
          </p>
        </div>
        <div className="closeup-next">
          <button type="button" onClick={() => next(-1)}>
            Previous
          </button>
          <button type="button" onClick={() => next(1)}>
            Next car
          </button>
        </div>
      </aside>
    </div>
  );
}

function Paints({ id, car }: { id: CarId; car: Car }) {
  const chosen = usePaint(id);
  return (
    <fieldset className="closeup-paints">
      <legend>
        Paint <strong aria-live="polite">{chosen.name}</strong>
      </legend>
      {car.paints.map(({ id: paint, name, color }) => (
        <label key={`${id}/${paint}`} title={name}>
          <input
            type="radio"
            name="paint"
            className="sr-only"
            aria-label={name}
            checked={chosen.id === paint}
            onChange={() => setPaint(id, paint)}
          />
          <span style={{ "--paint": color } as React.CSSProperties} />
        </label>
      ))}
    </fieldset>
  );
}

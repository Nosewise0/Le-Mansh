"use client";

import { useEffect, useRef, useState } from "react";
import { getCar, type Car, type CarId } from "@/content/cars";
import { carAt, STOPS, TOUR } from "@/content/tour";
import { gsap } from "@/lib/gsap";
import { goToStop, scrollStop, watchTour } from "@/lib/tour-scroll";
import { getDoor, useShowroom } from "@/store/showroom";
import { CloseUp, lookAt } from "./CloseUp";

const LAST = STOPS - 1;
const PLACES = [1000, 100, 10, 1];

export const topSpeed = ({ figures: { topSpeed } }: Car) =>
  `${topSpeed.kind === "over" ? "over " : ""}${topSpeed.kmh} km/h`;

export function Tour() {
  const { phase, around } = useShowroom();
  const [stop, setStop] = useState(0);
  const [shown, setShown] = useState<Car>(getCar(TOUR[0]));
  const needleRef = useRef<HTMLSpanElement>(null);
  const walkRef = useRef<HTMLButtonElement>(null);
  const inside = phase === "inside";

  useEffect(() => watchTour(), []);

  useEffect(() => {
    if (!inside) return;
    const needle = needleRef.current!;
    let last = -1;
    const read = () => {
      const s = Math.min(LAST, Math.max(0, scrollStop()));
      if (s === last) return;
      last = s;
      needle.style.left = `${(s / LAST) * 100}%`;
      const stop = Math.round(s);
      setStop(stop);
      const id = carAt(stop);
      // keep the last car while it fades out
      if (id) setShown(getCar(id));
    };
    read();
    gsap.ticker.add(read);
    return () => gsap.ticker.remove(read);
  }, [inside]);

  const wasAround = useRef(false);
  useEffect(() => {
    if (wasAround.current && !around) walkRef.current!.focus({ preventScroll: true });
    wasAround.current = around !== null;
  }, [around]);

  const hall = inside && !around;
  const atCar = hall && carAt(stop) !== undefined;
  const { power, zeroTo100, topSpeed: top, torque, torqueOf } = shown.figures;
  const rest = shown.name.replace(shown.short, "").trim();
  return (
    <div className="tour" inert={!inside} data-on={inside ? "" : undefined}>
      <div
        className="card"
        inert={!atCar}
        data-on={atCar ? "" : undefined}
        data-side={TOUR.indexOf(shown.id as (typeof TOUR)[number]) % 2 ? "left" : "right"}
      >
        <div aria-live="polite">
          <p className="card-power">
            <Counter value={power} />
            <span className="sr-only">{power}</span> PS
          </p>
          <h3>
            <span>{shown.maker}</span> <strong>{shown.short}</strong> {rest && <em>{rest}</em>}
          </h3>
          <p className="card-line">{shown.line}</p>
          <dl>
            <div>
              <dt>0 to 100</dt>
              <dd>{zeroTo100.toFixed(1)} s</dd>
            </div>
            <div>
              <dt>Top speed{top.kind === "limited" && ", limited"}</dt>
              <dd>{topSpeed(shown)}</dd>
            </div>
            <div>
              <dt>Torque{torqueOf && `, ${torqueOf}`}</dt>
              <dd>{torque} Nm</dd>
            </div>
          </dl>
        </div>
        <button ref={walkRef} type="button" className="button" onClick={() => lookAt(shown.id as CarId)}>
          Walk around it
        </button>
      </div>

      <div className="tour-end" inert={!hall || atCar} data-on={hall && !atCar ? "" : undefined}>
        <button
          type="button"
          className="button"
          onClick={() => (stop === 0 ? goToStop(0, () => getDoor()?.close()) : goToStop(0))}
        >
          {stop === 0 ? "Step outside" : "Back to the door"}
        </button>
      </div>

      <nav className="dial" inert={!hall} data-on={hall ? "" : undefined} aria-label="Cars in the hall">
        <div className="dial-scale">
          {TOUR.map((id, i) => {
            const car = getCar(id);
            return (
              <button
                key={id}
                type="button"
                aria-label={`${car.maker} ${car.name}`}
                aria-current={stop === i + 1 ? "true" : undefined}
                style={{ left: `${((i + 1) / LAST) * 100}%` }}
                onClick={() => goToStop(i + 1)}
              >
                <strong>{car.short}</strong>
                <small>{car.maker}</small>
              </button>
            );
          })}
          <span ref={needleRef} className="dial-needle" />
        </div>
      </nav>
      <CloseUp />
    </div>
  );
}

function Counter({ value }: { value: number }) {
  return (
    <span className="counter" aria-hidden="true">
      {PLACES.map((place, i) => (
        <span key={place}>
          <span
            style={{
              translate: `0 ${-(Math.floor(value / place) % 10) * 10}%`,
              transitionDelay: `${(PLACES.length - 1 - i) * 0.07}s`,
            }}
          >
            {Array.from({ length: 10 }, (_, digit) => (
              <i key={digit}>{digit}</i>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

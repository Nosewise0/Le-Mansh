"use client";

import { useEffect, useRef, useState } from "react";
import { getCar, LICENCES, type CarId } from "@/content/cars";
import { SITE_NAME } from "@/content/site";
import { TOUR } from "@/content/tour";
import { slashOf } from "@/lib/slash";
import { letters, useDown } from "@/store/letters";
import { usePaint } from "@/store/paints";

const COUNT = SITE_NAME.replace(/\s/g, "").length;

const list = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0];

// which cars came under which licence
const SHARED = (Object.keys(LICENCES) as (keyof typeof LICENCES)[]).map((licence) => ({
  licence,
  cars: list(TOUR.filter((id) => getCar(id).model.licence === licence).map((id) => getCar(id).short)),
}));

export function Footer() {
  const [car, setCar] = useState<CarId>(TOUR[0]);
  const [driven, setDriven] = useState(false);
  const down = useDown();
  const floorRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const watch = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (isIntersecting) letters.seen = true;
      },
      { threshold: 0.5 },
    );
    watch.observe(floorRef.current!);
    return () => {
      watch.disconnect();
      Object.assign(letters, { car: TOUR[0], seen: false, order: null, standUp: false });
    };
  }, []);

  const choose = (id: CarId) => {
    setCar(id);
    pick(id);
  };
  const driveTo = (event: React.MouseEvent) => {
    setDriven(true);
    sendTo(event);
  };

  return (
    <footer id="letters" className="footer" data-ground="dark" aria-labelledby="letters-title">
      <div className="hall" data-track>
        <div className="hall-pane" data-pane aria-hidden="true" />
        <p className="hall-word" aria-hidden="true">
          {SITE_NAME}
        </p>
        <button
          ref={floorRef}
          type="button"
          className="hall-floor"
          aria-label="Drive at the next letter"
          // a mouse drives at once, and follows while the button is held
          onPointerDown={(event) => {
            if (event.pointerType !== "mouse" || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            driveTo(event);
          }}
          onPointerMove={(event) => {
            if (event.pointerType === "mouse" && event.buttons & 1) driveTo(event);
          }}
          onClick={(event) => {
            if ((event.nativeEvent as PointerEvent).pointerType !== "mouse") driveTo(event);
          }}
        />

        <div className="hall-info">
          <div className="hall-top">
            <h2 id="letters-title">
              <span className="hall-count" role="status">
                {down === COUNT ? `All ${COUNT} down` : `${down} of ${COUNT} down`}
              </span>
              <span className="hall-name">{SITE_NAME}</span>
            </h2>
            <p className="hall-hint" data-off={driven || undefined}>
              Press anywhere and the car drives there.
            </p>
            <div className="hall-keys">
              <button type="button" className="hall-up" aria-disabled={down === 0} onClick={() => down > 0 && standUp()}>
                Stand them up
              </button>
              <a href="#top">Back to the top</a>
            </div>
          </div>

          <div className="hall-credits">
            <h3 id="hall-cars">
              <span className="hall-count">Pick a car to drive</span>
              <span className="hall-name">3D models</span>
            </h3>
            <ul aria-labelledby="hall-cars">
              {TOUR.map((id) => (
                <Credit key={id} id={id} chosen={id === car} onPick={choose} />
              ))}
            </ul>
            <div className="hall-legal">
              <p>
                {SHARED.map(({ licence, cars }) => (
                  <span key={licence}>
                    The {cars} were shared on Sketchfab under{" "}
                    <a href={LICENCES[licence]} target="_blank" rel="noreferrer license">
                      {licence}
                    </a>
                    {". "}
                  </span>
                ))}
                All six were simplified, cut into parts and given new paint for this site.
              </p>
              <p>
                {SITE_NAME} is a school activity project, made for learning only. It is not a real showroom, and it is not
                connected to or approved by any car maker. The names and badges belong to the companies that make the cars. Figures are those
                published for each car when new; check with the maker before relying on them.
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

function pick(id: CarId) {
  letters.car = id;
}

function standUp() {
  letters.standUp = true;
}

function sendTo({ currentTarget, clientX, clientY, detail, type }: React.MouseEvent) {
  const { left, top } = currentTarget.getBoundingClientRect();
  // a click without a press comes from the keyboard
  letters.order = type === "click" && detail === 0 ? "next" : { x: clientX - left, y: clientY - top };
}

type CreditProps = { id: CarId; chosen: boolean; onPick: (id: CarId) => void };

function Credit({ id, chosen, onPick }: CreditProps) {
  const { maker, name, short, model } = getCar(id);
  const paint = usePaint(id);
  return (
    <li data-chosen={chosen || undefined} style={{ "--slash": slashOf(paint) } as React.CSSProperties}>
      <button type="button" aria-pressed={chosen} aria-label={`Drive the ${maker} ${name}`} onClick={() => onPick(id)}>
        {short}
      </button>
      <span className="hall-name">{short}</span>
      <p>
        Model by{" "}
        <a href={model.url} target="_blank" rel="noreferrer">
          {model.author}
        </a>
      </p>
    </li>
  );
}

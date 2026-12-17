"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { getCar, type CarId } from "@/content/cars";
import { SITE_NAME } from "@/content/site";
import { placeOf, TOUR } from "@/content/tour";
import { REDUCED_MOTION } from "@/lib/capabilities";
import { drawPass, drawPlate, type Pass } from "@/lib/draw-pass";
import { glideTo } from "@/lib/scroll";
import { slashOf } from "@/lib/slash";
import { booking } from "@/store/booking";
import { getPaint, setPaint, usePaint } from "@/store/paints";

// ms, keep in step with globals.css
const PRINTING = 1700;
const TEARING = 600;
const STAMPING = 700;
// a photo that never comes shouldn't stop the printer
const MAX_WAIT = 5000;

const DAYS = 7;
const SATURDAY = 6;

type Step = "form" | "waiting" | "printing" | "torn" | "stamped";
type Printed = Pass & { picture: string };

const sleep = (ms: number) =>
  new Promise((done) => setTimeout(done, window.matchMedia(REDUCED_MOTION).matches ? 0 : ms));

const css = (values: Record<`--${string}`, string | number>) => values as React.CSSProperties;

// the server doesn't know what day it is for the visitor
const never = () => () => {};
const useToday = () =>
  useSyncExternalStore(
    never,
    () => new Date().toDateString(),
    () => "",
  );

function daysAfter(today: string) {
  return Array.from({ length: DAYS }, (_, i) => {
    if (!today) return { weekday: "", date: "", full: "", isSaturday: i === 0 };
    const day = new Date(today);
    day.setDate(day.getDate() + i + 1);
    const part = (options: Intl.DateTimeFormatOptions) => day.toLocaleDateString("en-GB", options);
    const weekday = part({ weekday: "short" });
    return {
      weekday,
      date: String(day.getDate()),
      full: `${weekday} ${day.getDate()} ${part({ month: "long" })}`,
      isSaturday: day.getDay() === SATURDAY,
    };
  });
}

const send = (out: boolean) => {
  booking.out = out;
};

// ms, the form is hidden until then
const FORM_BACK = 450;

export function Booking() {
  const [car, setCar] = useState<CarId>(TOUR[0]);
  const [driver, setDriver] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const [nameless, setNameless] = useState(false);
  const [step, setStep] = useState<Step>("form");
  const [pass, setPass] = useState<Printed | null>(null);
  const [sides, setSides] = useState<Partial<Record<CarId, string>>>({});
  const rootRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const cardsRef = useRef<HTMLFieldSetElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  // a newer run makes older ones stop
  const runRef = useRef(0);
  const errorId = useId();

  const days = daysAfter(useToday());
  const day = picked ?? days.findIndex(({ isSaturday }) => isSaturday);
  const paint = usePaint(car);
  const { maker, name, short, paints } = getCar(car);
  const bay = placeOf(car) + 1;
  const side = sides[car] ?? `/cars/${car}/side.webp`;

  useEffect(() => {
    const root = rootRef.current!;
    const pane = root.closest(".section")!.querySelector<HTMLElement>("[data-pane]")!;
    const track = root.closest<HTMLElement>("[data-track]")!;
    const column = root.querySelector<HTMLElement>(".booking-pass")!;

    const measure = () => {
      const page = track.getBoundingClientRect().top;
      const from = (item: HTMLElement) => {
        const { left, right, top, bottom } = item.getBoundingClientRect();
        return { left, right, top: top - page, bottom: bottom - page };
      };
      const upright = getComputedStyle(root).getPropertyValue("--upright") === "1";
      const title = from(titleRef.current!);
      const cards = from(cardsRef.current!);
      const { offsetWidth: width, offsetHeight: height } = pane;
      const pages = track.offsetHeight - height;
      if (upright) {
        Object.assign(booking.room, {
          left: 0,
          right: width,
          floor: cards.top - Math.max(26, height * 0.035),
          word: { left: title.left, right: width - title.left, top: title.bottom + 16 },
          travel: pages,
          lowest: Math.max(150, width * 0.45),
        });
      } else {
        const edge = from(column).left - title.left;
        // sticky, so count from the first screen
        const line = cardsRef.current!.offsetTop;
        Object.assign(booking.room, {
          left: title.left,
          right: edge,
          floor: line - height * 0.13,
          word: { left: Math.min(title.right + width * 0.04, edge * 0.5), right: edge - width * 0.03, top: height * 0.1 },
          travel: 0,
        });
      }
    };
    const sizes = new ResizeObserver(measure);
    for (const item of [root, pane, titleRef.current!, cardsRef.current!]) sizes.observe(item);

    const watch = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (isIntersecting) booking.seen = true;
      },
      { rootMargin: "-35% 0px" },
    );
    watch.observe(track);

    const links = new Map<CarId, string>();
    booking.portrait = (id, picture) =>
      picture.toBlob((blob) => {
        if (!blob) return;
        const old = links.get(id);
        const link = URL.createObjectURL(blob);
        links.set(id, link);
        setSides((all) => ({ ...all, [id]: link }));
        // the old one is still on the page for a moment
        if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
      }, "image/webp");
    return () => {
      sizes.disconnect();
      watch.disconnect();
      for (const link of links.values()) URL.revokeObjectURL(link);
      Object.assign(booking, { car: TOUR[0], out: false, seen: false, portrait: null });
    };
  }, []);

  const backToForm = () => {
    runRef.current++;
    send(false);
    setStep("form");
  };

  const again = (byKeyboard: boolean) => {
    backToForm();
    // not on touch, or the phone's keyboard jumps up
    if (byKeyboard) setTimeout(() => nameRef.current?.focus(), FORM_BACK);
  };

  const choose = (id: CarId) => {
    booking.car = id;
    setCar(id);
    if (step !== "form") backToForm();
  };

  const photograph = async (): Promise<HTMLCanvasElement> => {
    const staged = rootRef.current!.closest<HTMLElement>(".section")!.dataset.staged !== undefined;
    const { shoot } = booking;
    const photo =
      staged && shoot
        ? await Promise.race([
            new Promise<HTMLCanvasElement>(shoot),
            new Promise<null>((done) => setTimeout(done, MAX_WAIT, null)),
          ])
        : null;
    return photo ?? drawPlate(side, slashOf(getPaint(car)));
  };

  const makePass = async (event: React.FormEvent) => {
    event.preventDefault();
    if (step !== "form") return;
    const written = driver.trim();
    if (!written) {
      setNameless(true);
      nameRef.current!.focus();
      return;
    }
    const run = ++runRef.current;
    const isOld = () => run !== runRef.current;
    setStep("waiting");
    const photo = await photograph();
    if (isOld()) return;

    setPass({
      maker,
      name,
      short,
      bay,
      paint: getPaint(car).name,
      driver: written,
      day: days[day].full,
      photo,
      picture: photo.toDataURL("image/jpeg", 0.92),
    });
    setStep("printing");
    // where the page is longer than the screen, show the whole pass
    const track = rootRef.current!.closest<HTMLElement>("[data-track]")!.getBoundingClientRect();
    if (track.height > window.innerHeight + 1) {
      glideTo(window.scrollY + track.bottom - window.innerHeight, PRINTING / 1000, () => {});
    }
    await sleep(PRINTING);
    if (isOld()) return;
    setStep("torn");
    await sleep(TEARING);
    if (isOld()) return;
    setStep("stamped");
    await sleep(STAMPING);
    if (isOld()) return;
    send(true);
    doneRef.current!.focus({ preventScroll: true });
  };

  const save = async () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await drawPass(pass!));
    link.download = `le-mansh-demo-pass-${pass!.short.toLowerCase()}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };

  const filling = step === "form" || step === "waiting";
  return (
    <form
      ref={rootRef}
      className="booking"
      data-step={step}
      style={css({ "--slash": slashOf(paint) })}
      noValidate
      onSubmit={(event) => void makePass(event)}
    >
      <div className="booking-stage">
        <h2 ref={titleRef} id="booking-title">
          Take <br />
          one out
        </h2>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="booking-still" src={side} alt="" loading="lazy" />
        <fieldset ref={cardsRef} className="booking-cards">
          <legend>Which one?</legend>
          <div>
            {TOUR.map((id) => (
              <Card key={id} id={id} side={sides[id]} checked={id === car} onPick={choose} />
            ))}
          </div>
        </fieldset>
      </div>

      <div className="booking-pass">
        <div className="pass" data-kind="form" inert={step !== "form"} aria-hidden={!filling}>
          <div className="pass-top">
            <Head maker={maker} short={short} bay={bay} />
            <div className="pass-plate">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={car} src={side} alt={`${maker} ${name} from the side`} loading="lazy" />
            </div>
            <fieldset className="pass-paints">
              <legend>
                Paint <strong aria-live="polite">{paint.name}</strong>
              </legend>
              <div>
                {paints.map(({ id, name: label, color }) => (
                  <label key={`${car}/${id}`} title={label}>
                    <input
                      type="radio"
                      name="pass-paint"
                      className="sr-only"
                      aria-label={label}
                      checked={paint.id === id}
                      onChange={() => setPaint(car, id)}
                    />
                    <span style={css({ "--paint": color })} />
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div className="pass-stub">
            <label className="pass-name">
              Driver
              <input
                ref={nameRef}
                type="text"
                value={driver}
                placeholder="Your name"
                maxLength={28}
                autoComplete="off"
                spellCheck={false}
                required
                aria-invalid={nameless}
                aria-describedby={nameless ? errorId : undefined}
                onChange={({ target }) => {
                  setDriver(target.value);
                  setNameless(false);
                }}
              />
            </label>
            <p id={errorId} className="pass-error" role="alert">
              {nameless && "Type a name first. Any name will do."}
            </p>
            <fieldset className="pass-days">
              <legend>
                Day <strong>{days[day].full || " "}</strong>
              </legend>
              <div>
                {days.map(({ weekday, date, full }, i) => (
                  <label key={i}>
                    <input
                      type="radio"
                      name="pass-day"
                      className="sr-only"
                      aria-label={full || `Day ${i + 1}`}
                      checked={i === day}
                      onChange={() => setPicked(i)}
                    />
                    <span>
                      {weekday || " "}
                      <b>{date || " "}</b>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit" className="button">
              Make my pass
            </button>
            <p className="pass-note">A design demo. Nothing is sent or saved.</p>
          </div>
        </div>

        {pass && !filling && (
          <div ref={doneRef} className="printed" tabIndex={-1} role="group" aria-label="Your demo pass">
            <div className="printed-slot">
              <div className="pass" data-kind="print">
                <div className="pass-top">
                  <Head maker={pass.maker} short={pass.short} bay={pass.bay} />
                  <div className="pass-plate">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={pass.picture} alt={`${pass.maker} ${pass.name} in ${pass.paint} on the stage`} />
                  </div>
                  <dl className="pass-facts">
                    <div>
                      <dt>Car</dt>
                      <dd>
                        {pass.maker} {pass.name}
                      </dd>
                    </div>
                    <div>
                      <dt>Paint</dt>
                      <dd>{pass.paint}</dd>
                    </div>
                  </dl>
                </div>
                <div className="pass-stub">
                  <dl>
                    <dt>Driver</dt>
                    <dd className="pass-driver" style={css({ "--letters": pass.driver.length })}>
                      {pass.driver}
                    </dd>
                    <dt>Day</dt>
                    <dd>{pass.day}</dd>
                  </dl>
                  <p className="pass-stamp">
                    Demo pass,
                    <br /> not a booking
                  </p>
                </div>
              </div>
            </div>
            <div className="printed-keys">
              <button type="button" className="button" onClick={() => void save()}>
                Save the pass
              </button>
              <button type="button" onClick={({ detail }) => again(detail === 0)}>
                Make another
              </button>
            </div>
          </div>
        )}
        <p className="sr-only" role="status">
          {step === "stamped" && "Your demo pass is ready. It is not a booking."}
        </p>
      </div>
    </form>
  );
}

function Head({ maker, short, bay }: { maker: string; short: string; bay: number }) {
  return (
    <>
      <p className="pass-head">
        <b>{SITE_NAME}</b> <span>{maker}</span> <b>Bay {bay}</b>
      </p>
      <p className="pass-car" style={css({ "--letters": short.length })}>
        {short}
      </p>
    </>
  );
}

type CardProps = { id: CarId; side?: string; checked: boolean; onPick: (id: CarId) => void };

function Card({ id, side, checked, onPick }: CardProps) {
  const { maker, name, short } = getCar(id);
  const paint = usePaint(id);
  return (
    <label style={css({ "--slash": slashOf(paint) })}>
      <input
        type="radio"
        name="booking-car"
        className="sr-only"
        aria-label={`${maker} ${name}`}
        checked={checked}
        onChange={() => onPick(id)}
      />
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={side ?? `/cars/${id}/side.webp`} alt="" loading="lazy" />
        {short}
      </span>
    </label>
  );
}

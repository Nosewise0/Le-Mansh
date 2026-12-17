"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FILM_LICENCE, FILMS, FPS, SECONDS } from "@/content/films";
import { maxPixelRatio, REDUCED_MOTION } from "@/lib/capabilities";
import { angleOf, COUNT, dial, filmAt, LAST, lean, moveDial, pointAt, startSweep, type Layout } from "@/lib/dial";
import { drawDial, filmBox, outline } from "@/lib/draw-dial";
import { gsap } from "@/lib/gsap";
import { glideTo } from "@/lib/scroll";
import { Arrows } from "./Arrows";

const DEG = Math.PI / 180;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
// s the needle must rest before the sharp film loads
const REST = 0.3;
const FADE = 0.35;
const SWIPE = 40;

type Desk = { goTo: (stop: number) => void; enlarge: () => void; shrink: () => void; turn: (way: number) => void };

// Keeps one copy of the current frame, so seven slices don't read the video seven times.
function frameOf(video: HTMLVideoElement) {
  const copy = document.createElement("canvas");
  const pen = copy.getContext("2d", { alpha: false })!;
  let at = "";
  return () => {
    const now = `${video.src} ${Math.floor(video.currentTime * FPS)}`;
    if (now !== at && video.readyState > 1) {
      at = now;
      const { videoWidth: width, videoHeight: height } = video;
      if (copy.width !== width || copy.height !== height) Object.assign(copy, { width, height });
      pen.drawImage(video, 0, 0);
    }
    return copy;
  };
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function Films() {
  // 0 is the idle stop, 1 the first film
  const [stop, setStop] = useState(0);
  const [playing, setPlaying] = useState(true);
  const trackRef = useRef<HTMLDivElement>(null);
  const spaceRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLElement>(null);
  const numbersRef = useRef<HTMLUListElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const sharpRef = useRef<HTMLVideoElement>(null);
  const largeRef = useRef<HTMLButtonElement>(null);
  const wantRef = useRef(true);
  const deskRef = useRef<Desk>(null);

  const play = useCallback((on: boolean) => {
    wantRef.current = on;
    setPlaying(on);
  }, []);

  useEffect(() => {
    const track = trackRef.current!;
    const frame = track.firstElementChild as HTMLElement;
    const canvas = canvasRef.current!;
    const pen = canvas.getContext("2d")!;
    const dialog = dialogRef.current!;
    const screen = screenRef.current!;
    const sharp = sharpRef.current!;
    const numbers = [...numbersRef.current!.children] as HTMLElement[];
    const reduced = window.matchMedia(REDUCED_MOTION);
    const sheet = document.createElement("video");
    Object.assign(sheet, { muted: true, loop: true, playsInline: true, preload: "auto" });
    const still = new Image();
    still.fetchPriority = "low";
    still.src = "/films/sheet.webp";
    const sheetFrame = frameOf(sheet);
    const sharpFrame = frameOf(sharp);

    let layout: Layout;
    let size = { width: 0, height: 0 };
    // the goal when the scroll doesn't drive the dial
    let goal = 1;
    let pulled: number | null = null;
    let seen = false;
    let swept = false;
    let shownStop = 0;
    let rested = 0;
    let loaded = -1;
    let ready = false;
    let fade = 0;
    let sheetSeen = false;
    let moment = 0;
    let drawn = "";
    let wasPlaying = true;
    let growing: Animation[] = [];

    // px of scroll while the dial is pinned, 0 when it isn't
    let travel = 0;
    const pinned = () => travel > 1;
    const scrollStop = () => (-track.getBoundingClientRect().top / travel) * LAST;
    const here = () => (pinned() ? Math.round(clamp(scrollStop(), 0, LAST)) : goal);

    const measure = () => {
      const { width, height } = frame.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio, maxPixelRatio());
      size = { width, height };
      travel = track.offsetHeight - height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      const space = spaceRef.current!;
      if (space.offsetHeight) {
        const radius = width * 1.55;
        layout = {
          x: width / 2,
          y: space.offsetTop + radius + 30,
          radius,
          inner: radius - space.offsetHeight + 30,
          pop: 0,
          open: 2 * Math.asin((width * 0.43) / radius),
          closed: 12 * DEG,
          turning: true,
        };
      } else {
        const radius = Math.min(height * 0.808, width * 0.455);
        layout = {
          x: width / 2,
          y: height + 1,
          radius,
          inner: radius * (height < 480 ? 0.43 : 0.368),
          pop: radius * 0.034,
          open: 66 * DEG,
          closed: 19 * DEG,
          turning: false,
        };
      }
      frame.style.setProperty("--r", `${layout.radius.toFixed(1)}px`);
      drawn = "";
    };

    const load = (film: number) => {
      if (loaded === film) return;
      loaded = film;
      ready = false;
      fade = 0;
      const small = Math.min(window.innerWidth, window.innerHeight) < 600;
      sharp.src = `/films/${FILMS[film].id}${small ? "-small" : ""}.mp4`;
      sharp.load();
    };
    const run = (video: HTMLVideoElement, on: boolean) => {
      if (!on) return void (video.paused || video.pause());
      if (!video.paused || !video.src) return;
      video.play().catch((error: Error) => {
        // the browser won't autoplay, so offer Play
        if (error.name === "NotAllowedError") play(false);
      });
    };

    const tick = (_: number, deltaMs: number) => {
      const large = dialog.open;
      if (!seen && !large) return;
      const seconds = Math.min(deltaMs / 1000, 0.05);
      const on = wantRef.current && !document.hidden;

      const at = pinned() ? scrollStop() : goal;
      const target = pulled ?? lean(at);
      moveDial(seconds, swept || reduced.matches ? target : 0, layout, reduced.matches);

      const next = Math.round(clamp(at, 0, LAST));
      if (next !== shownStop && !dial.sweeping) setStop((shownStop = next));

      // one sharp film at a time, and only when the needle rests
      rested = dial.moving || pulled !== null ? 0 : rested + seconds;
      if (loaded !== dial.film && !large) ready = false;
      if (swept && rested > REST && !large) load(dial.film);
      if (loaded >= 0) {
        run(sharp, on && (ready || sharp.readyState < 2));
        if (ready) fade = Math.min(1, fade + (reduced.matches ? 1 : seconds / FADE));
      }
      run(sheet, on && !large);
      if (large) {
        if (ready) moment = sharp.currentTime;
        if (!dial.moving && !("leaving" in dialog.dataset)) return;
      } else moment = sheet.currentTime;
      if (!large && ready && on && !sharp.seeking) {
        let late = moment - sharp.currentTime;
        late -= SECONDS * Math.round(late / SECONDS);
        if (Math.abs(late) > 0.3) sharp.currentTime = moment;
        else sharp.playbackRate = Math.abs(late) < 0.025 ? 1 : 1 + clamp(late, -0.1, 0.1);
      }

      // nothing new to draw
      const key = `${Math.floor(moment * FPS)} ${fade} ${ready} ${sheet.readyState > 1} ${still.complete}`;
      if (key === drawn && !dial.moving) return;
      drawn = key;
      sheetSeen ||= sheet.readyState > 1;
      const picture = sheetSeen ? sheetFrame() : still.naturalWidth ? still : null;
      drawDial(pen, layout, { sheet: picture, sharp: ready ? sharpFrame() : null, shown: fade, seconds: moment }, size);

      readoutRef.current!.textContent = (Math.round(dial.value * 100) * 10).toLocaleString("en-US");
      numbers.forEach((item, i) => {
        const open = Math.min(1, dial.opens[i]);
        const inside = layout.turning ? 34 : layout.radius * (0.047 + 0.01 * open);
        const [x, y] = pointAt(layout, angleOf(i + 1), layout.radius + layout.pop * open - inside);
        item.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${(0.58 + 0.42 * open).toFixed(3)})`;
        item.style.opacity = (0.72 + 0.28 * open).toFixed(2);
      });
    };

    const goTo = (to: number, instant = false) => {
      const aim = clamp(to, pinned() ? 0 : 1, LAST);
      if (!pinned()) {
        goal = aim;
        return;
      }
      const top = track.getBoundingClientRect().top + window.scrollY + (travel * aim) / LAST;
      if (instant) window.scrollTo({ top, behavior: "instant" });
      else glideTo(top, 0.6 + 0.12 * Math.abs(aim - scrollStop()), () => {});
    };

    // the slice grows into the screen
    const grow = (back: boolean) => {
      growing.forEach((animation) => animation.cancel());
      const { top: high } = frame.getBoundingClientRect();
      const [w, h] = [window.innerWidth, window.innerHeight];
      const edge = Array.from({ length: 25 }, (_, k) => {
        if (k < 6) return [0, h * (1 - k / 6)];
        if (k <= 18) return [(w * (k - 6)) / 12, 0];
        return [w, (h * (k - 18)) / 6];
      });
      const foot = Array.from({ length: 13 }, (_, k) => [w * (1 - k / 12), h]);
      const path = (points: (readonly number[])[], drop = 0) =>
        `polygon(${points.map(([px, py]) => `${px.toFixed(1)}px ${(py + drop).toFixed(1)}px`).join()})`;
      const slice = path(outline(layout, dial.film, 24, 12), high);

      const box = filmBox(layout, dial.film);
      const full = { w: sharp.offsetWidth, x: sharp.offsetLeft, y: sharp.offsetTop };
      const from = `translate(${box.x - full.x}px, ${box.y + high - full.y}px) scale(${box.width / full.w})`;
      const timing: KeyframeAnimationOptions = {
        duration: reduced.matches ? 0 : 750,
        easing: EASE,
        fill: "both",
        direction: back ? "reverse" : "normal",
      };
      // reversed, the ease has to be turned round too
      if (back) timing.easing = "cubic-bezier(0.64, 0, 0.78, 0)";
      growing = [
        screen.animate([{ clipPath: slice }, { clipPath: path([...edge, ...foot]) }], timing),
        sharp.animate([{ transform: from }, { transform: "none" }], timing),
      ];
      return growing[0].finished;
    };

    const enlarge = () => {
      if (dialog.open || dial.sweeping) return;
      wasPlaying = wantRef.current;
      play(true);
      load(dial.film);
      dialog.showModal();
      dialog.querySelector<HTMLElement>(".photo-close")!.focus();
      delete dialog.dataset.leaving;
      const box = { w: window.innerWidth, h: window.innerHeight };
      dialog.dataset.fit = box.w / box.h > 1 ? "cover" : "contain";
      void grow(false).catch(() => {});
    };
    const shrink = () => {
      if (!dialog.open || "leaving" in dialog.dataset) return;
      dialog.dataset.leaving = "";
      if (sheet.readyState) sheet.currentTime = moment;
      grow(true).then(() => dialog.close(), () => {});
    };
    const closed = () => {
      growing.forEach((animation) => animation.cancel());
      growing = [];
      if (sheet.readyState) sheet.currentTime = moment;
      play(wasPlaying && wantRef.current);
      drawn = "";
      largeRef.current?.focus({ preventScroll: true });
    };
    const turn = (way: number) => {
      const film = (dial.film + way + COUNT) % COUNT;
      goTo(film + 1, true);
      load(film);
    };
    deskRef.current = { goTo, enlarge, shrink, turn };

    const listening = new AbortController();
    const { signal } = listening;

    sharp.addEventListener("loadeddata", () => (sharp.currentTime = moment % SECONDS), { signal });
    sharp.addEventListener("seeked", () => (ready = true), { signal });
    sharp.addEventListener("timeupdate", () => dialog.style.setProperty("--played", `${sharp.currentTime / SECONDS}`), { signal });
    sheet.addEventListener("loadeddata", () => (drawn = ""), { signal });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      shrink();
    }, { signal });
    dialog.addEventListener("close", closed, { signal });

    // Phones pull the dial round. With a pinned dial a swipe goes to the next film.
    let press: { id: number; x: number; y: number; from: number; moved: boolean; speed: number; last: number; time: number } | null = null;
    const local = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top] as const;
    };
    canvas.addEventListener("pointerdown", (event) => {
      if (press || event.button) return;
      const { clientX: x, clientY: y, pointerId: id } = event;
      press = { id, x, y, from: dial.value, moved: false, speed: 0, last: x, time: event.timeStamp };
    }, { signal });
    canvas.addEventListener("pointermove", (event) => {
      if (event.pointerType === "mouse") canvas.style.cursor = filmAt(layout, ...local(event)) < 0 ? "" : "pointer";
      if (press?.id !== event.pointerId) return;
      const x = event.clientX - press.x;
      if (!press.moved) {
        if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(event.clientY - press.y)) return;
        press.moved = true;
        press.x = event.clientX;
        canvas.setPointerCapture(event.pointerId);
        return;
      }
      const passed = Math.max(1, event.timeStamp - press.time);
      press.speed += ((event.clientX - press.last) / passed - press.speed) * 0.5;
      press.last = event.clientX;
      press.time = event.timeStamp;
      if (!pinned()) pulled = clamp(press.from - x / (size.width * 0.6), 0.6, LAST + 0.4);
    }, { signal });
    const lift = (event: PointerEvent) => {
      if (press?.id !== event.pointerId) return;
      const { moved, x, speed, from } = press;
      press = null;
      const far = event.clientX - x;
      if (pulled !== null) {
        const flick = Math.abs(speed) > 0.25 ? -Math.sign(speed) : 0;
        const start = Math.round(from);
        const to = Math.round(pulled);
        goTo(to === start ? start + flick : to);
        pulled = null;
      } else if (moved && event.type === "pointerup" && Math.abs(far) > SWIPE && event.pointerType !== "mouse") {
        goTo(Math.max(1, here() - Math.sign(far)));
      } else if (!moved && event.type === "pointerup") {
        const film = filmAt(layout, ...local(event));
        if (film === dial.film) enlarge();
        else if (film >= 0) goTo(film + 1);
      }
    };
    canvas.addEventListener("pointerup", lift, { signal });
    canvas.addEventListener("pointercancel", lift, { signal });

    const near = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (!isIntersecting) return;
        near.disconnect();
        if (reduced.matches) play(false);
        sheet.src = "/films/sheet.mp4";
      },
      { rootMargin: "100%" },
    );
    near.observe(track);
    const watch = new IntersectionObserver(
      ([{ isIntersecting, intersectionRatio }]) => {
        seen = isIntersecting;
        if (!seen && !dialog.open) {
          sheet.pause();
          sharp.pause();
        }
        if (intersectionRatio < 0.6 || swept) return;
        swept = true;
        if (!reduced.matches) startSweep();
      },
      { threshold: [0, 0.6] },
    );
    watch.observe(frame);

    const sizes = new ResizeObserver(() => {
      measure();
      // the open film no longer matches its slice
      if (dialog.open) growing.forEach((animation) => animation.finish());
    });
    sizes.observe(frame);
    sizes.observe(track);
    measure();
    goal = layout!.turning ? 1 : 0;
    gsap.ticker.add(tick);

    return () => {
      gsap.ticker.remove(tick);
      listening.abort();
      near.disconnect();
      watch.disconnect();
      sizes.disconnect();
      for (const video of [sheet, sharp]) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
    };
  }, [play]);

  const film = Math.max(0, stop - 1);
  const { id, title, line, url } = FILMS[film];
  const credit = (
    <p className="films-credit">
      Film from{" "}
      <a href={url} target="_blank" rel="noreferrer">
        Mixkit
      </a>
      <br />
      <a href={FILM_LICENCE} target="_blank" rel="noreferrer">
        Free licence
      </a>
    </p>
  );
  const pause = (
    <button type="button" className="films-pause" onClick={() => play(!playing)}>
      {playing ? "Pause" : "Play"}
    </button>
  );
  const arrows = (event: React.KeyboardEvent, step: (way: number) => void) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!way) return;
    event.preventDefault();
    step(way);
  };

  return (
    <div ref={trackRef} className="films-track">
      <div className="films" data-idle={stop === 0 ? "" : undefined}>
        <canvas ref={canvasRef} aria-hidden="true" />
        <div className="films-intro">
          <h2 id="films-title">Idle to redline</h2>
          <p>Seven short films, from quiet to loud. <span>Scroll to rev.</span></p>
          <p>Seven short films, from quiet to loud. Swipe the dial to rev.</p>
        </div>
        {/* phones: the room the dial gets */}
        <div ref={spaceRef} className="films-space" />
        <div className="films-words">
          <div key={id}>
            <h3>{title}</h3>
            <p>{line}</p>
          </div>
        </div>
        {credit}
        <ul
          ref={numbersRef}
          aria-label="Films"
          onKeyDown={(event) =>
            arrows(event, (way) => {
              const next = clamp(Math.max(1, stop) + way, 1, COUNT);
              deskRef.current!.goTo(next);
              numbersRef.current!.children[next - 1].querySelector("button")!.focus({ preventScroll: true });
            })
          }
        >
          {FILMS.map((item, i) => (
            <li key={item.id}>
              <button
                type="button"
                aria-label={`${i + 1}, ${item.title}`}
                aria-current={i === film ? "true" : undefined}
                onClick={() => deskRef.current!.goTo(i + 1)}
              >
                {i + 1}
              </button>
            </li>
          ))}
        </ul>
        <div className="films-hub">
          <p aria-hidden="true">
            <b ref={readoutRef}>800</b>
            <span>r/min</span>
          </p>
          <div>
            <button ref={largeRef} type="button" className="films-large" onClick={() => deskRef.current!.enlarge()}>
              Watch it large
            </button>
            {pause}
          </div>
        </div>

        <dialog
          ref={dialogRef}
          className="cinema"
          aria-labelledby="cinema-title"
          data-lenis-prevent
          onKeyDown={(event) => arrows(event, (way) => deskRef.current!.turn(way))}
        >
          <div ref={screenRef}>
            <video ref={sharpRef} muted loop playsInline preload="auto" />
          </div>
          <div className="cinema-words">
            <h3 id="cinema-title">{title}</h3>
            <p>{line}</p>
            {credit}
          </div>
          <div className="cinema-keys">
            {pause}
            <Arrows label="film" step={(way) => deskRef.current!.turn(way)} />
          </div>
          <button type="button" className="photo-close" onClick={() => deskRef.current!.shrink()}>
            Close
          </button>
        </dialog>
      </div>
    </div>
  );
}

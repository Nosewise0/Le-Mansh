"use client";

import Lenis from "lenis";
import { useEffect, useRef } from "react";
import { hasWebGL, maxPixelRatio, REDUCED_MOTION } from "@/lib/capabilities";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { setLenis } from "@/lib/scroll";
import { startFilm, type Film } from "@/preloader/film";
import { foldSheet } from "@/preloader/fold";
import type { Stage } from "@/three/stage";
import { Logo } from "./Logo";

const MIN_STILL_MS = 500;
// stop waiting after this
const MAX_PRELOAD_MS = 6000;
const MAX_LANDING_MS = 8000;
const HURRY = 5;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function Experience() {
  const hostRef = useRef<HTMLDivElement>(null);
  const preloaderRef = useRef<HTMLDivElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const host = hostRef.current!;
    const preloader = preloaderRef.current!;
    const skip = skipRef.current!;
    const header = document.querySelector<HTMLElement>(".header")!;
    const root = document.documentElement;
    const reduced = window.matchMedia(REDUCED_MOTION);

    let cancelled = false;
    let loading = true;
    let stage: Stage | undefined;
    let film: Film | null = null;
    let fold: gsap.core.Tween | undefined;
    let hurried = false;
    let fontsLoaded = false;
    let stageDone = false;
    let lenis: Lenis | undefined;

    // mouse wheel only, touch and keys stay native
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const instance = new Lenis({
        smoothWheel: true,
        syncTouch: false,
        anchors: { immediate: true },
      });
      instance.on("scroll", ScrollTrigger.update);
      if (loading) instance.stop();
      lenis = instance;
      setLenis(instance);
      return () => {
        instance.destroy();
        lenis = undefined;
        setLenis(undefined);
      };
    });

    // single loop: scroll first, then 3D
    const frame = (time: number, deltaMs: number) => {
      lenis?.raf(time * 1000);
      stage?.tick(deltaMs);
      if (loading) {
        const built = stageDone ? 1 : stage ? 0.25 + 0.75 * stage.progress : 0;
        film?.load(Math.min(0.98, (fontsLoaded ? 0.1 : 0) + 0.9 * built));
      }
    };
    gsap.ticker.add(frame);

    const dropStage = () => {
      stage?.dispose();
      stage = undefined;
    };

    const goFlat = () => {
      dropStage();
      stageDone = true;
      root.dataset.webgl = "off";
      // the tracks just collapsed, so jump to the #link again
      if (loading) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    };

    const startStage = async () => {
      if (!hasWebGL()) return goFlat();
      try {
        const { Stage } = await import("@/three/stage");
        if (cancelled) return;
        stage = new Stage({
          host,
          pixelRatio: Math.min(window.devicePixelRatio, maxPixelRatio()),
          isReducedMotion: () => reduced.matches,
          onLost: goFlat,
        });
        root.dataset.webgl = "on";
        await stage.firstScene;
      } catch (error) {
        console.warn("3D is unavailable, showing the flat page.", error);
        if (!cancelled) goFlat();
      }
    };

    const open = async () => {
      preloader.style.animation = "none";
      if (!reduced.matches) film = startFilm(preloader, header);
      preloader.dataset.film = film ? "on" : "off";

      const fonts = document.fonts.ready.then(() => (fontsLoaded = true));
      await Promise.race([
        Promise.all([startStage(), fonts, wait(film ? 0 : MIN_STILL_MS)]),
        wait(MAX_PRELOAD_MS),
      ]);
      if (cancelled) return;
      loading = false;
      film?.load(1);
      const parked = film && (await Promise.race([film.parked, wait(MAX_LANDING_MS)]));
      if (cancelled) return;
      lenis?.start();
      ScrollTrigger.refresh();

      if (!parked) {
        preloader.dataset.film = "off";
        gsap.to(preloader, { autoAlpha: 0, duration: 0.6, onComplete: () => film?.stop() });
        return;
      }
      film!.stop();
      header.dataset.landing = "sheet";
      preloader.dataset.film = "folding";
      fold = foldSheet(preloader, header).timeScale(hurried ? HURRY : 1);
      await fold;
      if (cancelled) return;
      gsap.set(preloader, { autoAlpha: 0 });
      delete header.dataset.landing;
    };
    void open();

    const hurry = () => {
      hurried = true;
      film?.hurry();
      fold?.timeScale(HURRY);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") hurry();
    };
    skip.addEventListener("click", hurry);
    window.addEventListener("keydown", onKey);

    return () => {
      cancelled = true;
      gsap.ticker.remove(frame);
      gsap.killTweensOf(preloader);
      skip.removeEventListener("click", hurry);
      window.removeEventListener("keydown", onKey);
      film?.stop();
      fold?.kill();
      delete header.dataset.landing;
      media.revert();
      dropStage();
    };
  }, []);

  return (
    <>
      <div ref={hostRef} className="stage" aria-hidden="true" />
      <div ref={preloaderRef} className="preloader">
        {/* fallback when there is no film */}
        <Logo />
        <button ref={skipRef} className="preloader-skip" type="button">
          Skip
        </button>
      </div>
    </>
  );
}

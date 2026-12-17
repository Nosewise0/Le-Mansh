import { useEffect, useState } from "react";
import { SECTIONS, type Ground, type SectionId } from "@/content/site";

export type Under = { id: SectionId | null; ground: Ground };

export function useUnderHeader(ref: React.RefObject<HTMLElement | null>): Under {
  const [under, setUnder] = useState<Under>({ id: "showroom", ground: "dark" });

  useEffect(() => {
    let observer: IntersectionObserver | undefined;

    const watch = () => {
      observer?.disconnect();
      const line = Math.round(ref.current!.offsetHeight / 2);
      observer = new IntersectionObserver(
        (entries) => {
          for (const { isIntersecting, target } of entries) {
            if (!isIntersecting) continue;
            const { ground } = (target as HTMLElement).dataset as { ground: Ground };
            setUnder({ id: SECTIONS.find(({ id }) => id === target.id)?.id ?? null, ground });
          }
        },
        { rootMargin: `${-line}px 0px ${line + 1 - window.innerHeight}px 0px` },
      );
      for (const block of document.querySelectorAll("main > [data-ground], footer[data-ground]")) {
        observer.observe(block);
      }
    };

    watch();
    // night falls on the car park
    const grounds = new MutationObserver(watch);
    grounds.observe(document.querySelector("main")!, { subtree: true, attributeFilter: ["data-ground"] });
    window.addEventListener("resize", watch);
    return () => {
      window.removeEventListener("resize", watch);
      observer?.disconnect();
      grounds.disconnect();
    };
  }, [ref]);

  return under;
}

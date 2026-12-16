import { useEffect, useRef } from "react";
import type { SectionId } from "@/content/site";
import { REDUCED_MOTION } from "@/lib/capabilities";
import { gsap } from "@/lib/gsap";
import { Spring } from "@/lib/spring";

type Props = { header: React.RefObject<HTMLElement | null>; current: SectionId | null };

const LEADING = 260;
const TRAILING = 110;
const WALL = 0.74;
const TIP = 0.95;

export function LightLine({ header: headerRef, current }: Props) {
  const lineRef = useRef<SVGPathElement>(null);
  const floorRef = useRef<SVGPathElement>(null);
  const currentRef = useRef(current);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  useEffect(() => {
    const header = headerRef.current!;
    const reduced = window.matchMedia(REDUCED_MOTION);
    const left = new Spring(0, 0, LEADING, 0.72);
    const right = new Spring(0, 0, LEADING, 0.72);
    const stand = new Spring(0, 0, 170, 0.7);
    let placed = false;
    let drawn = "";

    const frame = (_time: number, deltaMs: number) => {
      const id = currentRef.current;
      const bar = header.getBoundingClientRect();
      const link = id && header.querySelector(`[data-link="${id}"]`)?.getBoundingClientRect();
      const visible = Boolean(link && link.width > 0 && !header.dataset.landing);

      if (link && visible) {
        const inset = id === "booking" ? 10 : 0;
        const x1 = link.left - bar.left + inset;
        const x2 = link.right - bar.left - inset;
        if (Math.abs(x1 - left.target) > 0.5 || Math.abs(x2 - right.target) > 0.5) {
          const goingRight = x1 + x2 > left.target + right.target;
          left.stiffness = goingRight ? TRAILING : LEADING;
          right.stiffness = goingRight ? LEADING : TRAILING;
          left.target = x1;
          right.target = x2;
        }
        if (!placed) {
          left.stop();
          right.stop();
          placed = true;
        }
      }
      stand.target = visible ? 1 : 0;

      const springs: [Spring, number][] = [[left, 0.1], [right, 0.1], [stand, 0.002]];
      for (const [spring, near] of springs) {
        if (reduced.matches || spring.settled(near)) spring.stop();
        else spring.move(Math.min(deltaMs / 1000, 0.05));
      }

      const base = bar.height - 0.75;
      const wall = base - bar.height * WALL * stand.value;
      const tip = base - bar.height * TIP * stand.value;
      const [l, r] = [left.value, Math.max(left.value + 8, right.value)];
      const progress = scrolledThrough(id, bar.height / 2);
      // the bar is skewed around its middle
      const lean = (bar.height / 2) * LEAN;

      const line =
        `M${-lean} ${base}H${px(l)}V${px(wall)}L${px((l + r) / 2)} ${px(tip)}` +
        `L${px(r)} ${px(wall)}V${base}H${px(bar.width - lean)}`;
      const inMenu = link?.width === 0 && !header.dataset.landing;
      const [from, to] = inMenu ? [-lean, bar.width - lean] : [l, r];
      const flat = stand.value < 0.02;
      const fill =
        (flat && !inMenu && placed ? `M${px(l)} ${base}H${px(r)}` : "") +
        (inMenu || !flat ? `M${px(from)} ${base}H${px(from + (to - from) * progress)}` : "");
      if (line + fill === drawn) return;
      drawn = line + fill;
      lineRef.current!.setAttribute("d", line);
      lineRef.current!.style.opacity = inMenu ? "0.4" : "";
      floorRef.current!.setAttribute("d", fill);
    };

    gsap.ticker.add(frame);
    return () => gsap.ticker.remove(frame);
  }, [headerRef]);

  return (
    <svg className="light-line" aria-hidden="true">
      <path ref={lineRef} />
      <path ref={floorRef} className="light-line-floor" />
    </svg>
  );
}

// tan(12deg), same as --lean in globals.css
const LEAN = 0.2126;

const px = (value: number) => value.toFixed(2);

function scrolledThrough(id: SectionId | null, line: number) {
  const section = id && document.getElementById(id);
  if (!section) return 1;
  const { top, height } = section.getBoundingClientRect();
  const end = document.documentElement.scrollHeight - window.innerHeight;
  const from = window.scrollY + top - line;
  const to = Math.min(from + height, end);
  return to > from ? Math.min(1, Math.max(0, (window.scrollY - from) / (to - from))) : 1;
}

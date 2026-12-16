import { useEffect } from "react";

const TOP = 96;
const DOWN = 48;
const UP = 12;
// ignore scrolling we did ourselves
const HOLD_MS = 700;

export function useHideOnScroll(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const header = ref.current!;
    const turned = window.matchMedia("(orientation: portrait)");
    // ignore overscroll bounce
    const place = () => {
      const end = document.documentElement.scrollHeight - window.innerHeight;
      return Math.min(Math.max(0, window.scrollY), Math.max(0, end));
    };
    let last = place();
    let travelled = 0;
    let heldUntil = 0;

    const show = () => {
      travelled = 0;
      delete header.dataset.hidden;
    };
    const hold = () => {
      travelled = 0;
      heldUntil = performance.now() + HOLD_MS;
    };
    const onClick = ({ target }: MouseEvent) => {
      if (target instanceof Element && target.closest('a[href^="#"]')) hold();
    };
    const onScroll = () => {
      const now = place();
      const moved = now - last;
      last = now;
      if (now < TOP || header.dataset.landing || header.matches(":has(:focus-visible)")) {
        show();
        return;
      }
      if (moved === 0 || performance.now() < heldUntil) return;
      travelled = Math.sign(moved) === Math.sign(travelled) ? travelled + moved : moved;
      if (travelled > DOWN) header.dataset.hidden = "";
      else if (travelled < -UP) show();
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClick, true);
    turned.addEventListener("change", hold);
    header.addEventListener("focusin", show);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClick, true);
      turned.removeEventListener("change", hold);
      header.removeEventListener("focusin", show);
    };
  }, [ref]);
}

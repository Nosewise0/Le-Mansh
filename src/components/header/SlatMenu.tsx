import { useEffect, useImperativeHandle, useRef } from "react";
import { DISCLAIMER, SECTIONS, type SectionId } from "@/content/site";
import { Logo } from "../Logo";
import { SoundButton } from "./SoundButton";

export type SlatMenuHandle = { open(): void };

type Props = { ref: React.Ref<SlatMenuHandle>; current: SectionId | null };

const SLATS = 9;
// same breakpoint as in globals.css
const ROOM_FOR_LINKS = "(min-width: 75rem)";

export function SlatMenu({ ref, current }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useImperativeHandle(ref, () => ({
    open() {
      const dialog = dialogRef.current!;
      dialog.showModal();
      dialog.querySelector<HTMLElement>("li a[aria-current], li a")!.focus();
      // render it closed first, so it can animate
      void dialog.offsetHeight;
      dialog.dataset.down = "";
    },
  }));

  const close = async () => {
    const dialog = dialogRef.current!;
    if (!("down" in dialog.dataset)) return;
    delete dialog.dataset.down;
    const moving = dialog.getAnimations({ subtree: true });
    await Promise.allSettled(moving.map((animation) => animation.finished));
    dialog.close();
  };

  useEffect(() => {
    const room = window.matchMedia(ROOM_FOR_LINKS);
    const onRoom = () => {
      const dialog = dialogRef.current!;
      if (!room.matches) return;
      delete dialog.dataset.down;
      dialog.close();
    };
    room.addEventListener("change", onRoom);
    return () => room.removeEventListener("change", onRoom);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="menu"
      data-ground="dark"
      data-lenis-prevent
      aria-label="Menu"
      onCancel={(event) => {
        event.preventDefault();
        void close();
      }}
    >
      <div className="menu-wall" aria-hidden="true">
        {Array.from({ length: SLATS }, (_, i) => (
          <i key={i} style={{ "--i": i } as React.CSSProperties} />
        ))}
      </div>
      <div className="menu-body">
        <div className="menu-top">
          <Logo />
          <SoundButton className="menu-sound" />
          <button className="menu-close" type="button" onClick={close}>
            Close
          </button>
        </div>
        <nav aria-label="Sections">
          <ul>
            {SECTIONS.map(({ id, nav }, i) => (
              <li key={id} style={{ "--i": i } as React.CSSProperties}>
                <a href={`#${id}`} aria-current={current === id ? "true" : undefined} onClick={close}>
                  {nav}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <p>{DISCLAIMER}</p>
      </div>
    </dialog>
  );
}

"use client";

import { useRef } from "react";
import { SECTIONS } from "@/content/site";
import { Logo } from "../Logo";
import { LightLine } from "./LightLine";
import { SlatMenu, type SlatMenuHandle } from "./SlatMenu";
import { SoundButton } from "./SoundButton";
import { useHideOnScroll } from "./useHideOnScroll";
import { useUnderHeader } from "./useUnderHeader";

export function Header() {
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<SlatMenuHandle>(null);
  const under = useUnderHeader(headerRef);
  useHideOnScroll(headerRef);

  const link = ({ id, nav }: (typeof SECTIONS)[number]) => (
    <a href={`#${id}`} data-link={id} aria-current={under.id === id ? "true" : undefined}>
      {nav}
    </a>
  );
  const booking = SECTIONS.find(({ id }) => id === "booking")!;

  return (
    <>
      <header ref={headerRef} className="header" data-ground={under.ground}>
        <a className="header-home" href="#top">
          <Logo />
        </a>
        <p className="header-note">
          Unofficial
          <br />
          concept
        </p>
        <nav className="header-nav" aria-label="Sections">
          <ul>
            {SECTIONS.filter((section) => section !== booking).map((section) => (
              <li key={section.id}>{link(section)}</li>
            ))}
          </ul>
        </nav>
        <SoundButton className="header-sound" />
        <button
          className="header-toggle"
          type="button"
          aria-haspopup="dialog"
          onClick={() => menuRef.current!.open()}
        >
          Menu
        </button>
        <div className="header-book">{link(booking)}</div>
        <LightLine header={headerRef} current={under.id} />
      </header>
      <SlatMenu ref={menuRef} current={under.id} />
    </>
  );
}

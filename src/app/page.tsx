import { Booking } from "@/components/Booking";
import { CarPark } from "@/components/CarPark";
import { Experience } from "@/components/Experience";
import { Films } from "@/components/Films";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/header/Header";
import { Race } from "@/components/Race";
import { ShowroomControls } from "@/components/ShowroomControls";
import { Sideways } from "@/components/Sideways";
import { SideViews } from "@/components/SideViews";
import { Tour } from "@/components/Tour";
import { Tunnel } from "@/components/Tunnel";
import { Track } from "@/components/Track";
import { SECTIONS, SITE_NAME } from "@/content/site";

export default function Page() {
  return (
    <>
      <a className="skip" href="#showroom">
        Skip to the showroom
      </a>
      <Experience />
      <Header />
      <main id="top">
        <h1 className="sr-only">{SITE_NAME}</h1>
        {SECTIONS.map((section) => {
          const { id, title, ground } = section;
          const copy = id === "films" ? (
            <Films />
          ) : id === "race" ? (
            <div className="copy">
              <Race />
            </div>
          ) : id === "wind-tunnel" ? (
            <div className="copy">
              <Tunnel />
            </div>
          ) : id === "stunts" ? (
            <div className="copy">
              <Sideways />
            </div>
          ) : id === "above" ? (
            <div className="copy">
              <CarPark />
            </div>
          ) : id === "booking" ? (
            <div className="copy">
              <Booking />
            </div>
          ) : (
            <div className="copy">
              {id === "showroom" && <SideViews />}
              <div>
                <h2 id={`${id}-title`}>{title}</h2>
                {id === "showroom" && <p>Go in, walk around every car and pick its colour.</p>}
              </div>
              {id === "showroom" && (
                <>
                  <ShowroomControls />
                  <Tour />
                </>
              )}
            </div>
          );
          return (
            <section
              key={id}
              id={id}
              className="section"
              data-ground={ground}
              aria-labelledby={`${id}-title`}
              tabIndex={-1}
            >
              {"track" in section ? <Track screens={section.track}>{copy}</Track> : copy}
            </section>
          );
        })}
      </main>
      <Footer />
    </>
  );
}

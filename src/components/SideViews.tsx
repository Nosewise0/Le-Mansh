import { CARS } from "@/content/cars";

export function SideViews() {
  return (
    <div className="side-views">
      {CARS.map(({ id, maker, name }) => (
        <figure key={id}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/cars/${id}/side.webp`} alt="" loading="lazy" />
          <figcaption>
            {maker} {name}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

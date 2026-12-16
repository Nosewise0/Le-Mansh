import { CARS, LICENCES } from "@/content/cars";
import { DISCLAIMER } from "@/content/site";
import { Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="footer" data-ground="dark">
      <div className="footer-top">
        <Logo />
        <p>{DISCLAIMER}</p>
      </div>
      <div className="credits">
        <h2>3D models</h2>
        <p>Simplified, cut into parts and repainted for this site. Shared by their authors on Sketchfab.</p>
        <ul>
          {CARS.map(({ id, maker, name, model }) => (
            <li key={id}>
              <a href={model.url} target="_blank" rel="noreferrer">
                {maker} {name}
              </a>{" "}
              by {model.author},{" "}
              <a href={LICENCES[model.licence]} target="_blank" rel="noreferrer license">
                {model.licence}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}

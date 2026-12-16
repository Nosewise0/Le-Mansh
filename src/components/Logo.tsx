import { LOGO_BOX } from "@/content/logo";
import { SITE_NAME } from "@/content/site";
import { LOGO_PATH } from "@/lib/logo";

export function Logo() {
  return (
    <svg className="logo" viewBox={LOGO_BOX.join(" ")} role="img" aria-label={SITE_NAME}>
      <path d={LOGO_PATH} />
    </svg>
  );
}

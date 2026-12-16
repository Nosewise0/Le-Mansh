import { gsap } from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(CustomEase, ScrollTrigger);

// same as --ease in globals.css
gsap.defaults({ ease: CustomEase.create("soft-out", "0.22,1,0.36,1") });

// don't smooth over late frames
gsap.ticker.lagSmoothing(0);

// the address bar shouldn't re-measure every trigger
ScrollTrigger.config({ ignoreMobileResize: true });

export { gsap, ScrollTrigger };

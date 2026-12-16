# Le Mansh

A one-page 3D showroom for six cars. Unofficial portfolio concept, not linked to any car maker.

    npm install
    npm run dev

## Stack

| Tool | Used for |
|---|---|
| [Next.js 16](https://nextjs.org) | App Router, Turbopack |
| [React 19](https://react.dev) | interface |
| [TypeScript 5](https://www.typescriptlang.org) | language |
| [three.js](https://threejs.org) | all 3D, with custom GLSL shaders and Draco-compressed models |
| [GSAP](https://gsap.com) + ScrollTrigger | animation |
| [Lenis](https://lenis.dev) | smooth scroll |
| Plain CSS | styling, no framework |
| [Archivo](https://fonts.google.com/specimen/Archivo) | typeface |
| Web Workers | preloader film, wind tunnel smoke |
| [Blender 5.2](https://www.blender.org) + Python | preparing the car models |
| ESLint | linting |

## Where things are

- `src/content/site.ts`: name, disclaimer, section order
- `src/content/cars.ts`: the six cars, their makers' figures with sources, paints, and who made each 3D model
- `src/store/paints.ts`: the chosen paint per car, shared by every section
- `src/app/globals.css`: colours, type and the one ease (`--blue` is the only accent)
- `src/content/logo.ts`: the logo as points, written by `scripts/make-logo.py`
- `src/preloader/`: the opening film, played in a Web Worker
- `src/components/Experience.tsx`: preloader, Lenis + ScrollTrigger, starts the 3D
- `src/three/stage.ts`: the one canvas. Scenes are listed in `src/three/scenes/index.ts`
- `src/three/scenes/showroom/`: the first screen. `opening.ts` is the clock: cars, wall, light and camera all come from `t`, the seconds since the click
- Inside the hall: `src/content/tour.ts` is the order of the cars, `showroom/walk.ts` the camera pose at each stop, `showroom/bays.ts` the folding walls of light, `src/lib/tour-scroll.ts` the landing on whole stops, `src/components/Tour.tsx` the card and the dial
- A car up close: `showroom/close-up.ts` rolls it out, turns it and moves the camera, `src/components/CloseUp.tsx` is the panel and the views
- The race: `src/lib/race.ts` is the shared speed curve and the clock's rules, `src/components/Race.tsx` runs the clock and shows the board, `src/three/scenes/race.ts` is the strip
- The wind tunnel: `src/content/tunnel.ts` has the cars in their order and the makers' figures, `src/components/Tunnel.tsx` the words and the picker. In `src/three/scenes/tunnel/`, `air.ts` follows the air into threads (in `air.worker.ts`), `smoke.ts` draws them, `dress.ts` has the front of light and the pressure colours, `room.ts` the tunnel and the fan
- The air itself, `public/air/*.bin`, was simulated beforehand: `scripts/air/shape.py` (Blender) takes the shape out of a model, then `node scripts/air/air.mjs <browser> <folder> <car ids>` blows on it. It is a simple simulation, good for pictures and not for figures
- `src/store/showroom.ts`: where the button and the 3D showroom meet
- `src/three/cars/`: loads the cars and gives each part its shared material (`endings.json`)
- `src/three/cars/coat.ts`: the colour each car wears right now, gliding to the chosen paint

## Adding a car

The heavy original goes in `originals/`, which git and the site both ignore. With `blender` being
the path to Blender 5.2:

    blender -b --factory-startup -P scripts/cars/cars.py -- inspect bmw-i8 originals/bmw-i8.glb

This drafts `scripts/cars/bmw-i8.json`: which original material becomes which part. Correct it, fill
in the real length in metres, then:

    blender -b --factory-startup -P scripts/cars/cars.py -- build bmw-i8

That writes `public/cars/bmw-i8/`: `full.glb`, `light.glb` and `far.glb`, a paint picture for each,
`shadow.webp` and `side.webp`. It also lists the car in `src/content/models.json`, and from then on
it replaces its plain block on the page. Add a level, such as `build bmw-i8 far`, to redo only that one.

Add `?webgl=off` to the URL to see the page without 3D.

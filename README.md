# Le Mansh

A one-page 3D showroom for six cars. A school activity project, not linked to any car maker.

    npm install
    npm run dev

## Putting it online

    npm run build
    npm start

`build` writes the whole site to `out/` as plain files, so any host will do. `start` shows that folder
on http://localhost:4000, with the same caching as online.

Browsers keep the car files, films, photos and wind for a week. Netlify and Cloudflare Pages read that from
`public/_headers`, Vercel from `vercel.json`. GitHub Pages sets its own times. If you replace one of those
files, give it a new name, or visitors may see the old one for up to a week.

## Stack

| Tool | Used for |
|---|---|
| [Next.js 16](https://nextjs.org) | App Router, Turbopack |
| [React 19](https://react.dev) | interface |
| [TypeScript 5](https://www.typescriptlang.org) | language |
| [three.js](https://threejs.org) | all 3D, with custom GLSL shaders and Draco-compressed models |
| [Rapier](https://rapier.rs) | physics of the loose letters |
| [GSAP](https://gsap.com) + ScrollTrigger | animation |
| [Lenis](https://lenis.dev) | smooth scroll |
| Plain CSS | styling, no framework |
| [Archivo](https://fonts.google.com/specimen/Archivo) | typeface |
| [ffmpeg](https://ffmpeg.org) + Python | cutting the short films |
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
- The stunts: `src/content/stunts.ts` has the photos, their cars and who took them, `src/lib/slide.ts` the bend, the throw and the tail springs, `src/components/Sideways.tsx` the words on the cards and the full-screen view. In `src/three/scenes/stunts/`, `road.ts` is the road and the tyre marks, `photo.ts` the depth and the drifting smoke, `puffs.ts` the tyre smoke
- `public/stunts` is written by `python scripts/photos/photos.py <model>` from `originals/photos`. The model is [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) (Apache 2.0)
- The short films: `src/content/films.ts` has the films and their sources, `src/lib/dial.ts` the needle spring and the fan, `src/lib/draw-dial.ts` draws the dial on a 2D canvas, `src/components/Films.tsx` scrolls, swipes and keeps the two videos in step
- `public/films` is written by `python scripts/films/films.py <ffmpeg>` from `originals/films` (Full HD files from Mixkit, free licence)
- The car park: `src/lib/park.ts` has the layout, the sky and the moment each car lights up, `src/components/CarPark.tsx` the buttons and the way into the showroom. In `src/three/scenes/park/`, `ground.ts` paints the ground, its light and the names, `index.ts` the window, the eye and the dive
- The booking: `src/components/Booking.tsx` is the pass that is also the form, `src/lib/draw-pass.ts` draws the pass to download, `src/lib/slash.ts` picks the colour of the light. In `src/three/scenes/booking/`, `index.ts` drives the cars on and off, `room.ts` is the wall with the slash and the wet floor, `pictures.ts` takes the photo on the pass and the side views on the cards. Nothing is sent or saved
- The letters in the footer: `src/lib/driver.ts` steers, brakes and reverses the car, `src/components/Footer.tsx` has the count, the buttons and the credits that pick the car. In `src/three/scenes/letters/`, `world.ts` is the physics, `type.ts` builds the letters and places them, `hall.ts` the floor, the lamps and the stripes
- `src/content/letters.json`: the outlines of L E M A N S H, traced from Archivo, and the solid pieces the physics uses. Another name needs its letters added here
- `src/three/mirror.ts`: what a wet floor reflects, for the showroom, the booking and the letters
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

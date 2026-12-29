# Nightway

An overnight courier site where the page is a road. Scrolling drives a van from dusk to dawn.

A concept site by Brett Buhler for a fictional business. It builds to one HTML file that opens offline, or to a folder for hosting. No backend.

![Opening street](shots/open.jpg)

**Status:** a full product page. The drive has its scenes, copy, tracking, prices and booking form. See [SPEC.md](SPEC.md) for what is left.

## Change the copy

Every word is in `src/content.ts`. Four places hold it:

- `paint`: big statements on the road
- `stops`: rooftops, price signs and barns, in driving order. On narrow screens they all become signs over the road
- `track`: the tracking box
- `morning`: the booking form, questions and footer, after the drive ends

`s` is the distance along the road, and `side` is left (-1), right (1) or overhead (0).

## Run it

    npm install
    npm run dev        # work on it
    npm run build      # one offline file: dist/index.html
    npm run build:site # separate files for hosting: site/
    npm run check      # types
    npm test           # clicks through the built page
    npm run shots      # screenshots of the build (set BROWSER_PATH if you don't use Brave)

## Put it online

The hosted build shows a picture of the opening street straight away, then fades to the live one. It keeps files for repeat visits and has a link preview. It is planned for Cloudflare Pages at `nightway.brettbuhler.com`.

1. In Cloudflare, create a **Pages** project from this repo. Production branch `main`, build command `npm run build:site`, output folder `site`
2. In that project, add the custom domain `nightway.brettbuhler.com`. Do this before step 3, or the address shows an error
3. Where the domain's DNS is managed, add a CNAME record: name `nightway`, pointing to the project's `.pages.dev` address

After that, every push to `main` updates the site. `.node-version` sets the Node version it builds with, and `public/` holds the preview image, icon, 404 page and security headers. The address and description are at the top of `vite.config.ts`.

How it loads quickly:

- Phones don't run the 3D street. `node tools/bake.mjs` photographs all of it at full quality into `src/strip`, each part lit for the time the van gets there. `src/lib/lite.ts` slides that picture along and draws the van, traffic, headlights, rain and snow on top. A phone turned sideways switches to the 3D street
- The first picture is in `src/first`
- Small screens that do run the 3D street get smaller surface pictures from `src/tex/small`, made by `node tools/small-textures.mjs`
- On wide screens only the opening stretch is prepared before the street shows. The rest follows
- Add `?speed` to the address to see load times and frame rate on a real device
- Add `?lines` on a phone to look for stray lines across the road and find which part of the drawing causes them

**After changing the street, its light or the painted words**, remake the phone version, or phones will show the old one:

    node tools/bake.mjs
    npm run build && npm run build:site && node tools/first-picture.mjs && npm run build:site

Signs, prices and the booking form are ordinary text, so they never need this.

To test a running copy: `SITE=http://127.0.0.1:8788/ npm test`

## How the picture works

- Real 3D in three.js, seen from a virtual drone. Surfaces are photo-scanned; vehicles, buildings and weather are made in code
- Street lamps, headlights, moon and sun are real lights with shadows. Rain wets the road, fills puddles and rings them. Snow settles on whatever faces up
- Trees are stacks of slices cut from scanned models, so they keep their depth and sway
- The lens adds glow, motion blur and grain. If a machine can't keep up, the street is drawn a little smaller and sharpened, then at a steady half rate. Copy always stays sharp
- Rest the mouse on a sign and it lifts off, straightens and comes to the middle while the street goes out of focus. Moving away or scrolling puts it back
- With reduced motion on, the page only redraws when you scroll. With no graphics, the copy reads as a normal page

Files:

- `src/App.svelte`: header, signs, scrolling
- `src/Morning.svelte`: booking section
- `src/lib/road.ts`: the route
- `src/lib/sky.ts`: light, weather and clock through the night
- `src/lib/lift.ts`: when a sign lifts and when it goes home
- `src/lib/pace.ts`: when to draw, and how finely, so motion stays even
- `src/lib/pictures.ts`: which surface pictures to download, and when
- `src/lib/materials.ts`: surfaces, and what rain and snow do to them
- `src/lib/town.ts`: everything that stands still
- `src/lib/vehicles.ts`: the van and traffic
- `src/lib/air.ts`: rain, snow, steam, mist, spray, birds
- `src/lib/bloom.ts`: glow
- `src/lib/scene.ts`: camera, lights and each frame
- `src/lib/lite.ts`, `src/lib/strip.ts`: the phone version

## Credits

Scanned materials and tree models are from [Poly Haven](https://polyhaven.com) (CC0). `tools/pack-textures.mjs` and `tools/bake-trees.mjs` turn them into the small files in `src/tex`.

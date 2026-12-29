# Nightway

An overnight courier site where the page is a road. Scrolling drives a van from dusk to dawn.

A concept site by Brett Buhler for a fictional business. It builds to one HTML file that opens offline. No backend.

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
    npm run check      # types
    npm test           # clicks through the built page
    npm run shots      # screenshots of the build (set BROWSER_PATH if you don't use Brave)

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
- `src/lib/materials.ts`: surfaces, and what rain and snow do to them
- `src/lib/town.ts`: everything that stands still
- `src/lib/vehicles.ts`: the van and traffic
- `src/lib/air.ts`: rain, snow, steam, mist, spray, birds
- `src/lib/bloom.ts`: glow
- `src/lib/scene.ts`: camera, lights and each frame

## Credits

Scanned materials and tree models are from [Poly Haven](https://polyhaven.com) (CC0). `tools/pack-textures.mjs` and `tools/bake-trees.mjs` turn them into the small files in `src/tex`.

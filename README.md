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

## How the light works

1. The ground is drawn in full daylight colours.
2. A second image holds only light: sky, lamps, headlights, brake lights.
3. A shader multiplies them and adds the shine of a wet road.
4. Buildings lean away from the middle of the screen by height, as they would from straight above.

- `src/App.svelte`: header, signs, scrolling
- `src/Morning.svelte`: booking section
- `src/lib/road.ts`: the route
- `src/lib/sky.ts`: colours and clock through the night
- `src/lib/town.ts`: everything drawn
- `src/lib/scene.ts`: light, camera and each frame
- `src/lib/shaders.ts`: shaders

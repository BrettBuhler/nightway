# Nightway

An overnight courier site where the page is a road. Scrolling drives a van from dusk to dawn.

A concept site by Brett Buhler for a fictional business. It builds to one HTML file that opens offline. No backend.

![Opening street](shots/open.jpg)

**Status:** first checkpoint. The road, van, light, rain and sunrise work, with plain boxes for buildings. Scenes, artwork and copy come next. See [SPEC.md](SPEC.md).

## Run it

    npm install
    npm run dev        # work on it
    npm run build      # one offline file: dist/index.html
    npm run check      # types
    npm run shots      # screenshots of the build (set BROWSER_PATH if you don't use Brave)

## How the light works

1. The ground is drawn in full daylight colours.
2. A second image holds only light: sky, lamps, headlights, brake lights.
3. A shader multiplies them and adds the shine of a wet road.
4. Buildings lean away from the middle of the screen by height, as they would from straight above.

- `src/lib/road.ts`: the route
- `src/lib/sky.ts`: colours and clock through the night
- `src/lib/town.ts`: everything drawn
- `src/lib/scene.ts`: light, camera and each frame
- `src/lib/shaders.ts`: shaders

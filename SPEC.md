# Nightway: the page is a road

**Business:** a made-up overnight courier. "Asleep by ten. Delivered by six."

**In one line:** seen from above, a small van drives down the page as you scroll, from dusk in the city to dawn in the country.

## Opening shot

Straight down on a wet street at dusk. Rooftops fill the frame and a few windows are lit. One cream van waits at the centre, and its headlights throw two long cones up the road. The road is the only empty space, and the headline is painted on it like a lane marking:

> **ASLEEP BY TEN.
> DELIVERED BY SIX.**

No menu bar. A small clock in the corner reads 9:52 PM.

## Look

| | |
|---|---|
| **Night** | `#0E1733` sky blue-black, `#1E2B57` rooftops, `#33457F` road edge |
| **Light** | `#FFB347` street lamps, `#FFF1CF` headlights, `#E5484D` tail lights |
| **Dawn** | `#F7B79B` peach, `#FCE9D4` pale sun, `#8FB08C` fields |
| **Type** | Overpass, based on North American road signs. Overpass Mono for times and distances |
| **Drawing style** | Photoreal, like drone footage: scanned surfaces, real lights and shadows, wet roads, snow |
| **Movement** | Everything follows scroll. The van leans into turns and brakes when you stop |

**Avoid:** neon cyberpunk, 3D, a map-app look.

## Sequence

| Clock | Scene | What it says |
|---|---|---|
| 9:52 PM | City street, dusk | Headline and "Scroll to drive" |
| 10:30 PM | Depot from above. Parcels slide down belts into vans | How pickup works |
| 12:15 AM | Downtown grid. Dozens of tiny vans split off, leaving light trails | The network |
| 1:40 AM | Bridge over a black river, moon reflected, no text | A quiet moment |
| 3:05 AM | Snow. Visibility drops to the headlight cones | "Weather is our problem, not yours" |
| 4:20 AM | Highway. Green overhead signs pass with prices on them | Three services |
| 5:40 AM | Farms, first light, long shadows | Customer words, on roadside billboards |
| 5:58 AM | One driveway. The van stops, and a parcel is left on the step | "Before you're up", and a booking button |

## Signature effect: headlights that light the world

1. Draw the scene in full daylight colours.
2. Draw a separate light layer: dark blue everywhere, then add lamps, windows and headlight cones.
3. Multiply the two. Only lit areas show their true colour.
4. As the clock moves, the dark blue warms to peach, then white.

The same artwork works for the whole night, so you draw it once.

Three details sell it: rain streaks that show only inside the light, windows switching off as it gets later, and tail lights that glow when scrolling slows.

## Interaction

- Scrolling back reverses the van and the clock.
- Hovering over a house turns on its porch light.
- **Track a parcel:** type anything, and a parcel in the scene lights up with a made-up status.
- Pressing `H` honks. A dog barks once.

## Tools

| Tool | Why |
|---|---|
| Svelte 5 with Vite | Small output, and good at tying numbers to the page |
| three.js | Real 3D light, shadows and reflective surfaces |
| GSAP | Signs lifting and landing. The drive itself follows the scrollbar with a small spring in `App.svelte` |
| SVG, drawn in Figma or Affinity | Buildings, trees and cars, turned into image sheets |
| HTML for all real text | Stays sharp and readable by screen readers |

**Changed:** the first build was flat 2D in PixiJS. It moved to three.js when the style became photoreal. Phones now get that street as a picture made ahead of time, with everything that moves drawn on top.

## Artwork to make

12 rooftops, 6 trees, 5 vehicles, a lamp, a bridge, a depot, 4 road signs, 3 billboards, a farmhouse and small street details. Vary them with colour and rotation. Start with 4 rooftops and one lamp to prove the look.

## Build order

1. Road, van and scroll, with plain boxes for buildings
2. **The light layer. Stop here and judge it. If it isn't beautiful with boxes, fix it before drawing anything.**
3. City artwork and opening screen
4. The remaining scenes, in order
5. Copy, signs, billboards
6. Rain, snow, windows, sound
7. Phone version: narrower road, fewer buildings
8. Reduced motion: eight still scenes, stacked

## Shots to capture

- **Hero:** the opening street, headlights on wet road
- **Details:** snow scene, highway sign with prices, the driveway at dawn
- **Recording:** one steady scroll from dusk to dawn

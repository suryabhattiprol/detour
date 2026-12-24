# Detour

**Which homes can't a loaded fire water truck get to, and which bridge should be fixed first?**

**Try it: https://detour-ten-gamma.vercel.app**

Three steps, moved with the arrow keys:

- **Today:** homes cut off or 3 or more minutes slower under the bridge limits listed now, the bridge behind each
  group, the truck weight that may still go the usual way, and a printable run card for the station.
- **Fix first:** which single repair would give the most homes their route or their minutes back.
- **What if a limit drops?:** post one real bridge at 13 tons (hypothetical) and watch the detour.

## What it shows

With a 20.4 ton water tender, in Wisconsin:

- **Vernon County:** 33 homes have no route within the listed limits, and 5 more are 3 or more minutes slower. Ten of
  them are behind an 8 ton bridge on Glass Road. Two other groups sit behind 20 ton signs, only just under the truck.
- **Barron County:** 90 homes are 3 or more minutes slower (14 to 108 across assumed speeds).
- **What if:** County Road U in Buffalo County posted at 13 tons makes 361 more homes 3 or more minutes slower
  (352 to 378).

These come from public data and assumed travel speeds. No fire department has confirmed them.

## Run it

Needs Node 24 or newer.

    npm install
    npm run dev              # http://localhost:5192
    npm run build            # type check, then static files in dist/
    node scripts/check.ts    # the numbers above against the data

Rebuild the data (downloads go to a folder outside the repository):

    python3 -I pipeline/fetch.py --raw DIR
    python3 -I pipeline/bake.py --raw DIR

## How it works

`pipeline/bake.py` joins OpenStreetMap roads into a graph and places bridges, fire stations and homes on it.
`src/engine.ts` runs a shortest-time search from all stations at once, `src/report.ts` builds the two lists and
`src/scenario.ts` handles the what-if. Everything runs in your browser. There is no server and no model.

Assumptions and weak points are on the [method page](method.html).

## Where it came from

Built in December 2026 from the routing and data code of Posted, an earlier project by the same author from the same
month, which is also being entered in the Smart Infrastructure & Urban Innovation Challenge. The repair ranking comes
from Posted. New in Detour: affected homes listed by bridge, the weight each way is open to, the run card, the
lower-limit what-if and the new screen.

## Credits

Data: WisDOT weight restricted bridges (as is), © OpenStreetMap contributors (ODbL, which also covers the road graphs
in `public/data`), USGS structures, FEMA USA Structures, US Census. Background map: OpenFreeMap. Truck weights:
CustomFIRE; the 3D trucks are simplified drawings based on its photos. Libraries and type: MapLibre GL JS, Three.js,
Inter, Barlow.

## AI use

Written with Claude Code, an AI coding assistant, which wrote the code, processed the data, drafted the text and
helped choose the idea.

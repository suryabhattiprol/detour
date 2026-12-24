# Detour

**Choose a county and a fire water truck. See the areas it cannot legally reach, the bridge causing it, and the way it
can go instead.**

**Try it: https://detour-ten-gamma.vercel.app**

- 67 US counties in the list, with any of six trucks or your own loaded weight.
- Shaded areas: no legal way (red) or 3 or more minutes slower (orange).
- For each area: the alternate way road by road, or where the truck has to stop and how much road is left.
- A printable run card for the station, and which single repair would help most.

## What it shows

With a 20.4 ton water tender in Vernon County, Wisconsin, 33 homes have no legal way in and 5 more are 3 or more
minutes slower. Ten of the 33 are behind an 8 ton bridge on Glass Road. The other two groups sit behind 20 ton signs,
only just under the truck.

Limits in four Wisconsin counties come from the state's list. In the other counties they are **estimated** from federal
bridge records. Speeds are assumed, and no fire department has confirmed any result.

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
`src/engine.ts` runs a shortest-time search from all stations at once, and `src/report.ts` groups the affected homes by bridge and
finds the alternate ways. Everything runs in your browser. There is no server and no model.

Assumptions and weak points are on the [method page](method.html).

## Where it came from

Built in December 2026 from the routing code and county data of Posted, an earlier project by the same author from the
same month, which is also being entered in the Smart Infrastructure & Urban Innovation Challenge. The repair ranking
comes from Posted. New in Detour: unreachable areas grouped by bridge and shaded, the alternate way with directions,
your own truck weight, the run card and the new screen.

## Credits

Data: WisDOT weight restricted bridges (as is), FHWA National Bridge Inventory, © OpenStreetMap contributors (ODbL, which also covers the road graphs
in `public/data`), USGS structures, FEMA USA Structures, US Census. Background map: OpenFreeMap. Truck weights:
CustomFIRE; the 3D trucks are simplified drawings based on its photos. Libraries and type: MapLibre GL JS, Three.js,
Inter, Barlow.

## AI use

Written with Claude Code, an AI coding assistant, which wrote the code, processed the data, drafted the text and
helped choose the idea.

# Detour

**What if this bridge were posted at 13 tons?**

Lower the limit on one rural bridge and see which homes a loaded fire truck now reaches late, with the detour it has
to drive. Three steps, moved with the arrow keys: a what-if on a real bridge, a bridge that is already posted, and a
ranking of which bridge would hurt most.

**Try it: https://detour-ten-gamma.vercel.app**

## What it shows

With a 20.4 ton water tender:

- **County Road U, Buffalo County, Wisconsin, posted at 13 tons (hypothetical):** 361 more homes are reached 3 or
  more minutes late (352 to 378 across assumed speeds). The home with the largest added delay goes from 2.5 to 15.4
  minutes.
- **County Road F, Barron County, already posted at 10 tons:** 45 more homes are 3 or more minutes slower because of
  that sign (8 to 49 across assumed speeds).

These come from assumed travel speeds and no fire department has confirmed them.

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
`src/engine.ts` runs a shortest-time search from all stations at once, and `src/scenario.ts` compares two states of
one bridge. Everything runs in your browser. There is no server and no model.

Assumptions and weak points are on the [method page](method.html).

## Where it came from

Built in December 2026 from the routing and data code of Posted, an earlier project by the same author from the same
month, which is also being entered in the Smart Infrastructure & Urban Innovation Challenge. New in Detour: the limit
switch, the drive drawn as it changes, the 13 ton ranking and the three step screen.

## Credits

Data: WisDOT weight restricted bridges (as is), © OpenStreetMap contributors (ODbL, which also covers the road graphs
in `public/data`), USGS structures, FEMA USA Structures, US Census. Background map: OpenFreeMap. Truck weights:
CustomFIRE; the 3D trucks are simplified drawings based on its photos. Libraries and type: MapLibre GL JS, Three.js,
Inter, Barlow.

## AI use

Written with Claude Code, an AI coding assistant, which wrote the code, processed the data, drafted the text and
helped choose the idea.

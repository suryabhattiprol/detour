# Detour (DRAFT, not submitted)

Track: Open. Sponsor / Special Prizes dropdown is under Additional Info.
Tagline: What if this bridge were posted at 13 tons?

## What it does
A loaded fire department water truck often weighs more than 20 tons, and bridge limits can drop. In July 2026
Elsmere, Kentucky cut one bridge from 27 to 13 tons, and its fire chief said their apparatus could not cross.

Detour lets you do that to a real bridge and see who waits. On County Road U in Buffalo County, Wisconsin, a
hypothetical 13 ton posting makes about 360 more homes 3 or more minutes slower to reach, and the home hit hardest
goes from 2.5 to 15.4 minutes. It then shows a bridge already posted at 10 tons, and ranks which bridge in each of
four counties would hurt most.

## How we built it
OpenStreetMap roads form a graph. Bridge limits come from Wisconsin's restricted bridge list. A shortest-time search
from every fire station runs for each state of the bridge, in a web worker in your browser. No server, no model.

## Tools
TypeScript, Vite, MapLibre GL JS, Three.js, Python. Data: WisDOT, OpenStreetMap, USGS, FEMA, US Census, OpenFreeMap.
Claude Code (AI) wrote the code, processed the data, drafted the text and helped choose the idea.

## What is not proven
The 13 ton limit is hypothetical. Speeds are assumed. No fire department has reviewed the results.

## Where it came from
Built in December 2026 from the routing and data code of Posted, our own earlier project from the same month, which is
also being entered in the Smart Infrastructure & Urban Innovation Challenge.

## Links
Live site: https://detour-ten-gamma.vercel.app
Repository: https://github.com/suryabhattiprol/detour
Video: TODO

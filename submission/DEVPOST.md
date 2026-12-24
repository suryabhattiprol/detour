# Detour (DRAFT, not submitted)

Track: Open. Sponsor / Special Prizes dropdown is under Additional Info.
Tagline: The homes a fire water truck can't get to, and the bridge to fix first.

## What it does
Where there are no hydrants, the fire department drives its water to the fire. A loaded water truck often weighs more
than 20 tons, and many small rural bridges are limited below that.

Detour lists, for four Wisconsin counties, the homes that truck cannot reach or reaches 3 or more minutes late under
the limits listed today. In Vernon County that is 33 homes with no route within the limits, 10 of them behind one
8 ton bridge. It prints a one page run card for the station, ranks which repair would help most, and shows what would
happen if a limit dropped: one hypothetical 13 ton posting slows 361 homes.

## How we built it
OpenStreetMap roads form a graph. Bridge limits come from Wisconsin's restricted bridge list. A shortest-time search
from every fire station runs for each set of limits, in a web worker in your browser. No server, no model.

## Tools
TypeScript, Vite, MapLibre GL JS, Three.js, Python. Data: WisDOT, OpenStreetMap, USGS, FEMA, US Census, OpenFreeMap.
Claude Code (AI) wrote the code, processed the data, drafted the text and helped choose the idea.

## What is not proven
Speeds are assumed. No fire department has reviewed the results or told us it lacks this list. Some results turn on
a fraction of a ton. The 13 ton what-if is hypothetical.

## Where it came from
Built in December 2026 from the routing and data code of Posted, our own earlier project from the same month, which is
also being entered in the Smart Infrastructure & Urban Innovation Challenge.

## Links
Live site: https://detour-ten-gamma.vercel.app
Repository: https://github.com/suryabhattiprol/detour
Video: TODO

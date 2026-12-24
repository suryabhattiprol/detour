# Detour (submitted 2026-12-24; the live Devpost page is the source of truth)

Track: Open. Sponsor / Special Prizes dropdown is under Additional Info.
Tagline: Pick a county and a water truck. See who it can't reach, and the way in.

## What it does
Where there are no hydrants, the fire department drives its water to the fire. A loaded water truck often weighs more
than 20 tons, and many small bridges are limited below that.

Choose one of 67 US counties and a truck, or enter your own truck's weight. Detour shades the areas that truck cannot
legally reach or reaches late, names the bridge causing each, and shows the alternate way road by road. Where there is
no legal way at all, it shows where the truck has to stop and how much road is left for hose or a lighter truck. It
prints a run card for the station and ranks which repair would help most.

In Vernon County, Wisconsin, 33 homes have no legal way in for a 20.4 ton tender, 10 of them behind one 8 ton bridge.

## How we built it
OpenStreetMap roads form a graph. Bridge limits come from Wisconsin's restricted bridge list in four counties and are
estimated from the National Bridge Inventory elsewhere. A shortest-time search from every fire station runs with and
without the limits, in a web worker in your browser. No server, no model.

## Tools
TypeScript, Vite, MapLibre GL JS, Three.js, Python. Data: WisDOT, National Bridge Inventory, OpenStreetMap, USGS, FEMA, US Census, OpenFreeMap.
Claude Code (AI) wrote the code, processed the data, drafted the text and helped choose the idea.

## What is not proven
Speeds are assumed. Limits outside the four Wisconsin counties are estimates. Some results turn on a fraction of a ton.
No fire department has reviewed the results or told us it lacks this list.

## Where it came from
Built in December 2026 from the routing and data code of Posted, our own earlier project from the same month, which is
also being entered in the Smart Infrastructure & Urban Innovation Challenge.

## Links
Live site: https://detour-ten-gamma.vercel.app
Repository: https://github.com/suryabhattiprol/detour
Video: https://youtu.be/hbsMDl7SRzg

// One bridge posted lower: what changes for the homes. No browser APIs.
import {
  delays, dijkstra, edgesOver, homeTimes, isOver, routeTo, LATE_MIN,
  type Bridge, type County, type Graph, type Truck,
} from './engine.ts';

export const WHAT_IF_TONS = 13;

const change = (county: County, id: string, fields: Partial<Bridge>): County =>
  ({ ...county, bridges: county.bridges.map((b) => (b.id === id ? { ...b, ...fields } : b)) });

function measure(g: Graph, base: Float64Array, blocked: Set<number>) {
  const run = dijkstra(g, blocked);
  return { run, delay: delays(base, homeTimes(g, run, blocked)) };
}

/** Homes at least `minutes` slower (not counting those with no route), and homes with no route. */
function count(delay: Float32Array, units: Int32Array, minutes = LATE_MIN) {
  let late = 0, cut = 0;
  for (let h = 0; h < delay.length; h++) {
    if (delay[h] === Infinity) cut += units[h];
    else if (delay[h] >= minutes) late += units[h];
  }
  return { late, cut };
}

export type Scenario = {
  delayA: Float32Array; delayB: Float32Array;
  lateA: number; lateB: number; cutA: number; cutB: number;
  /** Extra late homes if the assumed speeds were 0.8 or 1.25 times what they are. */
  range: [number, number];
  overToday: boolean; // the truck may not cross this bridge as things stand
  worst: null | { home: [number, number]; before: number; after: number; routeA: number[]; routeB: number[]; station: string };
};

export function scenario(g: Graph, base: Float64Array, truck: Truck, id: string): Scenario {
  const countyA = g.county, countyB = change(g.county, id, { posting: String(WHAT_IF_TONS) });
  const blockedA = edgesOver(countyA, truck), blockedB = edgesOver(countyB, truck);
  const a = measure(g, base, blockedA), b = measure(g, base, blockedB);
  const totalA = count(a.delay, g.units), totalB = count(b.delay, g.units);
  // Delay scales with 1/speed, so a speed change is the same as moving the 3 minute line.
  const extra = [0.8, 1.25].map((speed) =>
    count(b.delay, g.units, LATE_MIN * speed).late - count(a.delay, g.units, LATE_MIN * speed).late);

  let worst = -1, most = 0.05;
  for (let h = 0; h < g.homeCount; h++) {
    const due = b.delay[h] === Infinity ? (a.delay[h] === Infinity ? 0 : 1e6 + g.units[h]) : b.delay[h] - a.delay[h];
    if (due > most) {
      most = due;
      worst = h;
    }
  }
  let found: Scenario['worst'] = null;
  if (worst >= 0) {
    const routeA = routeTo(g, a.run, worst, blockedA), routeB = routeTo(g, b.run, worst, blockedB);
    found = {
      home: [g.county.homes[worst * 5 + 2] / 1e5, g.county.homes[worst * 5 + 3] / 1e5],
      before: base[worst] / 1000 + a.delay[worst],
      after: base[worst] / 1000 + b.delay[worst],
      routeA: routeA.edges,
      routeB: routeB.edges,
      station: routeB.station || routeA.station,
    };
  }
  const bridge = g.county.bridges.find((x) => x.id === id)!;
  return {
    delayA: a.delay, delayB: b.delay,
    lateA: totalA.late, lateB: totalB.late, cutA: totalA.cut, cutB: totalB.cut,
    range: [Math.min(...extra), Math.max(...extra)],
    overToday: isOver(bridge, truck),
    worst: found,
  };
}

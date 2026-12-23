// One bridge, two states: what changes for the homes when its limit changes. No browser APIs.
import {
  delays, dijkstra, edgesOver, homeTimes, isOver, routeTo, LATE_MIN,
  type Bridge, type County, type Graph, type Truck,
} from './engine.ts';

export const WHAT_IF_TONS = 13;

/** whatif: today against the bridge posted lower. posted: the bridge with no limit against today. */
export type Variant = 'whatif' | 'posted';

const change = (county: County, id: string, fields: Partial<Bridge>): County =>
  ({ ...county, bridges: county.bridges.map((b) => (b.id === id ? { ...b, ...fields } : b)) });

const states = (county: County, id: string, variant: Variant): [County, County] => (variant === 'whatif'
  ? [county, change(county, id, { posting: String(WHAT_IF_TONS) })]
  : [change(county, id, { posting: null, single: null, tandem: null, gross: null }), county]);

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

export function scenario(g: Graph, base: Float64Array, truck: Truck, id: string, variant: Variant): Scenario {
  const [countyA, countyB] = states(g.county, id, variant);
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

export type Ranked = { id: string; late: number; cut: number };

/** Post each bridge the truck may cross today at the what-if limit, one at a time. */
export function rank(g: Graph, base: Float64Array, truck: Truck): Ranked[] {
  const today = count(measure(g, base, edgesOver(g.county, truck)).delay, g.units);
  const out: Ranked[] = [];
  for (const bridge of g.county.bridges) {
    if (isOver(bridge, truck)) continue;
    const after = edgesOver(change(g.county, bridge.id, { posting: String(WHAT_IF_TONS) }), truck);
    const now = count(measure(g, base, after).delay, g.units);
    const r = { id: bridge.id, late: now.late - today.late, cut: now.cut - today.cut };
    if (r.late > 0 || r.cut > 0) out.push(r);
  }
  return out.sort((a, b) => b.cut - a.cut || b.late - a.late);
}

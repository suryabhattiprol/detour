// Under today's limits: which areas a truck cannot reach, the way it can go instead, and which repair would help most.
// No browser APIs.
import {
  delays, dijkstra, edgesOver, homeTimes, isOver, postedTons, rankRepairs, reach, routeTo, LATE_MIN,
  type Bridge, type County, type Graph, type Run, type Truck,
} from './engine.ts';

/** Heaviest truck of this axle layout that may cross, in tons. 0 if closed. */
export function maxTons(b: Bridge, t: Truck): number {
  if (b.posting !== null) return b.posting.includes('CLOSED') ? 0 : postedTons(b.posting) ?? Infinity;
  const axle = t.tandem
    ? Math.min((b.single ?? Infinity) / 0.3, (b.tandem ?? Infinity) / 0.7)
    : (b.single ?? Infinity) / 0.66;
  return Math.floor(Math.min(axle, b.gross ?? Infinity) * 10) / 10;
}

/** Metres between two [lon, lat] points; close enough over a county. */
export function metres(a: [number, number], b: [number, number]): number {
  const k = Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * 111320 * k, (a[1] - b[1]) * 110540);
}


function edgeMetres(c: County, e: number): number {
  const d = c.geom[e];
  let x = d[0], y = d[1], total = 0;
  for (let i = 2; i < d.length; i += 2) {
    total += metres([x / 1e5, y / 1e5], [(x + d[i]) / 1e5, (y + d[i + 1]) / 1e5]);
    x += d[i];
    y += d[i + 1];
  }
  return total;
}

export type Leg = { road: string; metres: number };

/** Road by road from the station out. Edges arrive from the far end back to the station. */
function legs(c: County, edges: number[]): Leg[] {
  const out: Leg[] = [];
  for (let i = edges.length - 1; i >= 0; i--) {
    const e = edges[i];
    const road = (c.names[c.nameId[e]] || '').replace(/;/g, ' / ');
    const m = edgeMetres(c, e);
    const last = out[out.length - 1];
    // Short unnamed connectors are part of the road before them.
    if (last && (last.road === road || (!road && m < 80))) last.metres += m;
    else out.push({ road, metres: m });
  }
  return out.map((l) => ({ road: l.road || 'unnamed road', metres: Math.round(l.metres) }));
}

export type Way = { edges: number[]; legs: Leg[]; minutes: number; station: string };

export type Area = {
  id: string; // the limited bridge
  homes: number[]; // home points behind it
  cut: number; late: number; // homes with no legal way, homes 3+ minutes slower
  upTo: number; // heaviest truck that may still go the usual way to all of them
  roads: string[]; // names of the roads the homes are on
  usual: Way; // quickest way with no limits, to the hardest hit home
  alternate: Way; // the way this truck may drive; if homes are cut off, to where it has to stop
  short: [number, number] | null; // metres of road from where it has to stop to the cut off homes: least, most
};

export type Report = { areas: Area[]; cut: number; late: number };

/**
 * The last place on the usual way to a home that this truck can still legally get to, and the metres of road from
 * there to the home. That is where it has to stop, and hose or a lighter truck takes over.
 */
function stop(g: Graph, open: Run, shut: Run, home: number): { node: number; metres: number } {
  const c = g.county, e = c.homes[home * 5], f = c.homes[home * 5 + 1] / 1000;
  let { node } = reach(g, open, home, new Set());
  let metres = edgeMetres(c, e) * (node === c.u[e] ? f : 1 - f);
  while (shut.dist[node] === Infinity && open.from[node] >= 0) {
    metres += edgeMetres(c, open.via[node]);
    node = open.from[node];
  }
  return { node, metres };
}

function toNode(g: Graph, run: Run, node: number): Way {
  const edges: number[] = [];
  const minutes = run.dist[node] / 1000;
  while (run.from[node] >= 0) {
    edges.push(run.via[node]);
    node = run.from[node];
  }
  return {
    edges, legs: legs(g.county, edges), minutes,
    station: g.county.stations.find((s) => s.node === node)?.name ?? 'Fire station',
  };
}

function toHome(g: Graph, run: Run, home: number, blocked: Set<number>): Way {
  const { edges, station } = routeTo(g, run, home, blocked);
  return { edges, legs: legs(g.county, edges), minutes: reach(g, run, home, blocked).time / 1000, station };
}

/**
 * Each home with no legal way, or 3 or more minutes slower, is listed under the limited bridge nearest to it on the
 * quickest way there. A home can only be slower if that way crosses a bridge the truck may not use.
 */
export function report(g: Graph, base: Float64Array, truck: Truck): Report {
  const c = g.county, none = new Set<number>();
  const blocked = edgesOver(c, truck);
  const open = dijkstra(g, none), shut = dijkstra(g, blocked);
  const delay = delays(base, homeTimes(g, shut, blocked));
  const over = new Map<number, Bridge[]>();
  for (const b of c.bridges) if (isOver(b, truck)) over.set(b.edge, [...(over.get(b.edge) ?? []), b]);

  const groups = new Map<string, { homes: number[]; upTo: number }>();
  for (let h = 0; h < g.homeCount; h++) {
    if (!(delay[h] >= LATE_MIN)) continue;
    // Route edges run from the home back to the station, so the first limited one is the nearest.
    const limited = routeTo(g, open, h, none).edges.flatMap((e) => over.get(e) ?? []);
    if (!limited.length) continue;
    const got = groups.get(limited[0].id) ?? { homes: [], upTo: Infinity };
    got.homes.push(h);
    got.upTo = Math.min(got.upTo, ...limited.map((b) => maxTons(b, truck)));
    groups.set(limited[0].id, got);
  }

  const areas: Area[] = [...groups].map(([id, { homes, upTo }]) => {
    let cut = 0, late = 0, worst = -1, far = -1;
    let short: [number, number] | null = null;
    let end = { node: -1, metres: 0 };
    const roads = new Set<string>();
    for (const h of homes) {
      const d = delay[h];
      if (d === Infinity) {
        cut += g.units[h];
        const at = stop(g, open, shut, h);
        short = short ? [Math.min(short[0], at.metres), Math.max(short[1], at.metres)] : [at.metres, at.metres];
        // Show the way towards the home that is left furthest away.
        if (at.metres > far) {
          far = at.metres;
          end = at;
          worst = h;
        }
      } else {
        late += g.units[h];
        if (!cut && (worst < 0 || d > delay[worst])) worst = h;
      }
      const name = c.names[c.nameId[c.homes[h * 5]]];
      if (name) roads.add(name);
    }
    const alternate = cut ? toNode(g, shut, end.node) : toHome(g, shut, worst, blocked);
    return {
      id, homes, cut, late, upTo, roads: [...roads].sort(),
      usual: toHome(g, open, worst, none),
      alternate,
      short,
    };
  }).sort((a, b) => b.cut - a.cut || b.late - a.late);

  return { areas, cut: areas.reduce((n, a) => n + a.cut, 0), late: areas.reduce((n, a) => n + a.late, 0) };
}

export type Fix = { id: string; reconnected: number; fewerLate: number };

/** The repairs that would give the most homes a legal way, or their minutes, back, each on its own. */
export function fixFirst(g: Graph, base: Float64Array, truck: Truck, top = 5): Fix[] {
  return rankRepairs(g, truck, base)
    .filter((r) => r.reconnected > 0 || r.fewerLate > 0)
    .slice(0, top)
    .map(({ id, reconnected, fewerLate }) => ({ id, reconnected, fewerLate }));
}

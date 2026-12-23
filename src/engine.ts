// Routing for Detour. No browser APIs, so Node can run the same code in tests.

export type Bridge = {
  id: string; edge: number; on: string; under: string; town: string; county: string;
  posting: string | null; category: string;
  single: number | null; tandem: number | null; gross: number | null;
  estimated: boolean; // worked out from federal records, not read off a sign
  lon: number; lat: number; named: boolean; snapM: number; deadEnd: boolean;
};

export type County = {
  name: string; label?: string; state: string; source: 'wisdot' | 'nbi'; fips: string; retrieved: string; border: number[][][];
  nodes: number[]; u: number[]; v: number[]; ms: number[]; flags: number[];
  nameId: number[]; names: string[]; geom: number[][];
  bridges: Bridge[]; unsnapped: { id: string; on: string }[];
  stations: { name: string; node: number }[];
  homes: number[]; // five numbers per point: edge, place along it (0 to 1000), lon, lat, homes there
};

/** Weights in short tons. single is the heaviest single axle, tandem the tandem group (0 if none). */
export type Truck = { gross: number; single: number; tandem: number };

/** Axle loads are estimates from gross weight: published truck weights rarely split them. */
export function truckFrom(gross: number, tandemAxle: boolean): Truck {
  return tandemAxle
    ? { gross, single: gross * 0.3, tandem: gross * 0.7 }
    : { gross, single: gross * 0.66, tandem: 0 };
}

/** The gross limit on an all-vehicle sign. Signs listing several classes give the largest last. */
export function postedTons(posting: string): number | null {
  const found = posting.match(/\d+/g);
  return found ? Number(found[found.length - 1]) : null;
}

export function isOver(b: Bridge, t: Truck): boolean {
  if (b.posting !== null) {
    if (b.posting.includes('CLOSED')) return true;
    const tons = postedTons(b.posting);
    return tons !== null && t.gross > tons;
  }
  return (b.single !== null && t.single > b.single)
    || (b.tandem !== null && t.tandem > b.tandem)
    || (b.gross !== null && t.gross > b.gross);
}

export type Graph = {
  county: County;
  start: Int32Array; to: Int32Array; arcEdge: Int32Array;
  homeCount: number; // points, each holding one or more homes
  units: Int32Array;
};

export function buildGraph(county: County): Graph {
  const nodeCount = county.nodes.length / 2;
  const degree = new Int32Array(nodeCount + 1);
  for (let e = 0; e < county.u.length; e++) {
    degree[county.u[e]]++;
    if (!(county.flags[e] & 1)) degree[county.v[e]]++;
  }
  const start = new Int32Array(nodeCount + 1);
  for (let n = 0; n < nodeCount; n++) start[n + 1] = start[n] + degree[n];
  const fill = start.slice(0, nodeCount);
  const to = new Int32Array(start[nodeCount]);
  const arcEdge = new Int32Array(start[nodeCount]);
  for (let e = 0; e < county.u.length; e++) {
    const a = county.u[e], b = county.v[e];
    to[fill[a]] = b;
    arcEdge[fill[a]++] = e;
    if (!(county.flags[e] & 1)) {
      to[fill[b]] = a;
      arcEdge[fill[b]++] = e;
    }
  }
  const homeCount = county.homes.length / 5;
  const units = Int32Array.from({ length: homeCount }, (_, h) => county.homes[h * 5 + 4]);
  return { county, start, to, arcEdge, homeCount, units };
}

export type Run = {
  dist: Float64Array; // milliminutes from the nearest station
  via: Int32Array; // edge used to reach each node, -1 at stations
  from: Int32Array; // previous node
};

export function dijkstra(g: Graph, blocked: Set<number>): Run {
  const n = g.county.nodes.length / 2;
  const dist = new Float64Array(n).fill(Infinity);
  const via = new Int32Array(n).fill(-1);
  const from = new Int32Array(n).fill(-1);
  const heapD: number[] = [], heapN: number[] = [];
  const push = (d: number, node: number) => {
    let i = heapD.length;
    heapD.push(d);
    heapN.push(node);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapD[p] <= d) break;
      heapD[i] = heapD[p];
      heapN[i] = heapN[p];
      i = p;
    }
    heapD[i] = d;
    heapN[i] = node;
  };
  const pop = () => {
    const d = heapD.pop()!, node = heapN.pop()!;
    const len = heapD.length;
    if (!len) return;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= len) break;
      if (c + 1 < len && heapD[c + 1] < heapD[c]) c++;
      if (heapD[c] >= d) break;
      heapD[i] = heapD[c];
      heapN[i] = heapN[c];
      i = c;
    }
    heapD[i] = d;
    heapN[i] = node;
  };
  for (const s of g.county.stations) {
    dist[s.node] = 0;
    push(0, s.node);
  }
  while (heapD.length) {
    const d = heapD[0], a = heapN[0];
    pop();
    if (d > dist[a]) continue;
    for (let k = g.start[a]; k < g.start[a + 1]; k++) {
      const e = g.arcEdge[k];
      if (blocked.has(e)) continue;
      const b = g.to[k], nd = d + g.county.ms[e];
      if (nd < dist[b]) {
        dist[b] = nd;
        via[b] = e;
        from[b] = a;
        push(nd, b);
      }
    }
  }
  return { dist, via, from };
}

/** Node a building is entered from, and the time to the building in milliminutes. */
export function reach(g: Graph, run: Run, home: number, blocked: Set<number>): { time: number; node: number } {
  const c = g.county;
  const e = c.homes[home * 5], f = c.homes[home * 5 + 1] / 1000;
  if (blocked.has(e)) return { time: Infinity, node: -1 };
  const a = run.dist[c.u[e]] + f * c.ms[e];
  const b = c.flags[e] & 1 ? Infinity : run.dist[c.v[e]] + (1 - f) * c.ms[e];
  return a <= b ? { time: a, node: c.u[e] } : { time: b, node: c.v[e] };
}

export function homeTimes(g: Graph, run: Run, blocked: Set<number>): Float64Array {
  const out = new Float64Array(g.homeCount);
  for (let h = 0; h < g.homeCount; h++) out[h] = reach(g, run, h, blocked).time;
  return out;
}

export const LATE_MIN = 3;

export type Totals = { cut: number; late: number; over1: number; worst: number; minutes: number };

/** delay[h] is extra minutes, Infinity if cut off, 0 if unreachable even with no limits. */
export function delays(base: Float64Array, after: Float64Array): Float32Array {
  const out = new Float32Array(base.length);
  for (let h = 0; h < base.length; h++) {
    out[h] = base[h] === Infinity ? 0 : (after[h] - base[h]) / 1000;
  }
  return out;
}

export function totals(delay: Float32Array, units: Int32Array): Totals {
  const t = { cut: 0, late: 0, over1: 0, worst: 0, minutes: 0 };
  for (let h = 0; h < delay.length; h++) {
    const d = delay[h], n = units[h];
    if (d === Infinity) {
      t.cut += n;
      continue;
    }
    if (d >= LATE_MIN) t.late += n;
    if (d >= 1) t.over1 += n;
    if (d > t.worst) t.worst = d;
    t.minutes += d * n;
  }
  return t;
}

export function edgesOver(county: County, truck: Truck): Set<number> {
  return new Set(county.bridges.filter((b) => isOver(b, truck)).map((b) => b.edge));
}

export type Repair = { id: string; reconnected: number; fewerLate: number; minutes: number };

/** What fixing each bridge alone would do, with every other limit still in place. */
export function rankRepairs(g: Graph, truck: Truck, base: Float64Array): Repair[] {
  const blocked = edgesOver(g.county, truck);
  const run = dijkstra(g, blocked), c = g.county;
  const prev = delays(base, homeTimes(g, run, blocked));
  const now = totals(prev, g.units);
  const homeEdges = new Set<number>();
  for (let h = 0; h < g.homeCount; h++) homeEdges.add(c.homes[h * 5]);
  const out: Repair[] = [];
  for (const b of g.county.bridges) {
    if (!isOver(b, truck)) continue;
    // Reopening a road that offers no quicker way to either end, and has no homes on it, changes nothing.
    const e = b.edge, u = c.u[e], v = c.v[e];
    const better = run.dist[u] + c.ms[e] < run.dist[v] || (!(c.flags[e] & 1) && run.dist[v] + c.ms[e] < run.dist[u]);
    if (!better && !homeEdges.has(e)) continue;
    const without = new Set(blocked);
    // Two postings can sit on one road segment; the edge reopens only if no other one holds it.
    if (!g.county.bridges.some((o) => o !== b && o.edge === b.edge && isOver(o, truck))) without.delete(b.edge);
    const next = delays(base, homeTimes(g, dijkstra(g, without), without));
    const t = totals(next, g.units);
    let minutes = 0;
    for (let h = 0; h < next.length; h++) if (prev[h] !== Infinity) minutes += (prev[h] - next[h]) * g.units[h];
    const r = { id: b.id, reconnected: now.cut - t.cut, fewerLate: now.late - t.late, minutes };
    if (r.reconnected > 0 || r.minutes > 0.5) out.push(r);
  }
  return out.sort((a, b) => b.reconnected - a.reconnected || b.fewerLate - a.fewerLate || b.minutes - a.minutes);
}

/** Edges from the station to a building, plus the station's name. Empty if there is no route. */
export function routeTo(g: Graph, run: Run, home: number, blocked: Set<number>): { edges: number[]; station: string } {
  let { time, node } = reach(g, run, home, blocked);
  if (time === Infinity) return { edges: [], station: '' };
  const edges = [g.county.homes[home * 5]];
  while (run.from[node] >= 0) {
    edges.push(run.via[node]);
    node = run.from[node];
  }
  const station = g.county.stations.find((s) => s.node === node);
  return { edges, station: station ? station.name : 'Fire station' };
}

// Under today's limits: which bridges leave homes waiting, and which repair would help most. No browser APIs.
import {
  delays, dijkstra, edgesOver, homeTimes, isOver, postedTons, rankRepairs, routeTo, LATE_MIN,
  type Bridge, type Graph, type Run, type Truck,
} from './engine.ts';

/** Heaviest truck of this axle layout that may cross, in tons. 0 if closed. */
export function maxTons(b: Bridge, t: Truck): number {
  if (b.posting !== null) return b.posting.includes('CLOSED') ? 0 : postedTons(b.posting) ?? Infinity;
  const axle = t.tandem
    ? Math.min((b.single ?? Infinity) / 0.3, (b.tandem ?? Infinity) / 0.7)
    : (b.single ?? Infinity) / 0.66;
  return Math.floor(Math.min(axle, b.gross ?? Infinity) * 10) / 10;
}

export type View = {
  homes: number[]; // home points this row is about
  delay: number[]; // extra minutes today for each of them, Infinity if no route
  usual: number[]; detour: number[]; // road edges to the hardest hit one, without and with the limits
  home: [number, number];
  before: number; after: number; // minutes to that home
  station: string;
};

export type Row = View & {
  id: string; // the limited bridge
  cut: number; late: number; worst: number; // homes with no route, homes 3+ minutes slower, most minutes added to those
  upTo: number; // heaviest truck that may still go the usual way to all of them
  roads: string[]; // names of the roads the homes are on
};

export type Today = { rows: Row[]; cut: number; late: number; range: [number, number] };

export type Fix = View & { id: string; reconnected: number; fewerLate: number };

const at = (g: Graph, h: number): [number, number] => [g.county.homes[h * 5 + 2] / 1e5, g.county.homes[h * 5 + 3] / 1e5];

/** The routes to whichever of these homes has the most to lose. */
function view(g: Graph, base: Float64Array, open: Run, shut: Run, blocked: Set<number>, homes: number[], delay: Float32Array): View {
  const weight = (h: number) => (delay[h] === Infinity ? 1e6 + g.units[h] : delay[h]);
  const worst = homes.reduce((a, b) => (weight(b) > weight(a) ? b : a));
  const usual = routeTo(g, open, worst, new Set()), detour = routeTo(g, shut, worst, blocked);
  return {
    homes, delay: homes.map((h) => delay[h]),
    usual: usual.edges, detour: detour.edges,
    home: at(g, worst),
    before: base[worst] / 1000,
    after: base[worst] / 1000 + delay[worst],
    station: usual.station,
  };
}

/**
 * Each home with no route, or 3 or more minutes slower, is listed under the limited bridge nearest to it on the
 * quickest way there. A home can only be slower if that way crosses a bridge the truck may not use.
 */
export function today(g: Graph, base: Float64Array, truck: Truck): Today {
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

  const rows: Row[] = [...groups].map(([id, { homes, upTo }]) => {
    let cut = 0, late = 0, worst = 0;
    const roads = new Set<string>();
    for (const h of homes) {
      const d = delay[h];
      if (d === Infinity) cut += g.units[h];
      else {
        late += g.units[h];
        worst = Math.max(worst, d);
      }
      const name = c.names[c.nameId[c.homes[h * 5]]];
      if (name) roads.add(name);
    }
    return { id, cut, late, worst, upTo, roads: [...roads].sort(), ...view(g, base, open, shut, blocked, homes, delay) };
  }).sort((a, b) => b.cut - a.cut || b.late - a.late);

  // Delay scales with 1/speed, so a speed change is the same as moving the 3 minute line.
  const extra = [0.8, 1.25].map((speed) => {
    let n = 0;
    for (let h = 0; h < g.homeCount; h++) if (delay[h] !== Infinity && delay[h] >= LATE_MIN * speed) n += g.units[h];
    return n;
  });
  return {
    rows,
    cut: rows.reduce((n, r) => n + r.cut, 0),
    late: rows.reduce((n, r) => n + r.late, 0),
    range: [Math.min(...extra), Math.max(...extra)],
  };
}

/** The repairs that would give the most homes their route or their minutes back, each on its own. */
export function fixFirst(g: Graph, base: Float64Array, truck: Truck, top = 5): Fix[] {
  const c = g.county, none = new Set<number>();
  const blocked = edgesOver(c, truck);
  const open = dijkstra(g, none), shut = dijkstra(g, blocked);
  const delay = delays(base, homeTimes(g, shut, blocked));
  return rankRepairs(g, truck, base)
    .filter((r) => r.reconnected > 0 || r.fewerLate > 0)
    .slice(0, top)
    .map((r) => {
      const repaired = edgesOver({ ...c, bridges: c.bridges.filter((b) => b.id !== r.id) }, truck);
      const next = delays(base, homeTimes(g, dijkstra(g, repaired), repaired));
      const helped: number[] = [];
      for (let h = 0; h < g.homeCount; h++) if (delay[h] >= LATE_MIN && next[h] < LATE_MIN) helped.push(h);
      return { id: r.id, reconnected: r.reconnected, fewerLate: r.fewerLate, ...view(g, base, open, shut, blocked, helped.length ? helped : [0], delay) };
    });
}

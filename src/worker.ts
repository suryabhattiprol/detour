// Routing off the main thread so the map stays responsive.
import { buildGraph, dijkstra, homeTimes, type County, type Graph, type Truck } from './engine.ts';
import { fixFirst, today } from './report.ts';
import { scenario } from './scenario.ts';

export type Ask = { seq: number; county: County; truck: Truck } & (
  | { kind: 'today' }
  | { kind: 'fix' }
  | { kind: 'scenario'; id: string }
);

const graphs = new Map<string, { g: Graph; base: Float64Array }>();
const none = new Set<number>();

function graph(county: County) {
  let made = graphs.get(county.fips);
  if (!made) {
    const g = buildGraph(county);
    made = { g, base: homeTimes(g, dijkstra(g, none), none) };
    graphs.set(county.fips, made);
  }
  return made;
}

self.onmessage = (event: MessageEvent<Ask>) => {
  const ask = event.data;
  const { g, base } = graph(ask.county);
  const result = ask.kind === 'today' ? today(g, base, ask.truck)
    : ask.kind === 'fix' ? fixFirst(g, base, ask.truck)
    : scenario(g, base, ask.truck, ask.id);
  self.postMessage({ kind: ask.kind, seq: ask.seq, result });
};

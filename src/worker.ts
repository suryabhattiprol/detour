// Routing off the main thread so the map stays responsive.
import { buildGraph, dijkstra, homeTimes, type County, type Graph, type Truck } from './engine.ts';
import { rank, scenario, type Variant } from './scenario.ts';

export type Ask =
  | { kind: 'scenario'; seq: number; county: County; truck: Truck; id: string; variant: Variant }
  | { kind: 'rank'; seq: number; county: County; truck: Truck };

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
  if (ask.kind === 'scenario') {
    self.postMessage({ kind: 'scenario', seq: ask.seq, result: scenario(g, base, ask.truck, ask.id, ask.variant) });
  } else {
    self.postMessage({ kind: 'rank', seq: ask.seq, result: rank(g, base, ask.truck) });
  }
};

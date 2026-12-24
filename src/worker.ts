// Routing off the main thread so the map stays responsive.
import { buildGraph, dijkstra, homeTimes, type County, type Graph, type Truck } from './engine.ts';
import { fixFirst, report } from './report.ts';

export type Ask = { seq: number; county: County; truck: Truck; kind: 'report' | 'fix' };

let made: { fips: string; g: Graph; base: Float64Array } | null = null;
const none = new Set<number>();

self.onmessage = (event: MessageEvent<Ask>) => {
  const { seq, county, truck, kind } = event.data;
  if (made?.fips !== county.fips) {
    const g = buildGraph(county);
    made = { fips: county.fips, g, base: homeTimes(g, dijkstra(g, none), none) };
  }
  const result = kind === 'report' ? report(made.g, made.base, truck) : fixFirst(made.g, made.base, truck);
  self.postMessage({ kind, seq, result });
};

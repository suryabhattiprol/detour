// Fails if a number written on the page or in the documents stops matching the data.  node scripts/check.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildGraph, dijkstra, homeTimes, isOver, truckFrom, type County } from '../src/engine.ts';
import { fixFirst, maxTons, report } from '../src/report.ts';

const data = (name: string) => readFileSync(new URL(`../public/data/${name}`, import.meta.url));
const load = (fips: string) => {
  const county: County = JSON.parse(gunzipSync(data(`${fips}.json.gz`)).toString());
  const g = buildGraph(county), none = new Set<number>();
  return { g, base: homeTimes(g, dijkstra(g, none), none) };
};
const brule = truckFrom(20.4, false);

const vernon = load('55123');
const v = report(vernon.g, vernon.base, brule);
assert.deepEqual([v.cut, v.late], [33, 5], 'Vernon today');
assert.deepEqual(v.areas.map((a) => [a.id, a.cut, a.late, a.upTo]), [['P620195', 15, 0, 20], ['P620709', 10, 0, 8], ['P620268', 8, 0, 20], ['P620192', 0, 5, 15]]);
assert.deepEqual(fixFirst(vernon.g, vernon.base, brule).map((x) => [x.id, x.reconnected, x.fewerLate]), [['P620195', 15, 0], ['P620709', 10, 0], ['P620268', 8, 0], ['P620192', 0, 5]]);
assert.equal(report(load('55011').g, load('55011').base, brule).areas.length, 0, 'nothing in Buffalo is affected');

// Every county the list offers: it loads, the routes make sense, and "up to N tons" may really cross.
const places: { fips: string; results: Record<string, [number, number]> }[] = JSON.parse(data('index.json').toString());
let areas = 0;
for (const { fips, results } of places) {
  const { g, base } = load(fips);
  const r = report(g, base, brule);
  // The county list shows these counts before a county is opened.
  assert.deepEqual([r.cut, r.late], results.brule, `${fips} count in the list`);
  for (const a of r.areas) {
    areas++;
    assert.ok(a.usual.edges.length && (a.cut > 0 || a.alternate.edges.length), `${fips} ${a.id} has both ways`);
    assert.equal(a.cut > 0, a.short !== null, `${fips} ${a.id} shortfall`);
    if (!a.cut) assert.ok(a.alternate.minutes - a.usual.minutes >= 2.99, `${fips} ${a.id} is slower`);
    const blocked = new Set(g.county.bridges.filter((b) => isOver(b, brule)).map((b) => b.edge));
    assert.ok(a.alternate.edges.slice(1).every((e) => !blocked.has(e)), `${fips} ${a.id} alternate is legal`);
  }
  for (const bridge of g.county.bridges) {
    const tons = maxTons(bridge, brule);
    if (tons > 0 && isFinite(tons)) assert.equal(isOver(bridge, truckFrom(tons - 1e-9, false)), false, `${fips} ${bridge.id} at ${tons}`);
  }
}
console.log(`All written numbers match the data. ${places.length} counties, ${areas} areas.`);

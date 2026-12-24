// Fails if a number written on the page or in the documents stops matching the data.  node scripts/check.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildGraph, dijkstra, homeTimes, isOver, truckFrom, type County } from '../src/engine.ts';
import { fixFirst, maxTons, today } from '../src/report.ts';
import { scenario } from '../src/scenario.ts';

const load = (fips: string) => {
  const county: County = JSON.parse(gunzipSync(readFileSync(new URL(`../public/data/${fips}.json.gz`, import.meta.url))).toString());
  const g = buildGraph(county), none = new Set<number>();
  return { g, base: homeTimes(g, dijkstra(g, none), none) };
};
const brule = truckFrom(20.4, false);

const buffalo = load('55011');
const u = scenario(buffalo.g, buffalo.base, brule, 'B060033');
assert.equal(u.overToday, false, 'the Brule truck may cross County Road U today');
assert.deepEqual([u.lateA, u.lateB, u.cutA, u.cutB], [0, 361, 0, 0], 'County Road U');
assert.deepEqual(u.range, [352, 378], 'County Road U across speeds');
assert.deepEqual([u.worst!.before.toFixed(1), u.worst!.after.toFixed(1)], ['2.5', '15.4'], 'largest added delay');
assert.equal(today(buffalo.g, buffalo.base, brule).rows.length, 0, 'nothing in Buffalo is affected today for the Brule truck');

const vernon = load('55123');
const v = today(vernon.g, vernon.base, brule);
assert.deepEqual([v.cut, v.late, v.range], [33, 5, [3, 35]], 'Vernon today');
assert.deepEqual(v.rows.map((r) => [r.id, r.cut, r.late, r.upTo]), [['P620195', 15, 0, 20], ['P620709', 10, 0, 8], ['P620268', 8, 0, 20], ['P620192', 0, 5, 15]]);
assert.deepEqual(fixFirst(vernon.g, vernon.base, brule).map((x) => [x.id, x.reconnected, x.fewerLate]), [['P620195', 15, 0], ['P620709', 10, 0], ['P620268', 8, 0], ['P620192', 0, 5]]);

const barron = load('55005');
const b = today(barron.g, barron.base, brule);
assert.deepEqual([b.cut, b.late, b.range], [0, 90, [14, 108]], 'Barron today');
assert.deepEqual([b.rows[0].id, b.rows[0].late, b.rows[0].upTo], ['P030927', 45, 10], 'County Road F');

// Every "up to N tons" figure must be a weight the engine agrees may cross.
for (const county of [buffalo, barron, vernon]) {
  for (const truck of [brule, truckFrom(43, true)]) {
    for (const bridge of county.g.county.bridges) {
      const tons = maxTons(bridge, truck);
      if (tons > 0 && isFinite(tons)) assert.equal(isOver(bridge, truckFrom(tons - 1e-9, truck.tandem > 0)), false, `${bridge.id} at ${tons}`);
    }
  }
}
console.log('All written numbers match the data.');

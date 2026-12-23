// Fails if a number written on the page or in the documents stops matching the data.  node scripts/check.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildGraph, dijkstra, homeTimes, truckFrom, type County } from '../src/engine.ts';
import { rank, scenario } from '../src/scenario.ts';

const load = (fips: string) => {
  const county: County = JSON.parse(gunzipSync(readFileSync(new URL(`../public/data/${fips}.json.gz`, import.meta.url))).toString());
  const g = buildGraph(county), none = new Set<number>();
  return { g, base: homeTimes(g, dijkstra(g, none), none) };
};
const brule = truckFrom(20.4, false);

const buffalo = load('55011');
const u = scenario(buffalo.g, buffalo.base, brule, 'B060033', 'whatif');
assert.equal(u.overToday, false, 'the Brule truck may cross County Road U today');
assert.deepEqual([u.lateA, u.lateB, u.cutA, u.cutB], [0, 361, 0, 0], 'County Road U');
assert.deepEqual(u.range, [352, 378], 'County Road U across speeds');
assert.deepEqual([u.worst!.before.toFixed(1), u.worst!.after.toFixed(1)], ['2.5', '15.4'], 'largest added delay');
const ranked = rank(buffalo.g, buffalo.base, brule);
assert.deepEqual(ranked[0], { id: 'P060936', late: 0, cut: 31 }, 'Sobotta Road leaves the most homes with no route');
assert.equal(ranked.find((r) => r.late > 0)!.id, 'B060033', 'County Road U slows the most homes');

const barron = load('55005');
const f = scenario(barron.g, barron.base, brule, 'P030927', 'posted');
assert.equal(f.lateB - f.lateA, 45, 'County Road F');
assert.deepEqual([f.lateA, f.lateB], [45, 90], 'Barron totals');
assert.deepEqual(f.range, [8, 49], 'County Road F across speeds');
console.log('All written numbers match the data.');

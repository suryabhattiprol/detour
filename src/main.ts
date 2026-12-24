import '@fontsource-variable/inter';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './style.css';
import { truckFrom, type Bridge, type County, type Truck } from './engine.ts';
import { applyTheme, createGarage } from './garage.ts';
import { createMap } from './map.ts';
import { bridgeName, title } from './names.ts';
import { maxTons, type Area, type Fix, type Leg, type Report, type Way } from './report.ts';
import { TRUCKS, type TruckSpec } from './trucks.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const STATES: Record<string, string> = {
  AL: 'Alabama', AZ: 'Arizona', CA: 'California', CO: 'Colorado', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KY: 'Kentucky', LA: 'Louisiana', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', NE: 'Nebraska', NV: 'Nevada', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', TN: 'Tennessee',
  TX: 'Texas', UT: 'Utah', VA: 'Virginia', WA: 'Washington', WI: 'Wisconsin',
};
type Place = { fips: string; label: string; state: string; results: Record<string, [number, number]> };
const num = (n: number) => n.toLocaleString('en-US');
const homes = (n: number) => `${num(n)} ${n === 1 ? 'home' : 'homes'}`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
};

let places: Place[] = [];
let fips = '55123'; // Vernon County, Wisconsin, shows the problem clearly
let spec: TruckSpec = TRUCKS[0];
let truck: Truck = truckFrom(spec.tons, spec.rear === 2);
let county: County;
let found: Report | null = null;
let picked = ''; // bridge of the chosen area
let seq = 0;
const cache = new Map<string, Promise<County>>();

async function read(id: string): Promise<County> {
  const res = await fetch(`./data/${id}.json.gz`);
  if (!res.ok) throw new Error(`error ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Some hosts unpack .gz files on the way and some do not.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

function load(id: string) {
  let got = cache.get(id);
  if (!got) {
    got = read(id);
    cache.set(id, got);
    got.catch(() => cache.delete(id));
  }
  return got;
}

const map = await createMap($('map'), (id) => pick(id));

const bridge = (id: string) => county.bridges.find((b) => b.id === id)!;
const where = (b: Bridge) => `${bridgeName(b)} over ${title(b.under) || 'water'}`;
const fullName = () => `${county.label ?? `${county.name} County`}, ${county.state}`;
const sign = (b: Bridge) => (b.posting === null ? '!' : b.posting.includes('CLOSED') ? '×' : String(maxTons(b, truck)));
const truckName = () => (spec.id === 'own' ? `your ${spec.tons} ton truck` : `the ${spec.name} truck (${spec.tons} tons)`);
const limit = (b: Bridge) => {
  const tons = maxTons(b, truck);
  if (tons <= 0) return 'Bridge closed';
  return `${b.estimated ? 'About ' : ''}${tons} ton limit${b.estimated ? ' (estimate)' : ''}`;
};
const source = () => (county.source === 'wisdot'
  ? `Wisconsin’s restricted bridge list, retrieved ${county.retrieved}`
  : `Limits estimated from federal bridge records, retrieved ${county.retrieved}. Check the signs.`);
const counts = (a: Area) => [a.cut && `${homes(a.cut)} with no legal way`, a.late && `${homes(a.late)} up to ${Math.max(3, Math.round(a.alternate.minutes - a.usual.minutes))} minutes slower`]
  .filter(Boolean).join(', ');
const minutesText = (a: Area) => (a.cut ? `${homes(a.cut)} with no legal way${a.late ? `, ${num(a.late)} more slower` : ''}` : `${homes(a.late)} slower`);
/** Feet for short hops, miles beyond that. */
const distance = (m: number) => (m < 300 ? `${num(Math.max(10, Math.round((m * 3.281) / 10) * 10))} ft` : `${(m / 1609.34).toFixed(1)} mi`);
const shortfall = ([lo, hi]: [number, number]) => (distance(lo) === distance(hi) ? distance(hi) : `${distance(lo)} to ${distance(hi)}`);
const total = (legs: Leg[]) => legs.reduce((n, l) => n + l.metres, 0);

async function refresh() {
  const mine = ++seq;
  found = null;
  picked = '';
  $('panel').classList.add('busy');
  $('title').textContent = 'Working it out…';
  $('lead').textContent = '';
  $('areas').replaceChildren();
  $('detail').hidden = true;
  $('overview').hidden = false;
  $('actions').hidden = true;
  $('fixes').hidden = true;
  let data: County;
  try {
    data = await load(fips);
  } catch (err) {
    if (mine !== seq) return;
    $('title').textContent = 'That county did not load.';
    $('lead').textContent = `Choose it again (${(err as Error).message}).`;
    return;
  }
  if (mine !== seq) return;
  county = data;
  map.setCounty(data);
  $('source').textContent = source();
  worker.postMessage({ seq: mine, county, truck, kind: 'report' });
}

function areaMarks() {
  return (found?.areas ?? []).map((a) => {
    const b = bridge(a.id);
    return {
      id: a.id,
      homes: a.homes.map((h): [number, number] => [county.homes[h * 5 + 2] / 1e5, county.homes[h * 5 + 3] / 1e5]),
      cut: a.cut > 0,
      at: [b.lon, b.lat] as [number, number],
      badge: sign(b),
      label: `${bridgeName(b)}: ${homes(a.cut || a.late)}`,
    };
  });
}

function overview() {
  const r = found!;
  const n = r.cut + r.late;
  $('title').textContent = r.cut
    ? `${homes(r.cut)} the truck cannot legally reach`
    : n ? `${homes(r.late)} reached late` : 'Nothing is cut off';
  $('lead').textContent = n
    ? `${fullName()}, for ${truckName()}.${r.cut && r.late ? ` Another ${num(r.late)} are 3 or more minutes slower.` : ''} Pick an area for the other way in.`
    : `No home in ${fullName()} is cut off or 3 or more minutes slower for ${truckName()}. Try a heavier truck or another county.`;
  $('areas').replaceChildren(...r.areas.map((a) => {
    const b = bridge(a.id);
    const button = el('button');
    button.type = 'button';
    button.append(el('strong', where(b)), el('span', minutesText(a), a.cut ? 'bad' : 'warn'), el('small', limit(b)));
    button.addEventListener('click', () => pick(a.id));
    const item = el('li');
    item.append(button);
    return item;
  }));
  $('actions').hidden = !n;
}

function steps(way: Way) {
  const list = el('ol', '', 'legs');
  list.append(el('li', `Leave ${way.station}`, 'start'));
  for (const leg of way.legs) {
    const li = el('li', leg.road);
    li.append(el('span', distance(leg.metres)));
    list.append(li);
  }
  return list;
}

function detail(a: Area) {
  const b = bridge(a.id);
  $('d-name').textContent = where(b);
  $('d-limit').textContent = `${limit(b)}. ${a.upTo > 0 ? `A truck of ${a.upTo} tons or less can take the usual way.` : 'No truck can take the usual way.'}`;
  $('d-count').textContent = counts(a);
  $('d-count').className = a.cut ? 'bad' : 'warn';
  const alt = a.alternate;
  $('d-alt-title').textContent = a.cut ? 'As far as you can legally go' : 'Alternate way';
  $('d-alt-time').textContent = `${alt.minutes.toFixed(0)} min, ${distance(total(alt.legs))}`;
  $('d-alt-note').textContent = a.cut && a.short
    ? `There is no legal road in. Stop here: the homes are ${shortfall(a.short)} further by road, for hose or a lighter truck.`
    : `The usual way takes ${a.usual.minutes.toFixed(0)} min over the limited bridge.`;
  $('d-steps').replaceChildren(steps(alt));
  $('d-streets').textContent = a.roads.length ? `Homes on ${a.roads.slice(0, 8).join(', ')}${a.roads.length > 8 ? ` and ${a.roads.length - 8} more` : ''}.` : '';
  $<HTMLAnchorElement>('satellite').href = `https://www.google.com/maps/@?api=1&map_action=map&center=${b.lat},${b.lon}&zoom=18&basemap=satellite`;
}

/** One area with its routes, or with no id the whole county. */
function pick(id: string) {
  const a = found?.areas.find((x) => x.id === id);
  picked = a ? id : '';
  $('overview').hidden = Boolean(a);
  $('detail').hidden = !a;
  if (a) detail(a);
  $('scroll').scrollTop = 0;
  map.show(areaMarks(), a ? { id, usual: a.usual.edges, alternate: a.alternate.edges } : null);
}

function showFixes(list: Fix[]) {
  $('fix-list').replaceChildren(...(list.length ? list.map((f) => {
    const button = el('button');
    button.type = 'button';
    const what = f.reconnected ? `${homes(f.reconnected)} get a legal way back` : `${homes(f.fewerLate)} no longer 3+ minutes slower`;
    button.append(el('strong', where(bridge(f.id))), el('span', what, 'good'));
    button.addEventListener('click', () => pick(f.id));
    const li = el('li');
    li.append(button);
    return li;
  }) : [el('li', 'No single repair would help this truck.')]));
  $('fixes').hidden = false;
  $('fixes').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/** A page for the station wall: each area and how to get there. */
function openCard() {
  if (!found) return;
  $('sheet-title').textContent = `Water truck run card: ${fullName()}`;
  $('sheet-sub').textContent = `For ${truckName()}. Homes it cannot legally reach, or reaches 3 or more minutes later.`;
  const cell = (text: string, small = '') => {
    const td = el('td', text);
    if (small) td.append(el('small', small));
    return td;
  };
  $('sheet-rows').replaceChildren(...found.areas.map((a) => {
    const b = bridge(a.id);
    const tr = el('tr');
    const way = a.alternate.legs.map((l) => `${l.road} ${distance(l.metres)}`).join(', ');
    tr.append(
      cell(where(b), `${limit(b)}. ${b.lat.toFixed(5)}, ${b.lon.toFixed(5)}`),
      cell(minutesText(a), a.roads.slice(0, 6).join(', ')),
      cell(`From ${a.alternate.station}: ${way}.`, a.short ? `No legal road in. Homes are ${shortfall(a.short)} past the stopping point, by road.` : ''),
    );
    return tr;
  }));
  $('sheet-foot').textContent = `${source()} Planning estimate from public data, not checked by any fire department. The station named is the quickest on the map, not necessarily the one assigned. Confirm signs and routes before relying on this.`;
  $('sheet').hidden = false;
  $('card-print').focus();
}

function closeCard() {
  $('sheet').hidden = true;
  $('card-open').focus();
}

function options() {
  const groups = new Map<string, HTMLOptGroupElement>();
  const sorted = [...places].sort((a, b) => STATES[a.state].localeCompare(STATES[b.state]) || a.label.localeCompare(b.label));
  for (const p of sorted) {
    let group = groups.get(p.state);
    if (!group) {
      group = el('optgroup');
      group.label = STATES[p.state];
      groups.set(p.state, group);
    }
    const [cut, late] = p.results[spec.id] ?? [];
    const note = cut ? `: ${homes(cut)} cut off` : late ? `: ${homes(late)} slower` : cut === 0 ? ': nothing cut off' : '';
    group.append(new Option(`${p.label}, ${p.state}${note}`, p.fips));
  }
  $('county').replaceChildren(...groups.values());
  $<HTMLSelectElement>('county').value = fips;
}

function useTruck(t: TruckSpec) {
  spec = t;
  truck = truckFrom(t.tons, t.rear === 2);
  applyTheme(document.documentElement, t);
  $('pick-name').textContent = t.name;
  $('pick-tons').textContent = `${t.tons} tons`;
  $<HTMLImageElement>('pick-img').src = garage.thumb(t.id === 'own' ? TRUCKS[t.rear - 1] : t);
  options();
  refresh();
}

worker.onmessage = (e) => {
  const msg = e.data;
  if (msg.seq !== seq) return;
  if (msg.kind === 'fix') return showFixes(msg.result);
  found = msg.result;
  $('panel').classList.remove('busy');
  overview();
  pick('');
};

$('county').addEventListener('change', () => {
  fips = $<HTMLSelectElement>('county').value;
  refresh();
});
$('back').addEventListener('click', () => pick(''));
$('fix-open').addEventListener('click', () => worker.postMessage({ seq, county, truck, kind: 'fix' }));
$('pick').addEventListener('click', () => garage.open(spec.id === 'own' ? TRUCKS[spec.rear - 1] : spec));
$('own').addEventListener('submit', (e) => {
  e.preventDefault();
  const tons = Number($<HTMLInputElement>('own-tons').value);
  if (!(tons >= 2 && tons <= 80)) return;
  const rear = $<HTMLSelectElement>('own-axles').value === '3' ? 2 : 1;
  $<HTMLDialogElement>('garage').close();
  useTruck({ ...TRUCKS[rear - 1], id: 'own', name: 'Your truck', tons, rear });
});
$('card-open').addEventListener('click', openCard);
$('card-close').addEventListener('click', closeCard);
$('card-print').addEventListener('click', () => print());
addEventListener('keydown', (e) => {
  if (!$('sheet').hidden) {
    if (e.key === 'Escape') closeCard();
    return;
  }
  const target = e.target as HTMLElement;
  if ($<HTMLDialogElement>('garage').open || e.metaKey || e.ctrlKey || e.altKey || target.matches('select, input') || $('map').contains(target)) return;
  const areas = found?.areas ?? [];
  if (e.key === 'Escape') pick('');
  else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && areas.length) {
    const i = areas.findIndex((a) => a.id === picked);
    const next = e.key === 'ArrowRight' ? Math.min(areas.length - 1, i + 1) : Math.max(-1, i - 1);
    pick(next < 0 ? '' : areas[next].id);
  }
});

const garage = await createGarage(useTruck);
try {
  places = await (await fetch('./data/index.json')).json();
} catch {
  $('title').textContent = 'The county list did not load. Reload the page.';
  throw new Error('county list missing');
}
useTruck(spec);
// Which truck is going changes every answer, so ask that first. The map loads behind it.
garage.open(spec);

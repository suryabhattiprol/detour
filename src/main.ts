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
import { maxTons, type Fix, type Row, type Today, type View } from './report.ts';
import { WHAT_IF_TONS, type Scenario } from './scenario.ts';
import { TRUCKS, type TruckSpec } from './trucks.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const num = (n: number) => n.toLocaleString('en-US');
const homes = (n: number) => `${num(n)} ${n === 1 ? 'home' : 'homes'}`;
const COUNTIES: [string, string][] = [['55123', 'Vernon'], ['55005', 'Barron'], ['55121', 'Trempealeau'], ['55011', 'Buffalo']];
// The hypothetical on the third step. scripts/check.ts holds its numbers.
const WHAT_IF = { fips: '55011', id: 'B060033' };

let spec: TruckSpec = TRUCKS[0];
let truck: Truck = truckFrom(spec.tons, spec.rear === 2);
let step = 0;
let flipped = false;
let home = COUNTIES[0][0]; // county shown on the first two steps
let county: County;
let result: Scenario | null = null;
let report: Today | null = null;
let fixes: Fix[] | null = null;
let picked = ''; // bridge chosen in the list
let seq = 0;
const cache = new Map<string, Promise<County>>();

async function read(fips: string): Promise<County> {
  const res = await fetch(`./data/${fips}.json.gz`);
  if (!res.ok) throw new Error(`error ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Some hosts unpack .gz files on the way and some do not.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

function load(fips: string) {
  let got = cache.get(fips);
  if (!got) {
    got = read(fips);
    cache.set(fips, got);
    got.catch(() => cache.delete(fips));
  }
  return got;
}

const map = await createMap($('map'), (id) => {
  if (step !== 2 && rows().some((r) => r.id === id)) pick(id);
});

const find = (id: string) => county.bridges.find((b) => b.id === id)!;
const where = (b: Bridge) => `${bridgeName(b)} over ${title(b.under) || 'water'}`;
const satellite = (b: Bridge) => `https://www.google.com/maps/@?api=1&map_action=map&center=${b.lat},${b.lon}&zoom=18&basemap=satellite`;
const sign = (b: Bridge) => (b.posting === null ? '!' : b.posting.includes('CLOSED') ? '×' : String(maxTons(b, truck)));
const truckName = () => `${spec.name} truck (${spec.tons} tons)`;
const openTo = (tons: number) => (tons > 0 ? `Usual way open to trucks up to ${tons} tons` : 'Bridge closed to all trucks');
const rows = (): (Row | Fix)[] => (step === 0 ? report?.rows : fixes) ?? [];

function effect(r: Row): string {
  const slow = `up to ${Math.max(1, Math.round(r.worst))} more minutes`;
  if (r.cut && r.late) return `${homes(r.cut)} with no route, ${num(r.late)} more slower`;
  return r.cut ? `${homes(r.cut)} with no route` : `${homes(r.late)}, ${slow}`;
}

/** Loads the county and asks the worker for whatever this step shows. */
async function refresh() {
  const mine = ++seq;
  const fips = step === 2 ? WHAT_IF.fips : home;
  result = report = fixes = null;
  picked = '';
  $('bridges').replaceChildren();
  $('note').textContent = '';
  $('satellite').hidden = step !== 2;
  $('card-open').hidden = true;
  $('answer').setAttribute('aria-busy', 'true');
  if (step !== 2) $('number').textContent = '…';
  if (step !== 2) $('meaning').textContent = $('hardest').textContent = '';
  for (const el of $('counties').querySelectorAll('button')) el.setAttribute('aria-pressed', String(el.dataset.fips === home));
  let data: County;
  try {
    data = await load(fips);
  } catch (err) {
    if (mine !== seq) return;
    $('title').textContent = 'The county data did not load.';
    $('lead').textContent = `Reload the page to try again (${(err as Error).message}).`;
    return;
  }
  if (mine !== seq) return;
  if (county !== data) {
    county = data;
    map.setCounty(data);
    $('source').textContent = `Wisconsin’s restricted bridge list, retrieved ${data.retrieved}`;
  }
  heading();
  const ask = { seq: mine, county, truck };
  if (step === 0) worker.postMessage({ ...ask, kind: 'today' });
  else if (step === 1) worker.postMessage({ ...ask, kind: 'fix' });
  else worker.postMessage({ ...ask, kind: 'scenario', id: WHAT_IF.id });
}

function heading() {
  if (step === 0) {
    $('title').textContent = 'Where can’t the water truck get through?';
    $('lead').textContent = `${county.name} County homes the ${truckName()} cannot reach, or reaches 3+ minutes later, under today’s bridge limits.`;
  } else if (step === 1) {
    $('title').textContent = 'Which bridge should be repaired first?';
    $('lead').textContent = `${county.name} County, ${truckName()}. Each bridge repaired on its own, with every other limit still in place.`;
  } else {
    const b = find(WHAT_IF.id);
    $('title').textContent = `What if this bridge were posted at ${WHAT_IF_TONS} tons?`;
    $('lead').textContent = `${where(b)}, ${county.name} County. A hypothetical: nobody has proposed this limit.`;
    $('state-a').textContent = 'Today';
    $('state-b').textContent = `Posted at ${WHAT_IF_TONS} tons`;
    $<HTMLAnchorElement>('satellite').href = satellite(b);
  }
}

function row(r: Row | Fix): HTMLLIElement {
  const b = find(r.id);
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.id = r.id;
  const name = document.createElement('strong');
  name.textContent = where(b);
  const what = document.createElement('span');
  const why = document.createElement('small');
  if ('upTo' in r) {
    what.textContent = effect(r);
    what.className = r.cut ? 'bad' : 'warn';
    why.textContent = `${openTo(r.upTo)}.`;
  } else {
    what.textContent = r.reconnected ? `${homes(r.reconnected)} get a route back` : `${homes(r.fewerLate)} no longer 3+ minutes slower`;
    what.className = 'good';
    why.textContent = `Limit now: ${maxTons(b, truck) > 0 ? `${maxTons(b, truck)} tons` : 'closed'}.`;
  }
  button.append(name, what, why);
  button.addEventListener('click', () => pick(r.id === picked ? '' : r.id));
  item.append(button);
  return item;
}

/** One bridge from the list with its routes, or with no id the whole county. */
function pick(id: string) {
  picked = id;
  const all = rows(), chosen: View | undefined = all.find((r) => r.id === id);
  for (const el of $('bridges').querySelectorAll('button')) {
    el.setAttribute('aria-current', String(el.dataset.id === id));
    if (el.dataset.id === id) el.scrollIntoView({ block: 'nearest' });
  }
  $('satellite').hidden = !chosen;
  if (chosen) $<HTMLAnchorElement>('satellite').href = satellite(find(id));

  const delay = new Float32Array(county.homes.length / 5);
  const around: [number, number][] = [];
  for (const r of chosen ? [chosen] : all) {
    r.homes.forEach((h, i) => {
      delay[h] = r.delay[i];
      around.push([county.homes[h * 5 + 2] / 1e5, county.homes[h * 5 + 3] / 1e5]);
    });
  }
  map.show({
    delay,
    marks: all.map((r) => ({ bridge: find(r.id), badge: sign(find(r.id)) })),
    focus: chosen ? find(id) : null,
    usual: chosen?.usual ?? [],
    detour: chosen?.detour ?? [],
    home: chosen?.home ?? null,
    around,
    key: `${step} ${county.fips} ${spec.id} ${id}`,
  });
}

function showList() {
  const all = rows();
  document.querySelector('.panel')!.classList.add('ready');
  $('bridges').replaceChildren(...all.map(row));
  $('card-open').hidden = !(step === 0 && all.length);
  if (step === 0) {
    const r = report!;
    $('number').textContent = num(r.cut + r.late);
    $('number').classList.toggle('hot', r.cut + r.late > 0);
    $('meaning').textContent = r.cut + r.late
      ? [r.cut && `${num(r.cut)} with no route within the limits`, r.late && `${num(r.late)} reached 3 or more minutes later`].filter(Boolean).join(', ') + '.'
      : `No home here is cut off or 3 or more minutes slower for this truck.`;
    $('hardest').textContent = r.cut + r.late ? '' : 'Try a heavier truck or another county.';
    $('note').textContent = r.late ? `Across assumed driving speeds, the slower count runs from ${num(r.range[0])} to ${num(r.range[1])}.` : '';
    $('answer').setAttribute('aria-busy', 'false');
  } else {
    $('note').textContent = all.length
      ? 'Ordered by homes reconnected, then homes no longer late. Repair costs are not considered.'
      : `No single repair here would give any home its route or 3 minutes back for this truck.`;
  }
  pick('');
}

/** The third step: whichever of the two states is switched on. */
function draw() {
  $('state-a').setAttribute('aria-pressed', String(!flipped));
  $('state-b').setAttribute('aria-pressed', String(flipped));
  if (step !== 2 || !result) return;
  const r = result, b = find(WHAT_IF.id);
  document.querySelector('.panel')!.classList.add('ready');

  const slower = flipped ? r.lateB - r.lateA : 0;
  const cut = flipped ? r.cutB - r.cutA : 0;
  const onlyCut = slower === 0 && cut > 0;
  $('number').textContent = num(onlyCut ? cut : slower);
  $('number').classList.toggle('hot', slower > 0 || cut > 0);
  $('meaning').textContent = onlyCut
    ? `${cut === 1 ? 'home is' : 'homes are'} left with no route for the ${spec.name} truck.`
    : `more homes 3 or more minutes slower to reach.${cut ? ` ${homes(cut)} more with no route.` : ''}`;

  const w = r.worst;
  let hardest = '';
  if (r.overToday) hardest = `The ${spec.name} truck is already too heavy for this bridge today, so a new sign changes nothing for it.`;
  else if (!w) hardest = flipped ? `The ${spec.name} truck has another way just as quick.` : '';
  else if (flipped) {
    hardest = isFinite(w.after)
      ? `Home with the largest added delay: ${w.before.toFixed(1)} minutes becomes ${w.after.toFixed(1)}.`
      : `The hardest hit home was ${w.before.toFixed(1)} minutes away. Now the truck cannot reach it.`;
  } else hardest = `Today, that truck reaches the home shown in ${w.before.toFixed(1)} minutes.`;
  $('hardest').textContent = hardest;
  $('note').textContent = slower > 0 ? `${num(r.range[0])} to ${num(r.range[1])} homes across assumed driving speeds.` : '';

  // Dots are only the homes the switch changes, so they match the number.
  const changed = r.delayB.map((d, h) => {
    const was = r.delayA[h];
    if (!flipped || was === Infinity) return 0;
    return (d >= 3 && was < 3) || (d >= 1 && was < 1) ? d : 0;
  });
  const around: [number, number][] = [];
  r.delayB.forEach((d, h) => {
    if (d >= 3 && r.delayA[h] < 3) around.push([county.homes[h * 5 + 2] / 1e5, county.homes[h * 5 + 3] / 1e5]);
  });

  map.show({
    delay: changed,
    marks: [{ bridge: b, badge: flipped ? String(WHAT_IF_TONS) : '' }],
    focus: b,
    usual: w?.routeA ?? [],
    detour: flipped && w ? w.routeB : [],
    home: w?.home ?? null,
    // Frame every home the switch can change, so flipping does not move the map.
    around: w ? [...around, ...w.routeB.map((e): [number, number] => [county.nodes[county.u[e] * 2] / 1e5, county.nodes[county.u[e] * 2 + 1] / 1e5])] : around,
    key: `2 ${spec.id}`,
  });
  $('answer').setAttribute('aria-busy', 'false');
}

function flip(to = !flipped) {
  flipped = to;
  draw();
}

/** A page for the station wall: what the list says, with where the homes are. */
function openCard() {
  if (!report) return;
  $('sheet-title').textContent = `Water truck run card: ${county.name} County, Wisconsin`;
  $('sheet-sub').textContent = `${spec.name} truck, ${spec.tons} tons loaded. Homes it cannot reach, or reaches 3 or more minutes later, under the state’s listed limits.`;
  const cell = (text: string, small = '') => {
    const td = document.createElement('td');
    td.textContent = text;
    if (small) {
      const s = document.createElement('small');
      s.textContent = small;
      td.append(s);
    }
    return td;
  };
  $('sheet-rows').replaceChildren(...report.rows.map((r) => {
    const b = find(r.id);
    const tr = document.createElement('tr');
    tr.append(
      cell(where(b), `${b.lat.toFixed(5)}, ${b.lon.toFixed(5)}`),
      cell(effect(r), r.station),
      cell(r.upTo > 0 ? `${r.upTo} tons` : 'Closed'),
      cell(r.roads.slice(0, 6).join(', ') || 'Unnamed roads', r.roads.length > 6 ? `and ${r.roads.length - 6} more` : ''),
    );
    return tr;
  }));
  $('sheet-foot').textContent = `Planning estimate from public data (bridge list retrieved ${county.retrieved}), not checked by any fire department. Station named is the quickest on the map with no limits, not necessarily the one assigned. Confirm signs and routes before relying on this.`;
  $('sheet').hidden = false;
  $('card-print').focus();
}

function closeCard() {
  $('sheet').hidden = true;
  $('card-open').focus();
}

function go(to: number) {
  step = Math.max(0, Math.min(2, to));
  flipped = false;
  for (const el of $('steps').querySelectorAll('button')) el.setAttribute('aria-current', String(Number(el.dataset.step) === step));
  $<HTMLButtonElement>('prev').disabled = step === 0;
  $<HTMLButtonElement>('next').disabled = step === 2;
  document.querySelector<HTMLElement>('.panel')!.dataset.step = String(step);
  $('counties').hidden = step === 2;
  $('flip').hidden = step !== 2;
  $('answer').hidden = step === 1;
  refresh();
}

worker.onmessage = (e) => {
  const msg = e.data;
  if (msg.seq !== seq) return;
  if (msg.kind === 'scenario') {
    result = msg.result;
    draw();
  } else {
    if (msg.kind === 'today') report = msg.result;
    else fixes = msg.result;
    showList();
  }
};

function useTruck(t: TruckSpec) {
  spec = t;
  truck = truckFrom(t.tons, t.rear === 2);
  applyTheme(document.documentElement, t);
  $('pick-name').textContent = t.name;
  $('pick-tons').textContent = `${t.tons} tons`;
  $<HTMLImageElement>('pick-img').src = garage.thumb(t);
  const was = flipped;
  go(step);
  flipped = was;
}

for (const [fips, name] of COUNTIES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.fips = fips;
  button.textContent = name;
  button.addEventListener('click', () => {
    home = fips;
    refresh();
  });
  $('counties').append(button);
}
$('state-a').addEventListener('click', () => flip(false));
$('state-b').addEventListener('click', () => flip(true));
for (const el of $('steps').querySelectorAll('button')) el.addEventListener('click', () => go(Number(el.dataset.step)));
$('prev').addEventListener('click', () => go(step - 1));
$('next').addEventListener('click', () => go(step + 1));
$('pick').addEventListener('click', () => garage.open(spec));
$('card-open').addEventListener('click', openCard);
$('card-close').addEventListener('click', closeCard);
$('card-print').addEventListener('click', () => print());
addEventListener('keydown', (e) => {
  if (!$('sheet').hidden) {
    if (e.key === 'Escape') closeCard();
    return;
  }
  if ($<HTMLDialogElement>('garage').open || e.metaKey || e.ctrlKey || e.altKey) return;
  const onMap = $('map').contains(document.activeElement);
  if (onMap) return;
  if (e.key === 'ArrowRight') go(step + 1);
  else if (e.key === 'ArrowLeft') go(step - 1);
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && step !== 2 && rows().length) {
    e.preventDefault();
    const all = rows(), i = all.findIndex((r) => r.id === picked);
    const next = e.key === 'ArrowDown' ? Math.min(all.length - 1, i + 1) : Math.max(-1, i - 1);
    pick(next < 0 ? '' : all[next].id);
  } else if (e.key === ' ' && step === 2 && !(document.activeElement instanceof HTMLButtonElement)) {
    e.preventDefault();
    flip();
  }
});

const garage = await createGarage(useTruck);
useTruck(spec);

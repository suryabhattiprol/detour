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
import { WHAT_IF_TONS, type Ranked, type Scenario, type Variant } from './scenario.ts';
import { TRUCKS, type TruckSpec } from './trucks.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const num = (n: number) => n.toLocaleString('en-US');
const homes = (n: number) => `${num(n)} ${n === 1 ? 'home' : 'homes'}`;
const COUNTIES: [string, string][] = [['55011', 'Buffalo'], ['55005', 'Barron'], ['55121', 'Trempealeau'], ['55123', 'Vernon']];

type Choice = { fips: string; id: string; variant: Variant };
// The two bridges the walkthrough opens on. scripts/check.ts holds their numbers.
const WHAT_IF: Choice = { fips: '55011', id: 'B060033', variant: 'whatif' };
const REAL: Choice = { fips: '55005', id: 'P030927', variant: 'posted' };

let spec: TruckSpec = TRUCKS[0];
let truck: Truck = truckFrom(spec.tons, spec.rear === 2);
let step = 0;
let flipped = false;
let choice: Choice = WHAT_IF;
let county: County;
let result: Scenario | null = null;
let rankCounty = '55011';
let ranked: Ranked[] = [];
let seq = 0;
let rankSeq = 0;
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
  if (step === 2) pickBridge(id);
});

const find = (id: string) => county.bridges.find((b) => b.id === id)!;
const where = (b: Bridge) => `${bridgeName(b)} over ${title(b.under) || 'water'}`;
const limits = (b: Bridge) => (b.posting === null
  ? `an emergency-vehicle limit of ${b.single} tons on a single axle, ${b.tandem} tandem, ${b.gross} in all`
  : `a posted limit of ${b.posting.match(/\d+/g)?.pop()} tons`);
const satellite = (b: Bridge) => `https://www.google.com/maps/@?api=1&map_action=map&center=${b.lat},${b.lon}&zoom=18&basemap=satellite`;

/** Loads a county and asks for the two states of one bridge. */
async function show(next: Choice) {
  choice = next;
  const mine = ++seq;
  result = null;
  $('answer').setAttribute('aria-busy', 'true');
  let data: County;
  try {
    data = await load(next.fips);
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
  worker.postMessage({ kind: 'scenario', seq: mine, county, truck, id: next.id, variant: next.variant });
}

function words() {
  const b = find(choice.id);
  const what = choice.variant === 'whatif';
  const posted = b.posting?.match(/\d+/g)?.pop();
  const place = `${county.name} County, Wisconsin`;
  if (step === 0) {
    $('title').textContent = `What if this bridge were posted at ${WHAT_IF_TONS} tons?`;
    $('lead').textContent = `${where(b)}, ${place}. It has ${limits(b)}.`;
  } else if (step === 1) {
    $('title').textContent = `This one is already posted at ${posted} tons.`;
    $('lead').textContent = `${where(b)}, ${place}. Switch the sign on to see what it costs.`;
  } else {
    $('title').textContent = 'Which bridge would hurt most?';
    $('lead').textContent = `Each bridge below, posted at ${WHAT_IF_TONS} tons, one at a time. Homes with no route rank first.`;
  }
  $('state-a').textContent = what ? 'Today' : 'Without the sign';
  $('state-b').textContent = what ? `Posted at ${WHAT_IF_TONS} tons` : `Posted at ${posted} tons`;
  $<HTMLAnchorElement>('satellite').href = satellite(b);
}

/** Draws whichever of the two states is switched on. */
function draw() {
  $('state-a').setAttribute('aria-pressed', String(!flipped));
  $('state-b').setAttribute('aria-pressed', String(flipped));
  if (!result) return;
  const r = result, b = find(choice.id);
  words();
  document.querySelector('.panel')!.classList.add('ready');

  const what = choice.variant === 'whatif';
  const slower = flipped ? r.lateB - r.lateA : 0;
  const cut = flipped ? r.cutB - r.cutA : 0;
  const onlyCut = flipped && slower === 0 && cut > 0;
  $('number').textContent = num(onlyCut ? cut : slower);
  $('number').classList.toggle('hot', slower > 0 || cut > 0);
  $('meaning').textContent = onlyCut
    ? `${cut === 1 ? 'home is' : 'homes are'} left with no route for the ${spec.name} truck.`
    : `${what ? 'more homes' : 'homes'} 3 or more minutes slower to reach${what ? '' : ' because of this sign'}.${cut ? ` ${homes(cut)} more with no route.` : ''}`;

  const w = r.worst;
  let hardest = '';
  if (r.overToday && what) hardest = `The ${spec.name} truck is already too heavy for this bridge today, so a new sign changes nothing for it.`;
  else if (!w) hardest = flipped ? `The ${spec.name} truck has another way just as quick.` : '';
  else if (flipped) {
    hardest = isFinite(w.after)
      ? `Home with the largest added delay: ${w.before.toFixed(1)} minutes becomes ${w.after.toFixed(1)}.`
      : `The hardest hit home was ${w.before.toFixed(1)} minutes away. Now the truck cannot reach it.`;
  } else hardest = `${what ? 'Today' : 'Without the sign'}, that truck reaches the home shown in ${w.before.toFixed(1)} minutes.`;
  $('hardest').textContent = hardest;

  const notes: string[] = [];
  if (slower > 0) notes.push(`${num(r.range[0])} to ${num(r.range[1])} homes across assumed driving speeds.`);
  if (what) notes.push('Hypothetical: nobody has proposed this limit for this bridge.');
  $('note').textContent = notes.join(' ');

  // Dots are only the homes the switch changes, so they match the number.
  const changed = r.delayB.map((d, h) => {
    const was = r.delayA[h];
    if (!flipped || was === Infinity) return 0;
    return (d >= 3 && was < 3) || (d >= 1 && was < 1) ? d : 0;
  });

  // Frame every home the switch can change, so flipping does not move the map.
  const around: [number, number][] = [];
  r.delayB.forEach((d, h) => {
    if (d >= 3 && r.delayA[h] < 3) around.push([county.homes[h * 5 + 2] / 1e5, county.homes[h * 5 + 3] / 1e5]);
  });

  map.show({
    around,
    delay: changed,
    bridge: b,
    badge: flipped ? (what ? String(WHAT_IF_TONS) : b.posting!.match(/\d+/g)!.pop()!) : '',
    usual: w?.routeA ?? [],
    detour: flipped && w ? w.routeB : [],
    home: w?.home ?? null,
    frame: [...(w?.routeA ?? []), ...(w?.routeB ?? [])],
  });
  $('answer').setAttribute('aria-busy', 'false');
}

function flip(to = !flipped) {
  flipped = to;
  draw();
}

function pickBridge(id: string) {
  flipped = true;
  const b = county.bridges.find((x) => x.id === id);
  if (!b) return;
  for (const el of $('bridges').querySelectorAll('button')) el.setAttribute('aria-current', String(el.dataset.id === id));
  show({ fips: county.fips, id, variant: 'whatif' });
}

async function askRank() {
  const mine = ++rankSeq;
  ranked = [];
  $('bridges').replaceChildren();
  $('rank-note').textContent = 'Comparing bridges…';
  for (const el of $('counties').querySelectorAll('button')) el.setAttribute('aria-pressed', String(el.dataset.fips === rankCounty));
  let data: County;
  try {
    data = await load(rankCounty);
  } catch {
    if (mine === rankSeq) $('rank-note').textContent = 'That county did not load. Try it again.';
    return;
  }
  if (mine === rankSeq) worker.postMessage({ kind: 'rank', seq: mine, county: data, truck });
}

async function list() {
  const data = await load(rankCounty);
  $('rank-note').textContent = ranked.length
    ? `Only bridges on the state’s restricted list are compared. ${num(ranked.length)} of them would change something.`
    : `No single bridge here would change anything for the ${spec.name} truck.`;
  $('bridges').replaceChildren(...ranked.slice(0, 5).map((r) => {
    const b = data.bridges.find((x) => x.id === r.id)!;
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.id = b.id;
    const name = document.createElement('strong');
    name.textContent = bridgeName(b);
    const effect = document.createElement('span');
    effect.textContent = r.cut ? `${homes(r.cut)} with no route` : `${homes(r.late)} slower`;
    effect.className = r.cut ? 'bad' : 'warn';
    button.append(name, effect);
    button.addEventListener('click', async () => {
      county = await load(rankCounty);
      map.setCounty(county);
      pickBridge(b.id);
    });
    item.append(button);
    return item;
  }));
  const first = $('bridges').querySelector('button');
  if (step === 2 && first) first.click();
}

function go(to: number) {
  step = Math.max(0, Math.min(2, to));
  flipped = false;
  for (const el of $('steps').querySelectorAll('button')) el.setAttribute('aria-current', String(Number(el.dataset.step) === step));
  $<HTMLButtonElement>('prev').disabled = step === 0;
  $<HTMLButtonElement>('next').disabled = step === 2;
  $('ranking').hidden = step !== 2;
  if (step === 2) askRank();
  else {
    rankSeq++;
    show(step === 0 ? WHAT_IF : REAL);
  }
}

worker.onmessage = (e) => {
  const msg = e.data;
  if (msg.kind === 'scenario' && msg.seq === seq) {
    result = msg.result;
    draw();
  } else if (msg.kind === 'rank' && msg.seq === rankSeq) {
    ranked = msg.result;
    list();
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
    rankCounty = fips;
    askRank();
  });
  $('counties').append(button);
}
$('state-a').addEventListener('click', () => flip(false));
$('state-b').addEventListener('click', () => flip(true));
for (const el of $('steps').querySelectorAll('button')) el.addEventListener('click', () => go(Number(el.dataset.step)));
$('prev').addEventListener('click', () => go(step - 1));
$('next').addEventListener('click', () => go(step + 1));
$('pick').addEventListener('click', () => garage.open(spec));
addEventListener('keydown', (e) => {
  if ($<HTMLDialogElement>('garage').open || e.metaKey || e.ctrlKey || e.altKey) return;
  const onMap = $('map').contains(document.activeElement);
  if (!onMap && e.key === 'ArrowRight') go(step + 1);
  else if (!onMap && e.key === 'ArrowLeft') go(step - 1);
  else if (e.key === ' ' && !(document.activeElement instanceof HTMLButtonElement)) {
    e.preventDefault();
    flip();
  }
});

const garage = await createGarage(useTruck);
useTruck(spec);

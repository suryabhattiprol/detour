// The truck selection screen.
import { createStage } from './truck3d.ts';
import { TRUCKS, type TruckSpec } from './trucks.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function applyTheme(el: HTMLElement, t: TruckSpec) {
  for (const [k, v] of Object.entries(t.theme)) el.style.setProperty(`--${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, v);
}

export async function createGarage(onUse: (t: TruckSpec) => void) {
  await document.fonts.load("700 40px 'Barlow Condensed'").catch(() => {});
  const dialog = $<HTMLDialogElement>('garage');
  let stage: ReturnType<typeof createStage> | null = null;
  const thumbs = new Map<string, string>();
  try {
    stage = createStage($<HTMLCanvasElement>('stage'));
    for (const t of TRUCKS) thumbs.set(t.id, stage.snapshot(t));
  } catch {
    stage = null;
    $('stage-fail').hidden = false;
  }
  let shown = TRUCKS[0];

  const strip = $('strip');
  const tabs = TRUCKS.map((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    applyTheme(b, t);
    const img = document.createElement('img');
    img.alt = '';
    if (thumbs.has(t.id)) img.src = thumbs.get(t.id)!;
    const name = document.createElement('strong');
    name.textContent = t.name;
    const tons = document.createElement('span');
    tons.textContent = `${t.tons} tons`;
    b.append(img, name, tons);
    b.addEventListener('click', () => show(t));
    strip.append(b);
    return b;
  });

  function show(t: TruckSpec) {
    shown = t;
    applyTheme(dialog, t);
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(TRUCKS[i] === t)));
    tabs[TRUCKS.indexOf(t)].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('g-name').textContent = t.name;
    $('g-town').textContent = t.town;
    $('g-tons').textContent = String(t.tons);
    $('g-axles').textContent = String(t.rear + 1);
    $<HTMLAnchorElement>('g-source').href = t.source ?? '';
    stage?.show(t);
  }

  const step = (by: number) => show(TRUCKS[(TRUCKS.indexOf(shown) + by + TRUCKS.length) % TRUCKS.length]);
  $('g-prev').addEventListener('click', () => step(-1));
  $('g-next').addEventListener('click', () => step(1));
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });
  $('g-use').addEventListener('click', () => {
    dialog.close();
    onUse(shown);
  });
  $('g-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => stage?.stop());

  return {
    thumb: (t: TruckSpec) => thumbs.get(t.id) ?? '',
    open(t: TruckSpec) {
      dialog.showModal();
      show(t);
      stage?.start();
      $('g-use').focus();
    },
  };
}

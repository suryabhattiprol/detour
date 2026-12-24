import { Map as MapGL, NavigationControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type * as GeoJSON from 'geojson';
import type { County } from './engine.ts';

setWorkerUrl(workerUrl);

type FC = GeoJSON.FeatureCollection;
type Point = [number, number];
const fc = (features: GeoJSON.Feature[] = []): FC => ({ type: 'FeatureCollection', features });
const feature = (geometry: GeoJSON.Geometry, properties: Record<string, unknown> = {}): GeoJSON.Feature =>
  ({ type: 'Feature', geometry, properties });
const point = (at: Point, properties?: Record<string, unknown>) => feature({ type: 'Point', coordinates: at }, properties);
const line = (pts: Point[], properties?: Record<string, unknown>) =>
  (pts.length > 1 ? [feature({ type: 'LineString', coordinates: pts }, properties)] : []);

export function lineOf(c: County, e: number): Point[] {
  const d = c.geom[e], out: Point[] = [];
  let x = 0, y = 0;
  for (let i = 0; i < d.length; i += 2) {
    x += d[i];
    y += d[i + 1];
    out.push([x / 1e5, y / 1e5]);
  }
  return out;
}

/** Hexagons covering the ground around these homes. Each hexagon appears once, so the shading never stacks. */
function hexes(homes: Point[]): Point[][][] {
  if (!homes.length) return [];
  const size = 90, reach = 190; // metres: hexagon radius, and how far shading extends from a home
  const k = 111320 * Math.cos((homes[0][1] * Math.PI) / 180), m = 110540;
  const w = Math.sqrt(3) * size, h = 1.5 * size;
  const cells = new Map<string, Point>();
  for (const [lon, lat] of homes) {
    const x = lon * k, y = lat * m;
    for (let row = Math.floor((y - reach) / h); row <= Math.ceil((y + reach) / h); row++) {
      const shift = row & 1 ? w / 2 : 0;
      for (let col = Math.floor((x - reach - shift) / w); col <= Math.ceil((x + reach - shift) / w); col++) {
        const cx = col * w + shift, cy = row * h;
        if (Math.hypot(cx - x, cy - y) <= reach) cells.set(`${row},${col}`, [cx, cy]);
      }
    }
  }
  return [...cells.values()].map(([cx, cy]) => [Array.from({ length: 7 }, (_, i): Point => {
    const a = (Math.PI / 180) * (60 * i - 90);
    return [(cx + size * Math.cos(a)) / k, (cy + size * Math.sin(a)) / m];
  })]);
}

// Marker pictures, drawn once at twice the size for sharp screens.
function picture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  draw(ctx);
  return ctx.getImageData(0, 0, w * 2, h * 2);
}

const badge = (text: string) => picture(36, 36, (ctx) => {
  ctx.shadowColor = 'rgba(0,0,0,.28)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.beginPath();
  ctx.arc(18, 18, 14, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#d02a20';
  ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.font = `700 ${text.length > 2 ? 11 : 13}px 'Inter Variable', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 18, 18.5);
});

const stationPicture = () => picture(22, 22, (ctx) => {
  ctx.beginPath();
  ctx.roundRect(2, 2, 18, 18, 6);
  ctx.fillStyle = '#17181c';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillRect(9.5, 6, 3, 10);
  ctx.fillRect(6, 9.5, 10, 3);
});

export type AreaMark = { id: string; homes: Point[]; cut: boolean; at: Point; badge: string; label: string };
export type Chosen = { id: string; usual: number[]; alternate: number[] };

export async function createMap(container: HTMLElement, onArea: (id: string) => void) {
  const map = new MapGL({
    container,
    style: 'https://tiles.openfreemap.org/styles/positron',
    center: [-97, 38.5],
    zoom: 3.6,
    attributionControl: { compact: true },
  });
  map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
  // If the background map service is down, fall back to a plain sheet so the results still show.
  await new Promise<void>((done) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(giveUp);
      done();
    };
    const giveUp = setTimeout(() => {
      // Replace the slow style instead of waiting for it to finish.
      map.once('styledata', finish);
      map.setStyle({ version: 8, sources: {}, layers: [{ id: 'land', type: 'background', paint: { 'background-color': '#f3f3f1' } }] }, { diff: false, transformStyle: undefined });
    }, 12000);
    // The style is enough to draw our layers on; waiting for every tile held the whole page back.
    map.once('style.load', finish);
  });
  const font = ['Noto Sans Bold'];
  const hasText = Boolean(map.getStyle().glyphs);

  for (const id of ['border', 'areas', 'spots', 'usual', 'alternate', 'homes', 'bridges', 'stations', 'truck']) {
    map.addSource(id, { type: 'geojson', data: fc() });
  }
  map.addImage('station', stationPicture(), { pixelRatio: 2 });
  const shade: any = ['case', ['get', 'cut'], '#b3140c', '#ee8a1c'];
  const round = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
  map.addLayer({ id: 'county-fill', type: 'fill', source: 'border', paint: { 'fill-color': '#3b6fd8', 'fill-opacity': 0.035 } });
  map.addLayer({ id: 'border', type: 'line', source: 'border', paint: { 'line-color': '#3c4048', 'line-width': 1.6, 'line-opacity': 0.55 } });
  map.addLayer({ id: 'areas', type: 'fill', source: 'areas', paint: { 'fill-color': shade, 'fill-opacity': 0.34, 'fill-antialias': false } });
  // Seen from far off the shading is a few pixels, so each area also gets a soft disc.
  map.addLayer({ id: 'spots', type: 'circle', source: 'spots', maxzoom: 12, paint: { 'circle-color': shade, 'circle-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.3, 12, 0], 'circle-radius': 24 } });
  map.addLayer({ id: 'usual-case', type: 'line', source: 'usual', layout: round, paint: { 'line-color': '#fff', 'line-width': 7 } });
  map.addLayer({ id: 'usual', type: 'line', source: 'usual', layout: { 'line-join': 'round' }, paint: { 'line-color': '#d02a20', 'line-width': 3.5, 'line-dasharray': [1.4, 1.2] } });
  map.addLayer({ id: 'alternate-case', type: 'line', source: 'alternate', layout: round, paint: { 'line-color': '#fff', 'line-width': 9 } });
  map.addLayer({ id: 'alternate', type: 'line', source: 'alternate', layout: round, paint: { 'line-color': '#2f6fed', 'line-width': 5 } });
  map.addLayer({ id: 'homes', minzoom: 11.5, type: 'circle', source: 'homes', paint: { 'circle-color': ['case', ['get', 'cut'], '#7a0f0a', '#b9620a'], 'circle-radius': 3.5, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } });
  // Further out, stations are only small grey dots so they do not compete with the results.
  map.addLayer({ id: 'station-dots', type: 'circle', source: 'stations', minzoom: 7.5, maxzoom: 11, paint: { 'circle-color': '#5d636e', 'circle-radius': 2.6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } });
  map.addLayer({
    id: 'stations', type: 'symbol', source: 'stations', minzoom: 11,
    layout: {
      'icon-image': 'station', 'icon-allow-overlap': true,
      ...(hasText && { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 11.5, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }),
    },
    paint: hasText ? { 'text-halo-color': '#fff', 'text-halo-width': 1.6, 'text-color': '#17181c' } : {},
  });
  map.addLayer({
    id: 'bridges', type: 'symbol', source: 'bridges',
    layout: {
      'icon-image': ['get', 'icon'], 'symbol-sort-key': ['get', 'order'], 'icon-padding': 0,
      ...(hasText && { 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 12, 'text-offset': [0, 1.6], 'text-anchor': 'top', 'text-optional': true }),
    },
    paint: hasText ? { 'text-halo-color': '#fff', 'text-halo-width': 1.8, 'text-color': '#17181c' } : {},
  });
  map.addLayer({ id: 'truck', type: 'circle', source: 'truck', paint: { 'circle-color': '#17181c', 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });

  const set = (id: string, data: FC) => (map.getSource(id) as GeoJSONSource).setData(data);
  let county: County;
  for (const layer of ['bridges', 'areas', 'spots']) {
    map.on('click', layer, (e) => onArea(e.features![0].properties.id));
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }

  // Keep the subject clear of the panels floating over the map.
  const padding = () => (innerWidth > 760
    ? { top: 130, bottom: 90, left: 440, right: 70 }
    : { top: 30, bottom: 30, left: 30, right: 30 });

  // A route as one line from the station outward, so it can be drawn as a drive.
  function path(edges: number[]): Point[] {
    const parts = [...edges].reverse().map((e) => lineOf(county, e));
    const near = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const out: Point[] = [];
    parts.forEach((part, i) => {
      let part2 = part;
      const next = parts[i + 1];
      const from = out[out.length - 1];
      if (from) {
        if (near(part[part.length - 1], from) < near(part[0], from)) part2 = [...part].reverse();
      } else if (next) {
        const gap = (p: Point) => Math.min(near(p, next[0]), near(p, next[next.length - 1]));
        if (gap(part[0]) < gap(part[part.length - 1])) part2 = [...part].reverse();
      }
      out.push(...part2);
    });
    return out;
  }

  let frame = 0;

  /** Drives the truck down the way it may go. */
  function drive(route: Point[]) {
    cancelAnimationFrame(frame);
    const lengths = [0];
    for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]));
    const total = lengths[lengths.length - 1];
    const draw = (t: number) => {
      let n = 1;
      while (n < route.length && lengths[n] <= total * t) n++;
      set('alternate', fc(line(route.slice(0, n))));
      set('truck', fc(route.length ? [point(route[n - 1])] : []));
    };
    // Animation frames stop in hidden tabs, so those get the finished picture at once.
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(1);
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 1800);
      draw(t);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  return {
    setCounty(c: County) {
      county = c;
      cancelAnimationFrame(frame);
      map.resize();
      set('border', fc(c.border.map((r) => feature({ type: 'Polygon', coordinates: [r] }))));
      for (const id of ['areas', 'spots', 'usual', 'alternate', 'homes', 'bridges', 'truck']) set(id, fc());
      set('stations', fc(c.stations.map((s) => point([c.nodes[s.node * 2] / 1e5, c.nodes[s.node * 2 + 1] / 1e5], {
        name: s.name.replace(/\s*(Area |Volunteer |Community )?(Fire|EMS)\b.*$/i, '') || s.name,
      }))));
      const all = c.border.flat() as Point[];
      fit(all, 14);
    },
    /** Every unreachable area, and if one is chosen, the usual and the alternate way to it. */
    show(areas: AreaMark[], chosen: Chosen | null) {
      set('areas', fc(areas.map((a) => feature({ type: 'MultiPolygon', coordinates: hexes(a.homes) }, { id: a.id, cut: a.cut }))));
      set('spots', fc(chosen ? [] : areas.map((a) => point(a.at, { id: a.id, cut: a.cut }))));
      set('homes', fc(areas.flatMap((a) => a.homes.map((h) => point(h, { cut: a.cut })))));
      set('bridges', fc(areas.map((a) => {
        const icon = `badge-${a.badge}`;
        if (!map.hasImage(icon)) map.addImage(icon, badge(a.badge), { pixelRatio: 2 });
        return point(a.at, { id: a.id, icon, label: a.label, order: a.id === chosen?.id ? 0 : 1 });
      })));
      const usual = chosen ? path(chosen.usual) : [], alternate = chosen ? path(chosen.alternate) : [];
      set('usual', fc(line(usual)));
      drive(alternate);
      const mine = areas.find((a) => a.id === chosen?.id);
      if (mine) fit([...usual, ...alternate, ...mine.homes, mine.at], 15);
      else if (areas.length) fit(areas.flatMap((a) => a.homes), 12);
    },
  };

  function fit(pts: Point[], maxZoom: number) {
    let [w, s, e, n] = [180, 90, -180, -90];
    for (const [x, y] of pts) {
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    }
    map.fitBounds([[w - 0.004, s - 0.004], [e + 0.004, n + 0.004]], { padding: padding(), maxZoom, duration: 1100 });
  }
}

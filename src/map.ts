import { Map as MapGL, NavigationControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type * as GeoJSON from 'geojson';
import type { Bridge, County } from './engine.ts';

setWorkerUrl(workerUrl);


type FC = GeoJSON.FeatureCollection;
const fc = (features: GeoJSON.Feature[] = []): FC => ({ type: 'FeatureCollection', features });
const feature = (geometry: GeoJSON.Geometry, properties: Record<string, unknown> = {}): GeoJSON.Feature =>
  ({ type: 'Feature', geometry, properties });
const point = (lon: number, lat: number, properties?: Record<string, unknown>) =>
  feature({ type: 'Point', coordinates: [lon, lat] }, properties);

export function lineOf(c: County, e: number): [number, number][] {
  const d = c.geom[e], out: [number, number][] = [];
  let x = 0, y = 0;
  for (let i = 0; i < d.length; i += 2) {
    x += d[i];
    y += d[i + 1];
    out.push([x / 1e5, y / 1e5]);
  }
  return out;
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

export async function createMap(container: HTMLElement, onBridge: (id: string) => void) {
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

  for (const id of ['border', 'before', 'after', 'homes', 'bridges', 'focus', 'stations', 'truck']) {
    map.addSource(id, { type: 'geojson', data: fc() });
  }
  map.addImage('station', stationPicture(), { pixelRatio: 2 });
  map.addLayer({ id: 'county-fill', type: 'fill', source: 'border', paint: { 'fill-color': '#3b6fd8', 'fill-opacity': 0.035 } });
  map.addLayer({ id: 'border', type: 'line', source: 'border', paint: { 'line-color': '#3c4048', 'line-width': 1.6, 'line-opacity': 0.55 } });
  map.addLayer({ id: 'before-case', type: 'line', source: 'before', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9 } });
  map.addLayer({ id: 'before', type: 'line', source: 'before', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2f6fed', 'line-width': 5 } });
  map.addLayer({ id: 'after', type: 'line', source: 'after', layout: { 'line-join': 'round' }, paint: { 'line-color': '#17181c', 'line-width': 3.5, 'line-dasharray': [1.6, 1.2] } });
  const size = (k: number): any => ['*', k, ['+', 1, ['*', 0.22, ['sqrt', ['get', 'units']]]]];
  const colour: any = ['match', ['get', 'kind'], 'cut', '#7a0f0a', 'slow', '#d02a20', '#ee8a1c'];
  map.addLayer({ id: 'bridge-dots', type: 'circle', source: 'bridges', minzoom: 7, paint: { 'circle-color': '#fff', 'circle-stroke-color': '#d02a20', 'circle-stroke-width': 2, 'circle-radius': 3.5 } });
  map.addLayer({ id: 'focus', type: 'circle', source: 'focus', paint: { 'circle-color': '#2f6fed', 'circle-opacity': 0.14, 'circle-stroke-color': '#2f6fed', 'circle-stroke-width': 2, 'circle-radius': 28 } });
  // Further out, stations are only small grey dots so they do not compete with the results.
  map.addLayer({ id: 'station-dots', type: 'circle', source: 'stations', minzoom: 7.5, maxzoom: 11, paint: { 'circle-color': '#5d636e', 'circle-radius': 2.6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } });
  map.addLayer({
    id: 'stations', type: 'symbol', source: 'stations', minzoom: 11,
    layout: {
      'icon-image': 'station', 'icon-allow-overlap': true,
      'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 13, 1],
      ...(hasText && { 'text-field': ['step', ['zoom'], '', 11.5, ['get', 'name']], 'text-font': font, 'text-size': 11.5, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }),
    },
    paint: hasText ? { 'text-halo-color': '#fff', 'text-halo-width': 1.6, 'text-color': '#17181c' } : {},
  });
  map.addLayer({
    id: 'homes-halo', minzoom: 7, type: 'circle', source: 'homes', filter: ['!=', ['get', 'kind'], 'late'],
    paint: { 'circle-color': '#d02a20', 'circle-opacity': 0.22, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, size(8), 14, size(12)] },
  });
  map.addLayer({
    id: 'homes', minzoom: 7, type: 'circle', source: 'homes',
    paint: {
      'circle-color': colour, 'circle-stroke-color': '#fff',
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 8, 0, 12, 1],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, size(2.6), 14, size(5)],
    },
  });
  map.addLayer({
    id: 'bridges', type: 'symbol', source: 'bridges', minzoom: 7,
    layout: { 'icon-image': ['get', 'icon'], 'symbol-sort-key': ['get', 'order'], 'icon-padding': 0 },
  });
  map.addLayer({ id: 'truck', type: 'circle', source: 'truck', paint: { 'circle-color': '#17181c', 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });

  const set = (id: string, data: FC) => (map.getSource(id) as GeoJSONSource).setData(data);
  let county: County;
  for (const layer of ['bridges', 'bridge-dots']) {
    map.on('click', layer, (e) => onBridge(e.features![0].properties.id));
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }

  // Keep the subject clear of the panels floating over the map.
  const padding = () => (innerWidth > 760
    ? { top: 130, bottom: 90, left: 440, right: 70 }
    : { top: 24, bottom: 24, left: 20, right: 20 });

  // The route as one line from the station to the home, so it can be drawn as a drive.
  function path(edges: number[]): [number, number][] {
    const parts = [...edges].reverse().map((e) => lineOf(county, e));
    const near = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const out: [number, number][] = [];
    parts.forEach((part, i) => {
      let line = part;
      const next = parts[i + 1];
      const from = out[out.length - 1];
      if (from) {
        if (near(line[line.length - 1], from) < near(line[0], from)) line = [...line].reverse();
      } else if (next) {
        const gap = (p: [number, number]) => Math.min(near(p, next[0]), near(p, next[next.length - 1]));
        if (gap(line[0]) < gap(line[line.length - 1])) line = [...line].reverse();
      }
      out.push(...line);
    });
    return out;
  }

  const line = (pts: [number, number][]) => fc(pts.length > 1 ? [feature({ type: 'LineString', coordinates: pts })] : []);
  let frame = 0;
  let framed = '';

  /** Spreads the affected homes outward from the bridge and drives the truck down the detour. */
  function animate(homes: GeoJSON.Feature[], route: [number, number][]) {
    cancelAnimationFrame(frame);
    const lengths = [0];
    for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]));
    const total = lengths[lengths.length - 1];
    const draw = (t: number) => {
      set('homes', fc(homes.slice(0, Math.round(homes.length * Math.min(1, t * 1.6)))));
      let n = 1;
      while (n < route.length && lengths[n] <= total * t) n++;
      set('after', line(route.slice(0, n)));
      set('truck', fc(route.length ? [point(...route[n - 1])] : []));
    };
    // Animation frames stop in hidden tabs, so those get the finished picture at once.
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(1);
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 2200);
      draw(t);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  return {
    setCounty(c: County) {
      county = c;
      framed = '';
      cancelAnimationFrame(frame);
      map.resize();
      set('border', fc(c.border.map((r) => feature({ type: 'Polygon', coordinates: [r] }))));
      for (const id of ['homes', 'bridges', 'before', 'after', 'focus', 'truck']) set(id, fc());
      set('stations', fc(c.stations.map((s) => point(c.nodes[s.node * 2] / 1e5, c.nodes[s.node * 2 + 1] / 1e5, {
        name: s.name.replace(/\s*(Area |Volunteer |Community )?(Fire|EMS)\b.*$/i, '') || s.name,
      }))));
    },
    show(view: {
      delay: Float32Array; marks: { bridge: Bridge; badge: string }[]; focus: Bridge | null;
      usual: number[]; detour: number[]; home: [number, number] | null; around: [number, number][]; key: string;
    }) {
      // Homes spread out from the chosen bridge, or from the first one marked.
      const b = view.focus ?? view.marks[0]?.bridge;
      const found: { d: number; f: GeoJSON.Feature }[] = [];
      view.delay.forEach((d, h) => {
        if (d < 1) return;
        const q = county.homes, lon = q[h * 5 + 2] / 1e5, lat = q[h * 5 + 3] / 1e5;
        found.push({
          d: b ? Math.hypot(lon - b.lon, lat - b.lat) : 0,
          f: point(lon, lat, { kind: d === Infinity ? 'cut' : d >= 3 ? 'slow' : 'late', units: q[h * 5 + 4] }),
        });
      });
      found.sort((x, y) => x.d - y.d);

      set('bridges', fc(view.marks.map(({ bridge, badge: text }) => {
        const icon = text ? `badge-${text}` : '';
        if (icon && !map.hasImage(icon)) map.addImage(icon, badge(text), { pixelRatio: 2 });
        return point(bridge.lon, bridge.lat, { id: bridge.id, ...(icon && { icon }), order: bridge === view.focus ? 0 : 1 });
      })));
      set('focus', fc(view.focus ? [point(view.focus.lon, view.focus.lat)] : []));
      set('before', line(path(view.usual)));
      animate(found.map((x) => x.f), path(view.detour));

      // Each subject is framed once, so flipping a switch does not move the map.
      if (framed === view.key) return;
      framed = view.key;
      const pts: [number, number][] = [
        ...[...view.usual, ...view.detour].flatMap((e) => lineOf(county, e)),
        ...view.marks.filter((m) => !view.focus || m.bridge === view.focus).map((m): [number, number] => [m.bridge.lon, m.bridge.lat]),
        ...(view.home ? [view.home] : []), ...view.around,
      ];
      if (!pts.length) pts.push(...county.border.flat() as [number, number][]);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const room = view.focus ? 0.006 : 0.04;
      map.fitBounds([[Math.min(...xs) - room, Math.min(...ys) - room], [Math.max(...xs) + room, Math.max(...ys) + room]], { padding: padding(), maxZoom: 14, duration: 1100 });
    },
  };
}

// Draws the trucks from simple solids. Units are metres; a truck faces +x.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { TruckSpec } from './trucks.ts';

const paint = (color: string) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.12 });
const chrome = new THREE.MeshStandardMaterial({ color: '#dfe4e8', metalness: 0.95, roughness: 0.22 });
const alloy = new THREE.MeshStandardMaterial({ color: '#b9c0c6', metalness: 0.8, roughness: 0.42 });
const glass = new THREE.MeshPhysicalMaterial({ color: '#0c1822', metalness: 0.6, roughness: 0.06, clearcoat: 1 });
const rubber = new THREE.MeshStandardMaterial({ color: '#15161a', roughness: 0.85 });
const dark = new THREE.MeshStandardMaterial({ color: '#1c1e22', roughness: 0.6, metalness: 0.3 });
const glow = (color: string) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.3 });

function box(g: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z = 0, r = 0.03) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

// A side outline pushed out to a width, with softened edges.
function slab(g: THREE.Object3D, m: THREE.Material, shape: THREE.Shape, width: number) {
  const bevel = 0.05;
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 24 });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  const mesh = new THREE.Mesh(geo, m);
  g.add(mesh);
  return mesh;
}

function outline(points: [number, number][]) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  return s;
}

function wheel(g: THREE.Object3D, x: number, side: number) {
  const w = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.17, 20, 44), rubber);
  tyre.scale.z = 1.35;
  w.add(tyre);
  const disc = (r: number, depth: number, m: THREE.Material, z: number) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 36), m);
    c.rotation.x = Math.PI / 2;
    c.position.z = z;
    w.add(c);
  };
  disc(0.32, 0.34, chrome, 0);
  disc(0.24, 0.02, alloy, side * 0.18);
  disc(0.1, 0.16, chrome, side * 0.2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10), dark);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, side * 0.195);
    w.add(hole);
  }
  w.position.set(x, 0.57, side * 1.08);
  g.add(w);
}

function fender(g: THREE.Object3D, m: THREE.Material, x: number, side: number, radius = 0.68) {
  const arch = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.075, 10, 32, Math.PI), m);
  arch.scale.z = 2.6;
  arch.position.set(x, 0.57, side * 1.1);
  g.add(arch);
}

function letters(g: THREE.Object3D, lines: string[], color: string, x: number, y: number, z: number, w: number, side: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const step = 256 / (lines.length + 0.4);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 12;
  ctx.strokeStyle = color.startsWith('#2') ? 'rgba(255,255,255,.6)' : 'rgba(0,0,0,.55)';
  lines.forEach((line, i) => {
    let size = Math.min(step * 0.95, 110);
    do ctx.font = `700 ${size--}px 'Barlow Condensed', sans-serif`; while (ctx.measureText(line).width > 490 && size > 20);
    ctx.strokeText(line, 256, step * (i + 0.7));
    ctx.fillText(line, 256, step * (i + 0.7));
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 2), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
  plane.position.set(x, y, side * z);
  if (side < 0) plane.rotation.y = Math.PI;
  g.add(plane);
}

export function buildTruck(spec: TruckSpec) {
  const g = new THREE.Group();
  const lights: THREE.MeshStandardMaterial[] = [];
  const body = paint(spec.body), white = paint('#f2f3ef'), black = paint('#101114');
  const stripe = new THREE.MeshStandardMaterial({ color: spec.look === 'federal' ? '#ffb000' : '#eef1f2', metalness: 0.4, roughness: 0.25 });
  const over = spec.chassis === 'cabover';
  const front = over ? 2.0 : 3.1;                     // front axle
  const cabFront = over ? 4.1 : 2.45;
  const cabBack = over ? (spec.crew ? 1.0 : 2.0) : (spec.crew ? -0.05 : 1.05);
  const rear = spec.rear === 2 ? [-1.85, -3.2] : [-2.45];
  const tail = -4.25, bodyFront = cabBack - 0.14;

  box(g, dark, (over ? cabFront : 4.1) - tail, 0.28, 1.5, ((over ? cabFront : 4.1) + tail) / 2, 0.82);

  // Cab
  const roof = over ? 3.15 : 2.95;
  if (over) {
    slab(g, body, outline([[cabBack, 1.0], [cabFront, 1.0], [cabFront, 2.1], [cabFront - 0.28, roof], [cabBack, roof]]), 2.5);
    const screen = box(g, glass, 0.04, 0.86, 2.2, cabFront - 0.135, 2.62);
    screen.rotation.z = Math.atan2(0.28, roof - 2.1);
    box(g, spec.look === 'glarus' ? chrome : dark, 0.06, 0.62, 1.3, cabFront + 0.01, 1.62);
    for (let i = 0; i < 6; i++) box(g, dark, 0.04, 0.025, 1.2, cabFront + 0.05, 1.38 + i * 0.095);
  } else {
    slab(g, spec.look === 'sharon' ? black : body, outline([[cabBack, 1.0], [cabFront, 1.0], [cabFront, 2.05], [cabFront - 0.3, roof], [cabBack, roof]]), 2.44);
    if (spec.look === 'sharon') box(g, body, cabFront - cabBack - 0.02, 1.02, 2.47, (cabFront + cabBack) / 2, 1.52, 0, 0.04);
    const screen = box(g, glass, 0.04, 0.74, 2.1, cabFront - 0.14, 2.5);
    screen.rotation.z = Math.atan2(0.3, roof - 2.05);
    const hoodMat = spec.look === 'superior' ? white : body;
    slab(g, hoodMat, outline([[cabFront - 0.05, 1.05], [4.12, 1.05], [4.12, 1.82], [3.95, 2.0], [cabFront - 0.05, 2.2]]), 1.62);
    box(g, chrome, 0.1, 0.92, 1.1, 4.16, 1.48, 0, 0.06);
    for (let i = 0; i < 9; i++) box(g, dark, 0.03, 0.74, 0.03, 4.22, 1.47, -0.44 + i * 0.11, 0.005);
  }
  const nose = over ? cabFront : 4.2;
  box(g, chrome, 0.34, 0.34, 2.54, nose + 0.1, 0.92, 0, 0.1);

  for (const side of [-1, 1]) {
    const z = side * (over ? 1.255 : 1.225);
    if (!over) {
      fender(g, paint(spec.body), front, side);
      box(g, body, 0.9, 0.12, 0.42, front - 0.05, 1.27, side * 1.02, 0.06);
      box(g, glow('#fff3cf'), 0.08, 0.16, 0.3, 4.02, 1.45, side * 1.0, 0.04);
      box(g, chrome, 1.0, 0.34, 0.3, (cabFront + cabBack) / 2 + 0.1, 0.82, side * 1.12, 0.05);
    } else {
      fender(g, dark, front, side);
      box(g, glow('#fff3cf'), 0.08, 0.2, 0.34, cabFront + 0.02, 1.35, side * 0.95, 0.04);
    }
    // Windows and doors
    const doorFront = over ? cabFront - 0.45 : cabFront - 0.4, doorW = 0.86;
    box(g, glass, doorW - 0.16, 0.64, 0.03, doorFront - doorW / 2, 2.42, z);
    if (spec.crew) box(g, glass, 0.68, 0.64, 0.03, doorFront - doorW - 0.5, 2.42, z);
    box(g, chrome, 0.16, 0.035, 0.05, doorFront - doorW + 0.18, 1.98, z + side * 0.015, 0.01);
    letters(g, spec.lettering, spec.letterColor, doorFront - doorW / 2, spec.look === 'glarus' || spec.look === 'federal' ? 1.95 : 1.42, 1.3, 0.98, side);
    // Mirrors
    box(g, chrome, 0.08, 0.06, 0.34, cabFront - 0.12, 2.5, side * 1.38);
    box(g, dark, 0.12, 0.56, 0.2, cabFront - 0.1, 2.3, side * 1.56, 0.06);
  }

  // Body, with wheel openings cut into its lower edge
  const top = spec.look === 'glarus' ? 3.05 : spec.look === 'superior' ? 1.92 : 2.72;
  const shape = new THREE.Shape();
  shape.moveTo(tail, 0.98);
  for (const x of [...rear].sort((a, b) => a - b)) {
    shape.lineTo(x - 0.66, 0.98);
    shape.absarc(x, 0.6, 0.66, Math.PI - 0.62, 0.62, true);
  }
  shape.lineTo(bodyFront, 0.98);
  shape.lineTo(bodyFront, top);
  shape.lineTo(tail, top);
  slab(g, spec.look === 'superior' ? alloy : body, shape, 2.5);
  const len = bodyFront - tail, mid = (bodyFront + tail) / 2;
  if (spec.look === 'superior') {
    box(g, body, len - 0.15, 0.96, 2.34, mid, 2.42, 0, 0.14);
    box(g, chrome, len, 0.06, 2.52, mid, 1.93);
  } else if (spec.look === 'sharon') {
    box(g, black, len * 0.72, 0.42, 2.2, tail + len * 0.4, 2.92, 0, 0.08);
  } else if (spec.look !== 'glarus') {
    box(g, alloy, len - 0.2, 0.14, 2.3, mid, top + 0.05, 0, 0.05);
  }

  // Pump panel behind the cab
  const pumpX = bodyFront - 0.36;
  if (spec.look !== 'glarus') {
    for (const side of [-1, 1]) {
      box(g, chrome, 0.62, top - 1.12, 0.04, pumpX, (top + 1.04) / 2, side * 1.265);
      for (let i = 0; i < 6; i++) {
        const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16), i < 4 ? dark : glow('#d1202a'));
        gauge.rotation.x = Math.PI / 2;
        gauge.position.set(pumpX - 0.16 + (i % 2) * 0.32, 1.45 + Math.floor(i / 2) * 0.24, side * 1.3);
        g.add(gauge);
      }
    }
    if (spec.look === 'brule') box(g, black, 0.5, 0.55, 2.52, pumpX, top - 0.28, 0, 0.02);
  }

  // Compartment doors
  const bays = 3, start = tail + 0.1, stop = bodyFront - (spec.look === 'glarus' ? 0.1 : 0.76), bayW = (stop - start) / bays;
  for (const side of [-1, 1]) {
    for (let i = 0; i < bays; i++) {
      const x = start + bayW * (i + 0.5);
      const overWheel = rear.some((r) => Math.abs(r - x) < 0.66 + bayW / 2 - 0.1);
      const low = overWheel ? 1.42 : 1.1;
      const high = spec.look === 'superior' ? 1.86 : top - 0.14;
      const rollup = spec.look === 'superior' || (spec.look === 'boscobel' && i > 0);
      box(g, rollup ? alloy : body, bayW - 0.07, high - low, 0.03, x, (high + low) / 2, side * 1.262, 0.02);
      if (rollup) for (let y = low + 0.12; y < high - 0.05; y += 0.13) box(g, chrome, bayW - 0.12, 0.018, 0.012, x, y, side * 1.284, 0.004);
      box(g, chrome, 0.26, 0.035, 0.04, x, low + 0.14, side * 1.3, 0.01);
      box(g, glow('#e9f4ff'), 0.16, 0.07, 0.03, x + bayW * 0.3, high - 0.1, side * 1.29, 0.02);
    }
    for (const r of rear) fender(g, dark, r, side, 0.66);
    box(g, glow('#ff2a1f'), 0.04, 0.3, 0.2, tail - 0.02, 1.5, side * 1.0);
  }

  // Reflective stripe along cab and body
  const stripeY = spec.look === 'superior' ? 1.55 : 1.72;
  for (const side of [-1, 1]) {
    const run = (x0: number, x1: number, y: number, h = 0.13, lift = 0) =>
      box(g, stripe, x1 - x0, h, 0.012, (x0 + x1) / 2, y, side * (1.29 + lift), 0.003);
    if (spec.look === 'boscobel') {
      run(tail + 0.05, mid - 0.2, 2.18);
      run(mid + 0.45, over ? cabFront : cabFront - 0.02, stripeY, 0.13);
      const slash = run(mid - 0.3, mid + 0.55, (2.18 + stripeY) / 2, 0.13, 0.004);
      slash.rotation.z = -Math.atan2(2.18 - stripeY, 0.65);
      slash.material = paint('#e8302a');
    } else if (spec.look === 'glarus' || spec.look === 'federal') {
      run(tail + 0.05, cabFront - 0.04, 1.5, 0.26);
    } else if (spec.look !== 'sharon') {
      run(tail + 0.05, cabBack + 0.02, 1.06, 0.14);
      if (spec.look === 'superior') run(cabBack, cabFront, 1.3, 0.16, -0.05);
    } else {
      run(tail + 0.05, bodyFront, 1.08, 0.1);
    }
  }
  if (spec.look === 'glarus') {
    box(g, body, 2.3, 0.34, 2.2, tail + 1.7, top + 0.2, 0, 0.08);
    for (const side of [-1, 1]) letters(g, ['NEW GLARUS'], spec.letterColor, tail + 1.7, top + 0.2, 1.11, 1.5, side);
  }

  // Rear wheels and front wheels
  for (const side of [-1, 1]) for (const x of [front, ...rear]) wheel(g, x, side);

  // Light bar
  const barX = cabFront - 0.75;
  box(g, dark, 0.32, 0.1, 2.0, barX, roof + 0.06);
  for (let i = 0; i < 6; i++) {
    const m = glow(spec.look === 'federal' ? '#ffb000' : i % 3 === 1 ? '#ffffff' : '#ff1d12');
    lights.push(m);
    box(g, m, 0.26, 0.13, 0.27, barX, roof + 0.17, -0.8 + i * 0.32, 0.05);
  }
  g.position.x = -0.1;
  return { group: g, lights };
}

export function createStage(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const sun = new THREE.DirectionalLight('#ffffff', 1.3);
  sun.position.set(5, 9, 6);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

  const turntable = new THREE.Group();
  scene.add(turntable);
  const shadow = document.createElement('canvas');
  shadow.width = shadow.height = 256;
  const ctx = shadow.getContext('2d')!;
  const fade = ctx.createRadialGradient(128, 128, 20, 128, 128, 128);
  fade.addColorStop(0, 'rgba(0,0,0,.6)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(11, 5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadow), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  turntable.add(floor);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(5.05, 5.12, 128), ringMat);
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);
  for (let i = 0; i < 48; i++) {
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.04), ringMat);
    const a = (i / 48) * Math.PI * 2;
    tick.rotation.set(-Math.PI / 2, 0, -a);
    tick.position.set(Math.cos(a) * 5.35, 0, Math.sin(a) * 5.35);
    turntable.add(tick);
  }

  const cache = new Map<string, ReturnType<typeof buildTruck>>();
  let current: ReturnType<typeof buildTruck> | null = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let angle = -0.6, speed = 0, dragging = false, lastX = 0, entered = 0, running = false;

  function size(w: number, h: number) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Step back far enough that the whole turntable fits narrow screens.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const dist = Math.max(14, 6 / (half * camera.aspect));
    camera.position.set(0, dist * 0.27, dist);
    camera.lookAt(0, 1.35, 0);
    camera.updateProjectionMatrix();
  }

  function use(spec: TruckSpec) {
    let next = cache.get(spec.id);
    if (!next) cache.set(spec.id, (next = buildTruck(spec)));
    if (current) turntable.remove(current.group);
    current = next;
    turntable.add(current.group);
  }

  function frame(now: number) {
    if (!running) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w && h && (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio()))) size(w, h);
    if (!dragging) {
      speed *= 0.93;
      angle += speed + (still ? 0 : 0.0055);
    }
    const t = still ? 1 : Math.min(1, (now - entered) / 700), ease = 1 - (1 - t) ** 3;
    turntable.rotation.y = angle - (1 - ease) * 2.2;
    turntable.scale.setScalar(0.86 + 0.14 * ease);
    if (!still) current?.lights.forEach((m, i) => (m.emissiveIntensity = Math.floor(now / 260 + (i < 3 ? 0 : 1)) % 2 ? 2.4 : 0.25));
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    speed = (e.clientX - lastX) * 0.008;
    angle += speed;
    lastX = e.clientX;
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => (dragging = false));

  return {
    show(spec: TruckSpec) {
      use(spec);
      entered = performance.now();
    },
    // A still picture of one truck, for the picker strip.
    snapshot(spec: TruckSpec) {
      use(spec);
      size(360, 190);
      turntable.rotation.y = -0.55;
      turntable.scale.setScalar(1);
      ring.visible = false;
      camera.fov = 21;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const url = canvas.toDataURL();
      ring.visible = true;
      camera.fov = 26;
      return url;
    },
    start() {
      if (running) return;
      running = true;
      size(canvas.clientWidth || 800, canvas.clientHeight || 450);
      requestAnimationFrame(frame);
    },
    stop() {
      running = false;
    },
  };
}

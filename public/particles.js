// Particules qui suivent le vent, par-dessus la carte ; flèches fixes avec « moins de mouvement ». Repris du projet acurite.
import { latOf, yOf } from './geo.js';
import { windAt } from './wind.js';

const CELL = 8; // px entre deux valeurs lues d'avance
const AREA = 330; // px² par particule
const MOST = 2400;
const PACE = 1.5; // px par seconde pour 1 km/h
const LIFE = [1.5, 4.5]; // s
const TRAIL = 0.35; // s : durée au bout de laquelle une trace garde un tiers de sa force
const ARROWS = 46; // px entre deux flèches

export function createParticles(map) {
  const canvas = Object.assign(document.createElement('canvas'), { className: 'particles', ariaHidden: 'true' });
  const pen = canvas.getContext('2d');
  map.getCanvas().after(canvas);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let grid = null;
  let read = windAt; // (grille, lon, lat) -> [vers l'est, vers le nord]
  let shown = false;
  let moving = false;
  let frame = 0;
  let last = 0;
  let faded = 0; // s depuis le dernier pâlissement
  let size = [0, 0];
  let field = null; // vent en px par seconde, un point tous les CELL px
  let columns = 0;
  let land = null; // polygones de la terre : les traits d'un courant s'y arrêtent
  let dry = null; // un octet d'opacité par pixel : la terre dans la vue
  let particles = [];

  const random = (from, to) => from + Math.random() * (to - from);
  const born = (particle, age = 0) => Object.assign(particle, { x: Math.random() * size[0], y: Math.random() * size[1], age, life: random(...LIFE) });

  function clear() {
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
  }

  /** Dessine la terre de la vue, une fois par déplacement : le même rivage que la carte. */
  function maskLand(toX, toY) {
    if (!land) { dry = null; return; }
    const [width, height] = size;
    const mask = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
    for (const rings of land) {
      mask.beginPath();
      for (const ring of rings) ring.forEach(([lon, lat], i) => mask[i ? 'lineTo' : 'moveTo'](toX(lon), toY(lat)));
      mask.fill('evenodd');
    }
    const { data } = mask.getImageData(0, 0, width, height);
    dry = new Uint8Array(width * height);
    for (let i = 0; i < dry.length; i++) dry[i] = data[i * 4 + 3];
  }
  const onLand = (x, y) => dry !== null && dry[Math.floor(y) * size[0] + Math.floor(x)] > 127;

  /** Lit le vent pour la vue affichée : la carte n'est jamais inclinée ni tournée. */
  function measure() {
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (size[0] !== width || size[1] !== height || canvas.width !== Math.round(width * ratio)) {
      size = [width, height];
      Object.assign(canvas, { width: Math.round(width * ratio), height: Math.round(height * ratio) });
      Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
    }
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    const [[west, south], [east, north]] = map.getBounds().toArray();
    const [top, bottom] = [yOf(north), yOf(south)];
    columns = Math.ceil(width / CELL) + 1;
    const rows = Math.ceil(height / CELL) + 1;
    field = new Float32Array(columns * rows * 2);
    for (let row = 0; row < rows; row++) {
      const lat = latOf(top + (bottom - top) * (row * CELL) / height);
      for (let column = 0; column < columns; column++) {
        field.set(read(grid, west + (east - west) * (column * CELL) / width, lat), (row * columns + column) * 2);
      }
    }
    maskLand((lon) => (lon - west) / (east - west) * width, (lat) => (yOf(lat) - top) / (bottom - top) * height);
    // Seule la part où ça bouge compte : sinon, toutes les particules s'entassent dans un petit bout d'eau.
    let alive = 0;
    for (let row = 0; row < rows - 1; row++) for (let column = 0; column < columns - 1; column++) {
      const i = (row * columns + column) * 2;
      if ((field[i] || field[i + 1]) && !onLand(column * CELL, row * CELL)) alive += 1;
    }
    const count = Math.min(MOST, Math.round(alive * CELL * CELL / AREA));
    particles.length = Math.min(particles.length, count);
    while (particles.length < count) particles.push(born({}, random(0, LIFE[0])));
    pen.lineCap = 'round';
    pen.strokeStyle = '#fff';
  }
  const at = (x, y) => (Math.round(y / CELL) * columns + Math.round(x / CELL)) * 2;

  function step(now) {
    frame = requestAnimationFrame(step);
    const past = Math.min((now - last) / 1000, 0.05); // s
    last = now;
    // Les anciennes traces pâlissent.
    faded += past;
    if (faded > 0.06) { // par pas assez grands : de trop petits s'arrondissent à rien et laissent une trace grise
      pen.globalCompositeOperation = 'destination-in';
      pen.fillStyle = `rgb(0 0 0 / ${Math.exp(-faded / TRAIL)})`;
      pen.fillRect(0, 0, ...size);
      faded = 0;
    }
    pen.globalCompositeOperation = 'source-over';
    pen.lineWidth = 1.4;
    pen.beginPath();
    for (const particle of particles) {
      particle.age += past;
      const { x, y } = particle;
      if (particle.age > particle.life || x < 0 || y < 0 || x > size[0] || y > size[1]) { born(particle); continue; }
      const i = at(x, y);
      if ((!field[i] && !field[i + 1]) || onLand(x, y)) { born(particle); continue; } // la terre
      particle.x += field[i] * PACE * past;
      particle.y -= field[i + 1] * PACE * past;
      pen.moveTo(x, y);
      pen.lineTo(particle.x, particle.y);
    }
    pen.stroke();
  }

  function arrows() {
    pen.lineWidth = 2;
    pen.beginPath();
    for (let y = ARROWS / 2; y < size[1]; y += ARROWS) {
      for (let x = ARROWS / 2; x < size[0]; x += ARROWS) {
        const [east, north] = [field[at(x, y)], field[at(x, y) + 1]];
        const speed = Math.hypot(east, north);
        if (speed < 1) continue;
        const [dx, dy] = [east / speed, -north / speed];
        const half = Math.min(17, 6 + speed / 5);
        const [tipX, tipY] = [x + dx * half, y + dy * half];
        if (onLand(x, y) || onLand(tipX, tipY) || onLand(x - dx * half, y - dy * half)) continue;
        pen.moveTo(x - dx * half, y - dy * half);
        pen.lineTo(tipX, tipY);
        for (const side of [1, -1]) {
          pen.moveTo(tipX, tipY);
          pen.lineTo(tipX - (dx + side * dy) * 5, tipY - (dy - side * dx) * 5);
        }
      }
    }
    pen.stroke();
  }

  function refresh() {
    cancelAnimationFrame(frame);
    if (!shown || !grid || moving || document.hidden) { clear(); return; }
    measure();
    if (still.matches) { clear(); measure(); arrows(); return; }
    last = performance.now();
    frame = requestAnimationFrame(step);
  }

  map.on('movestart', () => { moving = true; refresh(); });
  map.on('moveend', () => { moving = false; refresh(); });
  map.on('resize', refresh);
  still.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);

  return {
    /** Même grille, même état : rien ne recommence. */
    show(next, reader = windAt, ground = null) {
      if (shown === Boolean(next) && next === grid) return;
      shown = Boolean(next);
      grid = next;
      read = reader;
      land = ground;
      refresh();
    },
    stop() {
      shown = false;
      refresh();
      still.removeEventListener('change', refresh);
      document.removeEventListener('visibilitychange', refresh);
    },
  };
}

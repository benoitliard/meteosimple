import { tint, typesOf } from './nextradar.js';

// Radar : la dernière heure et la prochaine, dessinées sur un canvas : aucune bibliothèque de carte.
const RADIUS = 6378137;
const GRID = { west: -9_000_000, north: 7_100_000, size: 700_000, columns: 4, rows: 3 }; // mêmes valeurs dans src/radar.ts
const LAND = { west: -79, east: -62, south: 41.5, north: 53 }; // étendue de land.json
const SPANS = [420_000, 840_000]; // m EPSG:3857, environ 290 et 580 km sur le terrain à Québec
const STEP = 550; // ms par image
const PAUSE = 1500;
const LEGEND = [['Pluie', 'rain'], ['Mixte', 'mix'], ['Neige', 'snow'], ['Verglas', 'ice'], ['Grêle', 'hail']];
const xOf = (lon) => lon * Math.PI / 180 * RADIUS;
const yOf = (lat) => Math.asinh(Math.tan(lat * Math.PI / 180)) * RADIUS;

const node = (name, attributes = {}, ...children) => {
  const element = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  element.append(...children);
  return element;
};
const read = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`réponse ${response.status}`);
  return response.json();
};

export async function start(box) {
  const [lon, lat] = [Number(box.dataset.lon), Number(box.dataset.lat)];
  if (lon < LAND.west || lon > LAND.east || lat > LAND.north - 1) {
    box.replaceChildren(node('p', {}, 'La carte radar ne va pas encore jusqu’ici.'));
    return;
  }
  const canvas = node('canvas', { role: 'img' });
  const time = node('p', { class: 'radar-time' });
  const status = node('p', { class: 'soft', role: 'status' }, 'Chargement du radar…');
  const here = node('p', { class: 'here', role: 'status' });
  here.hidden = true;
  const play = node('button', { type: 'button', class: 'plain' }, 'Animer');
  const zoom = node('button', { type: 'button', class: 'plain' }, 'Voir plus large');
  const slider = node('input', { type: 'range', min: 0, step: 1, 'aria-label': 'Heure de l’image' });
  const legend = node('ul', { class: 'legend' }, ...LEGEND.map(([name, kind]) => node('li', {}, node('i', { class: kind }), name)));
  box.replaceChildren(here, time, status, canvas, node('div', { class: 'controls' }, play, slider, zoom), legend, node('p', { class: 'soft small' }, 'Sans couleur, le radar ne détecte rien, ou la zone est hors de sa portée.'));
  play.disabled = zoom.disabled = true;

  const [{ seen, next: ahead }, land, { places }] = await Promise.all([read('/api/radar'), read('/land.json'), read('/places.json')]);
  // Une image toutes les 12 min : la dernière heure, puis la prochaine.
  const past = seen.filter((_, i) => (seen.length - 1 - i) % 2 === 0).slice(-6);
  const latest = past.length - 1;
  const times = [...past, ...(ahead?.times ?? []).filter((t) => t > past[latest])];
  const center = [xOf(lon), yOf(lat)];
  const tiles = new Map(); // « heure colonne rangée » -> promesse d'image
  const frames = new Map(); // « zoom heure » -> image complète de la vue
  let level = 0;
  let shown = latest;
  let timer = null;
  let base = null;

  const tile = (t, column, row) => {
    const key = `${t} ${column} ${row}`;
    if (!tiles.has(key)) {
      const image = new Image();
      image.src = `/api/radar/${t > past[latest] ? `prevu/${ahead.run}/` : ''}${t}/${column}/${row}.png`;
      tiles.set(key, image.decode().then(() => image).catch((error) => { tiles.delete(key); throw error; }));
    }
    return tiles.get(key);
  };
  /** La vue reste dans la grille des tuiles et dans le fond de carte. */
  const view = () => {
    const span = SPANS[level];
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const west = clamp(center[0] - span / 2, xOf(LAND.west), xOf(LAND.east) - span);
    const north = clamp(center[1] + span / 2, GRID.north - GRID.rows * GRID.size + span, yOf(LAND.north));
    return { west, north, span };
  };
  const pixels = () => { const width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)); return width || 600; };

  async function frame(i) {
    const key = `${level} ${i}`;
    if (frames.has(key)) return frames.get(key);
    const { west, north, span } = view();
    const low = [Math.floor((west - GRID.west) / GRID.size), Math.floor((GRID.north - north) / GRID.size)];
    const high = [Math.floor((west + span - GRID.west - 1) / GRID.size), Math.floor((GRID.north - north + span - 1) / GRID.size)];
    const wanted = [];
    for (let column = low[0]; column <= high[0]; column++) for (let row = low[1]; row <= high[1]; row++) wanted.push(tile(times[i], column, row).then((image) => ({ image, column, row })));
    const parts = await Promise.all(wanted); // une tuile manquante ferait croire à un temps sec : l'image entière est refusée
    // Un pixel par km, sans lissage : les couleurs officielles restent exactes.
    const side = Math.round(span / 1000);
    const picture = new OffscreenCanvas(side, side);
    const c = picture.getContext('2d', { willReadFrequently: true });
    c.imageSmoothingEnabled = false;
    for (const { image, column, row } of parts) c.drawImage(image, Math.round((GRID.west + column * GRID.size - west) / 1000), Math.round((north - GRID.north + row * GRID.size) / 1000), GRID.size / 1000, GRID.size / 1000);
    if (i > latest) {
      // L'extrapolation donne la force seulement. Le type vient de la dernière image observée.
      const known = (await frame(latest)).getContext('2d').getImageData(0, 0, side, side);
      const pixels = c.getImageData(0, 0, side, side);
      tint(pixels.data, side, typesOf(known.data, side), 1);
      c.putImageData(pixels, 0, 0);
    }
    frames.set(key, picture);
    return picture;
  }

  /** Précipitations à moins de 2 km du lieu, dans l'image affichée. */
  async function wetAt(i) {
    const { west, north } = view();
    const picture = await frame(i);
    const [x, y] = [Math.floor((center[0] - west) / 1000), Math.floor((north - center[1]) / 1000)];
    const { data } = picture.getContext('2d').getImageData(x - 1, y - 1, 3, 3);
    return data.some((value, at) => at % 4 === 3 && value > 0);
  }
  const clockOf = (t) => new Date(t * 1000).toLocaleTimeString('fr-CA', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  async function tellHere() {
    const age = Date.now() / 1000 - past[latest];
    if (times.length - 1 === latest || age > 1800) return; // sans prochaine heure, ou avec un radar en retard, rien n'est annoncé
    const wet = [];
    for (let i = latest; i < times.length; i++) wet.push(await wetAt(i));
    const change = wet.findIndex((value) => value !== wet[0]);
    const when = change > 0 && clockOf(times[latest + change]);
    const end = clockOf(times.at(-1));
    here.textContent = wet[0] ? (when ? `Les précipitations cessent ici vers ${when}, selon le radar.` : `Les précipitations continuent ici au moins jusqu’à ${end}, selon le radar.`)
      : when ? `Des précipitations arrivent ici vers ${when}, selon le radar.` : `Le radar ne voit rien venir ici d’ici ${end}.`;
    here.hidden = false;
  }

  function drawBase() {
    const size = pixels();
    const { west, north, span } = view();
    const scale = size / span;
    const css = getComputedStyle(document.documentElement);
    const color = (name) => css.getPropertyValue(name).trim();
    base = new OffscreenCanvas(size, size);
    const c = base.getContext('2d');
    const at = ([x, y]) => [(xOf(x) - west) * scale, (north - yOf(y)) * scale];
    const ratio = size / (canvas.clientWidth || size);
    c.fillStyle = color('--sea');
    c.fillRect(0, 0, size, size);
    for (const { properties: { kind }, geometry: { type, coordinates } } of land.features) {
      c.beginPath();
      for (const line of type === 'MultiPolygon' ? coordinates.flat() : coordinates) line.forEach((point, i) => { const [x, y] = at(point); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
      if (type === 'MultiPolygon') { c.fillStyle = color(kind === 'land' ? '--land' : '--sea'); c.fill('evenodd'); }
      c.strokeStyle = color('--shore');
      c.lineWidth = (kind === 'land' ? 1 : 0.5) * ratio;
      c.setLineDash(kind === 'border' ? [4 * ratio, 4 * ratio] : []);
      c.stroke();
    }
  }

  const BIG = ['montreal', 'quebec', 'gatineau', 'sherbrooke', 'trois-rivieres', 'saguenay', 'rimouski', 'gaspe', 'sept-iles', 'rouyn-noranda', 'val-d-or', 'baie-comeau', 'riviere-du-loup', 'la-tuque', 'mont-laurier', 'chibougamau', 'matane', 'drummondville', 'saint-georges', 'roberval', 'la-malbaie', 'mont-tremblant', 'victoriaville', 'granby', 'montmagny', 'amos', 'havre-saint-pierre'];
  const labels = BIG.map((slug) => places.find(([other]) => other === slug)).filter(Boolean);
  function drawLabels(c) {
    const { west, north, span } = view();
    const scale = canvas.width / span;
    const ratio = canvas.width / canvas.clientWidth;
    const css = getComputedStyle(document.documentElement);
    const taken = [];
    const write = (name, x, y, bold) => {
      c.font = `${bold ? 700 : 400} ${(bold ? 16 : 14) * ratio}px Barlow, sans-serif`;
      const width = c.measureText(name).width;
      const left = x + 8 * ratio + width > canvas.width ? x - 8 * ratio - width : x + 8 * ratio;
      const area = [left - 4, y - 10 * ratio, left + width + 4, y + 10 * ratio];
      if (x < 0 || y < 0 || x > canvas.width || y > canvas.height || taken.some((t) => area[0] < t[2] && area[2] > t[0] && area[1] < t[3] && area[3] > t[1])) return;
      taken.push(area, [x - 6 * ratio, y - 6 * ratio, x + 6 * ratio, y + 6 * ratio]);
      c.fillStyle = css.getPropertyValue('--ink');
      c.strokeStyle = css.getPropertyValue('--page');
      c.lineWidth = 3 * ratio;
      c.lineJoin = 'round';
      c.beginPath();
      c.arc(x, y, (bold ? 5 : 2.5) * ratio, 0, 7);
      c.stroke();
      c.fill();
      c.textBaseline = 'middle';
      c.strokeText(name, left, y);
      c.fillText(name, left, y);
    };
    const spot = (x, y) => [(xOf(x) - west) * scale, (north - yOf(y)) * scale];
    const { name, slug } = document.querySelector('main').dataset;
    write(name, ...spot(lon, lat), true);
    for (const [other, label, , x, y] of labels) if (other !== slug) write(label, ...spot(x, y), false);
  }

  let last = 0;
  async function draw() {
    const mine = ++last;
    const index = shown;
    const picture = await frame(index);
    if (mine !== last) return;
    const size = pixels();
    if (!base || base.width !== size) { canvas.width = canvas.height = size; drawBase(); }
    const c = canvas.getContext('2d');
    c.globalAlpha = 1;
    c.drawImage(base, 0, 0);
    c.globalAlpha = 0.8;
    c.drawImage(picture, 0, 0, size, size);
    c.globalAlpha = 1;
    drawLabels(c);
    const t = times[index];
    const when = clockOf(t);
    const age = Math.round((Date.now() / 1000 - t) / 60);
    time.textContent = when;
    status.textContent = index > latest ? `Prévu ${age < 0 ? `dans ${-age} min` : 'pour maintenant'}, d’après le mouvement des échos`
      : `Image prise il y a ${Math.max(0, age)} min${index === latest && age > 30 ? ' : le radar est en retard' : ''}`;
    canvas.setAttribute('aria-label', `Carte radar autour de ${document.querySelector('main').dataset.name}, ${when}`);
    slider.value = shown;
    slider.setAttribute('aria-valuetext', when);
  }
  const failed = (error) => { console.warn('Radar :', error); stop(); status.textContent = 'Cette image radar ne se charge pas. La carte ne dit rien des précipitations.'; };
  function stop() { clearTimeout(timer); timer = null; play.textContent = 'Animer'; }

  slider.max = times.length - 1;
  slider.addEventListener('input', () => { stop(); shown = Number(slider.value); draw().catch(failed); });
  zoom.addEventListener('click', () => {
    level = 1 - level;
    base = null;
    zoom.textContent = level ? 'Voir de plus près' : 'Voir plus large';
    draw().catch(failed);
  });
  play.addEventListener('click', async () => {
    if (timer) { stop(); return; }
    play.disabled = true;
    status.textContent = 'Chargement des images…';
    try {
      // Deux à la fois, de la plus récente à la plus ancienne : la source interdit les rafales.
      const left = times.map((_, i) => i);
      let done = 0;
      const load = async () => {
        while (left.length) {
          await frame(left.pop());
          done += 1;
          status.textContent = `Chargement des images : ${done} sur ${times.length}`;
        }
      };
      await Promise.all([load(), load()]);
      play.textContent = 'Pause';
      const next = async () => {
        shown = (shown + 1) % times.length;
        try { await draw(); } catch (error) { failed(error); return; }
        if (timer) timer = setTimeout(next, shown === times.length - 1 || shown === latest ? PAUSE : STEP);
      };
      timer = setTimeout(next, 0);
    } catch (error) { failed(error); }
    play.disabled = false;
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  const redraw = () => { base = null; draw().catch(failed); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
  addEventListener('resize', () => { if (canvas.width !== pixels()) redraw(); });
  play.disabled = zoom.disabled = false;
  await document.fonts.ready;
  await draw().catch(failed);
  await tellHere().catch((error) => console.warn('Prochaine heure :', error));
}

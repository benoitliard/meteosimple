// Carte à onglets : radar, vent prévu, circulation et cours d'eau, centrée sur le lieu.
// Tout se charge au besoin : la bibliothèque quand la carte approche de l'écran, chaque couche à l'ouverture de son onglet.
import { AURORA_SCALE, DARK, auroraAt, auroraColors, sunAltitude } from './aurora.js';
import { BIRDS, BIRD_BOX, BIRD_SCALE, PERIODS, bestMonths, birdColors, birdOf, daysOf, oneIn, parseBirds, periodOf, seasonOf, shareAt } from './birds.js';
import { cameraPage, openCamera } from './camera.js';
import { DARK_GRID, DARK_LEVELS, YEAR, darkAt, darkColors, levelOf, parseDark } from './dark.js';
import { DEPTH_GRID, DEPTH_LEVELS, DEPTH_YEAR, depthAt, depthColors, parseDepth, roundDepth } from './depth.js';
import { AROUND, cheapest, energyMarks, nearestFast, readEnergy, routeTo } from './energy.js';
import { LAND, NO_RADAR, latOf, lonOf, xOf, yOf } from './geo.js';
import { base, dayName, lang, locale, shown, tr } from './lang.js';
import { tint, typesOf } from './nextradar.js';
import { NEAR, lately, parseQuakes, quakesNear, quakesUrl } from './quakes.js';
import { KINDS, SEA, bytesOf, seaAt, seaColors } from './sea.js';
import { SNOW, SNOW_BYTES, SOME, snowAt, snowColors } from './snow.js';
import { CLOUD_LEVELS, SKY, SKY_BYTES, skyAt, skyColors } from './sky.js';
import { SMOKE_BYTES, SMOKE_LEVELS, SMOKE_SCALE, isInside, kmBetween, smokeAt, smokeColors } from './smoke.js';
import { SIGNS, WEEKS, bestDays, isSpring, oneIn as signIn, parseSpring, signAt, signsAt } from './spring.js';
import { TRAIL_STATE, isSledSeason, nearestTrail, parseTrails, trailMarks } from './trails.js';
import { GRID_BYTES, SCALE, fromOf, windAt, windColors } from './wind.js';

const GRID = { west: -9_000_000, north: 7_100_000, size: 700_000, columns: 4, rows: 3 }; // mêmes valeurs dans src/radar.ts
const NORTH = { north: 9_200_000, rows: 4 }; // image du satellite pour le Nunavik
const SIDE = 960; // km EPSG:3857 et pixels d'une image radar : 1 px par km, la précision de la source
const HERE = 9.5; // zoom sur la position de l'appareil : environ 40 km sur un téléphone
const WIDE = 380_000; // m : première vue du radar et du vent
const CLOSE = 90_000; // m : vue des routes, avec le bouton « Revenir à »
const WATER = 160_000;
const SMOKY = 640_000; // m : un feu lointain enfume une ville
const RIVER = 880_000; // m : du port de Québec à Gaspé
const STEP = 500; // ms par image
const FADE = 250;
const PAUSE = 1500;
const HOUR = 3600;
const LAYERS = [['radar', 'Radar'], ['temperature', 'Température'], ['satellite', 'Satellite et foudre'], ['wind', 'Vent'], ['nuages', 'Nuages'], ['neige', 'Neige'], ['roads', 'Circulation'], ['aurores', 'Aurores'], ['ciel', 'Ciel noir'], ['ski', 'Ski'], ['motoneige', 'Motoneige'], ['pannes', 'Pannes'], ['seismes', 'Séismes'], ['water', 'Cours d’eau'], ['smoke', 'Feux et fumée'], ['printemps', 'Printemps'], ['oiseaux', 'Oiseaux']];
const RIVER_LAYERS = [['vagues', 'Vagues'], ['courants', 'Courants'], ['glaces', 'Glaces'], ['eau', 'Eau'], ['wind', 'Vent'], ['profondeur', 'Profondeur']];
const RIVER_LIMITS = [-74.6, 45, SEA.box[2], 51.5];
/** Du moins au plus : [à partir de (%), mots]. */
const ICE_LEVELS = [[0, 'eau libre ou presque'], [10, 'un peu de glace'], [30, 'moitié eau, moitié glace'], [60, 'beaucoup de glace'], [90, 'presque tout couvert de glace']];
/** Extrémité de l'échelle, pas des repères, unité et note de chaque couche. */
const SEA_LEGENDS = {
  vagues: { from: 0, to: 6, step: 1, unit: 'm', note: 'Hauteur moyenne des plus hautes vagues : une vague seule peut être presque deux fois plus haute.' },
  courants: { from: 0, to: 8, step: 2, unit: 'km/h', note: 'Courant en surface. Il change avec la marée.' },
  glaces: { from: 0, to: 100, step: 25, unit: '%', note: 'Part de l’eau couverte de glace. Ne marche jamais sur la glace du fleuve d’après cette carte.' },
  eau: { from: -2, to: 22, step: 4, unit: '°C', note: 'Température de l’eau en surface.' },
};
/** Couches de l'eau du fleuve. */
const inWater = (mode) => mode === 'profondeur' || Boolean(KINDS[mode]);
/** Couches qui couvrent aussi la terre. */
const AIR = { ...SKY, neige: SNOW, aurores: { scale: AURORA_SCALE }, ciel: {}, oiseaux: { scale: BIRD_SCALE }, printemps: { scale: BIRD_SCALE } };
const AIR_LEGENDS = {
  neige: { from: 0, to: 50, step: 10, unit: 'cm', note: 'Neige qui tombera d’ici l’heure choisie, prévue par Environnement Canada : environ 1 cm par millimètre d’eau. Une neige légère en donne plus, une neige mouillée moins. Touche la carte pour lire un autre endroit.' },
  temperature: { from: -40, to: 40, step: 20, unit: '°C', note: 'Température de l’air près du sol, prévue par Environnement Canada. Touche la carte pour lire un autre endroit.' },
  aurores: { from: 0, to: 100, step: 25, unit: '%', note: 'Chances de voir une aurore dans l’heure qui vient, si le ciel est noir et dégagé. Une aurore forte se voit aussi de plus loin, bas vers le nord. Touche la carte pour lire un autre endroit. Source : NOAA, domaine public.' },
  nuages: { from: 0, to: 100, step: 25, unit: '%', note: 'Part du ciel couverte de nuages, prévue par Environnement Canada. Touche la carte pour lire un autre endroit.' },
};
const LEGENDS = {
  radar: [['Pluie', 'rain'], ['Mixte', 'mix'], ['Neige', 'snow'], ['Verglas', 'ice'], ['Grêle', 'hail']],
  roads: [['dégagée', 'road-clear'], ['en partie couverte ou glacée', 'road-partly'], ['couverte ou glacée', 'road-covered'], ['visibilité réduite', 'road-dim'], ['fermée', 'road-closed'], ['état inconnu', 'road-unknown']],
  smoke: [['foyer vu par satellite', 'fire'], ['feux à ciel ouvert interdits', 'ban-open'], ['accès à la forêt interdit', 'ban-access']],
  satellite: [['éclairs des 10 dernières minutes', 'flash']],
  ski: [],
  motoneige: [['sentier Trans-Québec', 'trail-tq'], ['sentier régional', 'trail-regional'], ['sentier local', 'trail-local']],
  seismes: [['séisme : plus le point est gros, plus il est fort', 'quake'], ['dynamitage ou mine', 'blast']],
  pannes: [['panne : plus le point est gros, plus elle touche de clients', 'outage']],
  charger: [['borne rapide', 'plug-fast'], ['borne de niveau 2', 'plug-slow']],
  water: [['normal', 'water-normal'], ['en surveillance', 'water-watch'], ['inondation mineure', 'water-minor'], ['moyenne', 'water-medium'], ['majeure', 'water-major'], ['état inconnu', 'water-unknown']],
};
const BIG = ['montreal', 'quebec', 'gatineau', 'sherbrooke', 'trois-rivieres', 'saguenay', 'rimouski', 'gaspe', 'sept-iles', 'les-iles-de-la-madeleine', 'rouyn-noranda', 'val-d-or', 'baie-comeau', 'riviere-du-loup', 'la-tuque', 'mont-laurier', 'chibougamau', 'matane', 'drummondville', 'saint-georges', 'roberval', 'la-malbaie', 'mont-tremblant', 'victoriaville', 'granby', 'montmagny', 'amos', 'havre-saint-pierre', 'laval', 'longueuil', 'levis', 'saint-jerome', 'joliette', 'saint-hyacinthe', 'sorel-tracy', 'thetford-mines', 'magog', 'alma', 'shawinigan', 'baie-saint-paul', 'saint-jean-sur-richelieu', 'salaberry-de-valleyfield', 'kuujjuaq', 'kuujjuarapik', 'inukjuak', 'puvirnituq', 'salluit', 'ivujivik', 'akulivik', 'umiujaq', 'kangiqsujuaq', 'quaqtaq', 'kangirsuk', 'aupaluk', 'tasiujaq', 'kangiqsualujjuaq', 'schefferville', 'chisasibi', 'fermont'];
const DIRECTIONS = ['du nord', 'du nord-est', 'de l’est', 'du sud-est', 'du sud', 'du sud-ouest', 'de l’ouest', 'du nord-ouest'];
const TOWARDS = ['vers le nord', 'vers le nord-est', 'vers l’est', 'vers le sud-est', 'vers le sud', 'vers le sud-ouest', 'vers l’ouest', 'vers le nord-ouest'];
const PLAY = 'M6 4.5v15l13-7.5z';
const PAUSED = 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z';

const seconds = () => Date.now() / 1000;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const node = (name, attributes = {}, ...children) => {
  const element = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  element.append(...children);
  return element;
};
const drawing = (path) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  line.setAttribute('d', path);
  svg.append(line);
  return svg;
};
const button = (path, label, action) => {
  const element = node('button', { type: 'button', 'aria-label': label, title: label }, drawing(path));
  element.addEventListener('click', action);
  return element;
};
async function get(url, read = 'json') {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`réponse ${response.status}`);
  return response[read]();
}
/** Lit une fois ; un échec permet de redemander. */
const once = (read) => { let reading = null; return () => (reading ??= read().catch((error) => { reading = null; throw error; })); };
/** Comme `once`, mais relit après cinq minutes : une page laissée ouverte ne montre pas de vieilles données. */
const FRESH = 5 * 60_000;
const lasting = (read) => {
  let reading = null;
  let since = 0;
  return () => {
    if (reading && Date.now() - since < FRESH) return reading;
    since = Date.now();
    const mine = read().catch((error) => { if (reading === mine) reading = null; throw error; });
    return (reading = mine);
  };
};
/** Terre de la carte : le fichier est déjà dans le navigateur. Sans elle, les courants s'affichent quand même. */
const readLand = once(async () => (await get('/land.json?v=5')).features.find(({ properties }) => properties.kind === 'land').geometry.coordinates);
const readPlaces = once(() => get('/places.json'));
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const WHOLE = { side: 1120, km: 2.5 }; // tout le Québec en une seule image, moins fine : pour la carte vue de loin

/** Images radar autour du lieu : quatre tuiles au plus par heure, assemblées une fois. */
function createRadar(x, y, slug) {
  // Le bloc de 2 × 2 tuiles le plus proche, puis un carré de SIDE km dedans : le lieu garde au moins 350 km de chaque côté.
  const column = clamp(Math.round((x - GRID.west) / GRID.size) - 1, 0, GRID.columns - 2);
  const row = clamp(Math.round((GRID.north - y) / GRID.size) - 1, 0, GRID.rows - 2);
  const [blockWest, blockNorth] = [GRID.west + column * GRID.size, GRID.north - row * GRID.size];
  const km = (value) => Math.round(value / 1000) * 1000;
  const west = km(clamp(x - SIDE * 500, blockWest, blockWest + 2 * GRID.size - SIDE * 1000));
  const north = km(clamp(y + SIDE * 500, blockNorth - 2 * GRID.size + SIDE * 1000, blockNorth));
  const tiles = [0, 1].flatMap((i) => [0, 1].map((j) => ({ column: column + i, row: row + j, left: (blockWest + i * GRID.size - west) / 1000, top: (north - blockNorth + j * GRID.size) / 1000 })))
    .filter(({ left, top }) => left < SIDE && top < SIDE && left > -GRID.size / 1000 && top > -GRID.size / 1000);
  const frames = new Map(); // heure -> promesse d'image ; en mémoire seulement
  let times = [];
  let latest = 0; // rang de la dernière image observée
  let run = null;

  const near = [lonOf(west), latOf(north - SIDE * 1000), lonOf(west + SIDE * 1000), latOf(north)];
  const far = [lonOf(GRID.west), latOf(GRID.north - WHOLE.side * WHOLE.km * 1000), lonOf(GRID.west + WHOLE.side * WHOLE.km * 1000), latOf(GRID.north)];

  async function read(t, ahead, whole) {
    const side = whole ? WHOLE.side : SIDE;
    const parts = await Promise.all((whole ? [{ left: 0, top: 0 }] : tiles).map(async (tile) => {
      const image = new Image();
      image.src = `/api/radar/${ahead ? `prevu/${ahead}/` : ''}${t}/${whole ? 'tout' : `${tile.column}/${tile.row}`}.png`;
      await image.decode();
      return { ...tile, image };
    })); // une tuile manquante ferait croire à un temps sec : l'image entière est refusée
    const canvas = Object.assign(node('canvas', { width: side, height: side }), { extent: whole ? far : near });
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.imageSmoothingEnabled = false; // les couleurs officielles restent exactes
    for (const { image, left, top } of parts) c.drawImage(image, left, top);
    if (ahead) {
      // L'extrapolation donne la force seulement. Le type vient de la dernière image observée.
      const known = (await frame(times[latest], whole)).getContext('2d').getImageData(0, 0, side, side);
      const pixels = c.getImageData(0, 0, side, side);
      tint(pixels.data, side, typesOf(known.data, side), 1);
      c.putImageData(pixels, 0, 0);
    }
    return canvas;
  }
  function frame(t, whole = false) {
    const ahead = t > times[latest] ? run : null; // une heure prévue change à chaque calcul
    const key = `${ahead ?? ''}/${t}${whole ? '/tout' : ''}`;
    if (!frames.has(key)) frames.set(key, read(t, ahead, whole).catch((error) => { frames.delete(key); throw error; }));
    return frames.get(key);
  }
  return {
    box: near,
    frame,
    list: lasting(async () => {
      const { seen, next } = await get('/api/radar');
      const past = seen.filter((_, i) => (seen.length - 1 - i) % 2 === 0).slice(-6); // une image aux 12 min
      latest = past.length - 1;
      run = next?.run ?? null;
      times = [...past, ...(next?.times ?? []).filter((t) => t > past[latest])];
      const used = new Set(times.map((t) => `${t > times[latest] ? run : ''}/${t}`));
      for (const key of frames.keys()) if (!used.has(key.replace('/tout', ''))) frames.delete(key);
      return { times, latest };
    }),
    covered: once(() => get(`/api/radar/portee/${slug}`)),
    /** Précipitations à moins de 2 km du lieu, à cette heure. */
    async wet(t) {
      const { data } = (await frame(t)).getContext('2d').getImageData(Math.floor((x - west) / 1000) - 1, Math.floor((north - y) / 1000) - 1, 3, 3);
      return data.some((value, at) => at % 4 === 3 && value > 0);
    },
  };
}

function windPicture(grid) {
  const [width, height] = [336, 300]; // petite image, agrandie par la carte graphique
  const canvas = node('canvas', { width, height });
  canvas.getContext('2d').putImageData(new ImageData(windColors(grid, width, height), width, height), 0, 0);
  return canvas;
}

function airPicture(colors, [width, height] = [336, 300]) {
  const canvas = node('canvas', { width, height });
  canvas.getContext('2d').putImageData(new ImageData(colors(width, height), width, height), 0, 0);
  return canvas;
}

function seaPicture(kind, grid) {
  const [width, height] = [824, 536];
  const canvas = node('canvas', { width, height });
  canvas.getContext('2d').putImageData(new ImageData(seaColors(kind, grid, width, height), width, height), 0, 0);
  return canvas;
}

/** Fenêtre par-dessus la page : ce qui a été touché. Plusieurs éléments peuvent être au même endroit. */
function openSheet(marks) {
  const cameras = [];
  const crowd = marks.filter(({ kind }) => kind === 'camera').length > 4; // trop de vidéos à la fois : chacune attend un toucher
  const rows = marks.slice(0, crowd ? 40 : 8).map(({ kind, id, state, label, url, head, text, runs, slopes, more, of, headOf, lon: east, lat: north }) => {
    const row = node('li', {}, node('strong', {}, ...(kind === 'road' ? [node('i', { class: `road-${state}` })] : kind === 'station' ? [node('i', { class: `water-${state}` })] : []), headOf ? node('bdi', { lang: headOf }, head) : head));
    if (label) row.append(node('p', {}, label));
    if (text) row.append(node('p', of ? { lang: of, dir: 'ltr' } : {}, text));
    if (runs) row.append(node('p', {}, runs));
    if (slopes) row.append(node('p', {}, slopes));
    if (kind === 'camera') {
      const play = () => { const camera = openCamera(id, head); cameras.push(camera); return camera.nodes; };
      if (crowd) {
        const see = node('button', { type: 'button', class: 'link', 'aria-label': `${tr('Voir')} – ${head}` }, tr('Voir'));
        see.addEventListener('click', () => see.replaceWith(...play(), node('p', {}, node('a', { href: cameraPage(id), rel: 'noopener' }, tr('Voir chez Québec 511')))));
        row.append(see);
      } else row.append(...play());
    }
    if (more) row.append(node('p', { class: 'soft' }, more));
    if (kind === 'gas' || kind === 'charger' || kind === 'hill') row.append(node('p', {}, node('a', { class: 'go', href: routeTo([east, north]), target: '_blank', rel: 'noopener', 'aria-label': `${tr('Itinéraire')} – ${head}` }, tr('Itinéraire'))));
    const link = kind === 'camera' ? [cameraPage(id), tr('Voir chez Québec 511')] : url ? [url, kind === 'hill' ? tr('Pistes et remontées : site de la montagne') : kind === 'trail' ? tr('Ouvert ou fermé ? Carte de la FCMQ') : tr('Voir sur Vigilance')] : null;
    if (link && !(crowd && kind === 'camera')) row.append(node('p', {}, node('a', { href: link[0], rel: 'noopener' }, link[1])));
    return row;
  });
  const dialog = node('dialog', { class: 'sheet', 'aria-label': tr('Détails') });
  dialog.append(button('M18 6 6 18M6 6l12 12', tr('Fermer'), () => dialog.close()), node('ul', {}, ...rows));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { for (const camera of cameras) camera.stop(); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}

/** Remplit la section. Rend une fonction qui arrête tout, pour changer de lieu. */
export function start(section) {
  const { slug, name, zone: timeZone } = section.dataset;
  const [lon, lat] = [Number(section.dataset.lon), Number(section.dataset.lat)];
  if (lon < LAND.west || lon > LAND.east || lat > LAND.north - 0.3) {
    section.replaceChildren(node('p', {}, tr('La carte ne va pas encore jusqu’ici.')));
    return () => {};
  }
  const [x, y] = [xOf(lon), yOf(lat)];
  const picture = lat > NO_RADAR - 1 ? NORTH : GRID;
  const radar = createRadar(x, y, slug);
  const river = section.dataset.view === 'river'; // page du fleuve : d'autres couches, et une vue plus large
  const north = lat > NO_RADAR; // ni radar, ni routes, ni montagnes de ski : ces onglets seraient toujours vides
  const layers = river ? RIVER_LAYERS : LAYERS.filter(([key]) => (key !== 'ski' || 'ski' in section.dataset) && (key !== 'printemps' || isSpring(new Date())) && (key !== 'motoneige' || isSledSeason(new Date())) && !(north && ['radar', 'roads', 'ski', 'motoneige'].includes(key))); // le ski a sa saison
  const first = river ? RIVER : WIDE;
  const limits = river ? RIVER_LIMITS : [LAND.west, LAND.south, LAND.east, LAND.north];
  /** Vue de `size` m autour du lieu, glissée au besoin pour rester dans les limites. */
  const around = (size) => {
    const west = clamp(x - size / 2, xOf(limits[0]), xOf(limits[2]) - size);
    const south = clamp(y - size / 2, yOf(limits[1]), yOf(limits[3]) - size);
    return [lonOf(west), latOf(south), lonOf(west + size), latOf(south + size)];
  };

  // « Cours d'eau » montre aussi les courants, si le fleuve est dans la première vue : ailleurs, rien n'est téléchargé pour rien.
  const [seen, sea] = [around(WATER), SEA.box];
  const flows = !river && seen[2] > sea[0] && seen[0] < sea[2] && seen[3] > sea[1] && seen[1] < sea[3];

  let mode = layers[0][0];
  let ended = false;
  let basemap = null;
  let particles = null;
  let pin = null;
  let timer = null;
  let busy = 0;
  let run = 0; // chaque animation a son numéro : une ancienne ne reprend jamais
  let turn = 0; // chaque changement d'heure ou d'onglet rend les lectures précédentes sans effet
  let point = [lon, lat];
  let whole = false; // radar : la vue dépasse les images fines autour du lieu

  const here = node('p', { class: 'here', role: 'status' });
  here.hidden = true;
  const time = node('p', { class: 'map-time' });
  const status = node('p', { class: 'soft', role: 'status' });
  const canvas = node('div', { class: 'map' });
  const spinner = node('div', { class: 'spinner', 'aria-hidden': 'true' });
  const player = button(PLAY, tr('Animer'), () => (timer ? pause() : play()));
  player.className = 'play';
  const zoomIn = button('M5 12h14M12 5v14', tr('Agrandir la carte'), () => basemap?.map.zoomIn());
  const zoomOut = button('M5 12h14', tr('Voir plus large'), () => basemap?.map.zoomOut());
  const home = button('M3 11l9-8 9 8M6 9v11h12V9', tr('Revenir à {name}', { name }), () => { point = [lon, lat]; fit(); update(); });
  const spot = node('p', { class: 'soft', role: 'status' }); // position : recherche ou échec
  const say = (text) => { spot.textContent = text; spot.hidden = !text; };
  say('');
  let me = null; // point bleu
  const locate = button('M2 12h3M19 12h3M12 2v3M12 19v3M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0', tr('Voir ma position'), async () => {
    if (!basemap) return;
    locate.disabled = true;
    say(tr('Recherche de ta position…'));
    try {
      const { coords: { longitude, latitude } } = await new Promise((resolve, reject) => { navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 15_000, maximumAge: 60_000 }); });
      if (ended) return;
      if (longitude < limits[0] || latitude < limits[1] || longitude > limits[2] || latitude > limits[3]) say(tr('Ta position est hors de la carte.'));
      else {
        say('');
        me ??= new basemap.Marker({ element: node('div', { class: 'me' }) });
        point = [longitude, latitude];
        me.setLngLat(point).addTo(basemap.map);
        basemap.map.easeTo({ center: point, zoom: Math.max(HERE, basemap.map.getZoom()), duration: still.matches ? 0 : 600 });
        update();
      }
    } catch ({ code }) { say(code === 1 ? tr('Position refusée. Autorise-la dans les réglages de ton navigateur.') : tr('Position introuvable pour le moment.')); }
    locate.disabled = false;
  });
  locate.hidden = !navigator.geolocation;
  let large = false; // la carte remplit la fenêtre
  const [EXPAND, SHRINK] = ['M9 3H3v6M15 3h6v6M21 15v6h-6M3 15v6h6', 'M3 9h6V3M21 9h-6V3M15 21v-6h6M9 21v-6H3'];
  const wider = button(EXPAND, tr('Carte en grand'), () => enlarge(!large));
  let aside = []; // le reste de la page, hors d'atteinte pendant ce temps
  function enlarge(next) {
    if (next === large) return;
    large = next;
    section.classList.toggle('large', large);
    document.documentElement.classList.toggle('still', large);
    if (large) for (let one = section; one !== document.body; one = one.parentElement) aside.push(...[...one.parentElement.children].filter((other) => other !== one && !other.inert));
    for (const other of aside) other.inert = large;
    if (!large) aside = [];
    const label = large ? tr('Réduire la carte') : tr('Carte en grand');
    wider.replaceChildren(drawing(large ? SHRINK : EXPAND));
    wider.setAttribute('aria-label', label);
    wider.title = label;
    // En grand, un doigt ou la molette suffisent : il n'y a plus de page à faire défiler.
    basemap?.map.cooperativeGestures[large ? 'disable' : 'enable']();
    if (ended) return;
    if (!large) section.scrollIntoView({ block: 'nearest' });
    wider.focus({ preventScroll: true });
  }
  const escape = (event) => { if (event.key === 'Escape' && large && !document.querySelector('dialog[open]')) enlarge(false); };
  document.addEventListener('keydown', escape);
  const slider = node('input', { type: 'range', min: 0, max: 1, value: 0, step: 1 });
  slider.disabled = true; // jusqu'à ce que les heures soient connues
  const legend = node('div', { class: 'map-legend' });
  const now = new Date();
  let bird = birdOf(now);
  const birds = node('select', { class: 'bird', 'aria-label': tr('Oiseau') }, ...BIRDS.map(([key, text]) => node('option', { value: key }, tr(text))));
  birds.value = bird;
  birds.hidden = true;
  const over = { gas: false, charger: false }; // couches cochées par-dessus les routes
  const extras = node('div', { class: 'extras', role: 'group', 'aria-label': tr('Ajouter à la carte') }, ...[['gas', 'Prix de l’essence'], ['charger', 'Bornes de recharge']].map(([key, text]) => {
    const input = node('input', { type: 'checkbox' });
    input.addEventListener('change', () => { over[key] = input.checked; setLegend(); update(); });
    return node('label', {}, input, tr(text));
  }));
  extras.hidden = true;
  birds.addEventListener('change', () => { bird = birds.value; update(); });
  for (const touch of ['pointerdown', 'keydown']) birds.addEventListener(touch, () => pause()); // l'animation refait la liste : elle ne doit pas se fermer sous le doigt
  let sign = null; // signe du printemps montré
  const signs = node('select', { class: 'bird', 'aria-label': tr('Signe du printemps') }, ...SIGNS.map(([key, text]) => node('option', { value: key }, tr(text))));
  signs.hidden = true;
  signs.addEventListener('change', () => { sign = signs.value; update(); });
  let order = '';
  /** Les oiseaux notés autour du point à la période montrée, sans les improbables. L'oiseau affiché reste dans la liste. Tous, si trop peu de gens observent ici. */
  const sortBirds = (data, period, spot) => {
    const { now: here, later, none } = seasonOf(data.birds, period, ...spot);
    const options = (keys) => keys.map((key) => node('option', { value: key }, tr(BIRDS.find(([one]) => one === key)[1])));
    const groups = [
      [period === periodOf(now) ? tr('En ce moment') : tr('À cette période'), here],
      [tr('Surtout à un autre moment'), later],
      [capital(tr('presque aucune observation')), none.filter((key) => key === bird)],
    ].filter(([, keys]) => keys.length);
    const known = here.length + later.length > 0;
    const next = known ? groups.flat(2).join(' ') : 'tous';
    if (next === order) return; // refaire la liste la fermerait sous le doigt
    order = next;
    birds.replaceChildren(...(known ? groups.map(([label, keys]) => node('optgroup', { label }, ...options(keys))) : options(BIRDS.map(([key]) => key))));
    birds.value = bird;
  };
  const group = `couche-${slug}`;
  const tabs = node('div', { class: 'layers', role: 'radiogroup', 'aria-label': tr('Couche de la carte') }, ...layers.map(([key, text]) => {
    const input = node('input', { class: 'sr', type: 'radio', name: group, value: key });
    input.checked = key === mode;
    const label = node('label', {}, input, node('span', {}, tr(text)));
    input.addEventListener('change', () => { label.scrollIntoView({ block: 'nearest', inline: 'center' }); change(key); }); // sur un téléphone, le dernier onglet dépasse
    return label;
  }));
  section.replaceChildren(here, tabs, birds, signs, extras, node('div', { class: 'map-head' }, node('div', {}, time, status, spot), wider), node('div', { class: 'map-box' }, canvas, spinner, player, node('div', { class: 'zoom' }, zoomIn, zoomOut, locate, home)), node('div', { class: 'controls' }, slider), legend);

  const clockOf = (t) => new Date(t * 1000).toLocaleTimeString(locale, { timeZone, hour: 'numeric', minute: '2-digit', ...(lang === 'en' ? { hour12: true } : { hourCycle: 'h23' }) }).replace(/([ap])\.m\./, '$1m').replace(/^(\d+):(\d\d)$/, lang === 'fr' ? '$1 h $2' : '$&').replaceAll(' ', '\u00a0'); // l'iPhone écrit « 8:36 » en français
  const dateOf = (t) => new Date(t * 1000).toLocaleDateString('fr-CA', { timeZone });
  const dayOf = (t) => (dateOf(t) === dateOf(seconds()) ? '' : `${dayName(new Date(t * 1000).toLocaleDateString(locale, { timeZone, weekday: 'long' }))}${tr(', ')}`);
  const wait = async (work) => { busy += 1; spinner.hidden = false; try { return await work; } finally { busy -= 1; spinner.hidden = busy > 0 ? false : true; } };

  // Prévision en grilles, une par heure : le vent et les couches du fleuve.
  const FORECAST = {
    async open() {
      const { run, key = run, times } = await this.list();
      const coming = times.filter((t) => t > seconds() - HOUR / 2);
      if (!coming.length || seconds() - run > 24 * HOUR) throw new Error('prévision trop ancienne');
      const same = coming.indexOf(this.times[this.at]);
      if (key !== this.key) this.grids.clear();
      Object.assign(this, { key, times: coming, at: same < 0 ? this.first(coming) : same });
    },
    first: () => 0,
    read(t) {
      const { grids, bytes, form: Form } = this;
      if (!grids.has(t)) {
        grids.set(t, get(`${this.url}/${this.key}/${t}.bin?v=3`, 'arrayBuffer').then((buffer) => {
          if (buffer.byteLength !== bytes) throw new Error('grille inattendue');
          return new Form(buffer);
        }).catch((error) => { grids.delete(t); throw error; }));
      }
      return grids.get(t);
    },
  };
  const chosen = () => point[0] !== lon || point[1] !== lat;
  function setPin(text) {
    pin.getElement().textContent = shown(text);
    pin.setLngLat(point).addTo(basemap.map);
  }
  const plain = (value, decimals = 0) => shown((Number(value.toFixed(decimals)) || 0).toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  /** Valeur au point : [phrase, étiquette de la carte]. */
  const SEA_WORDS = {
    vagues: (v) => { const text = tr('{v} m', { v: plain(v, 1) }); return [tr('vagues de {v}', { v: text }), text]; },
    courants: (v) => {
      const speed = Math.hypot(...v);
      const text = tr('{v} km/h', { v: plain(speed, 1) });
      return [speed < 0.2 ? tr('courant presque nul') : tr('courant de {v} {towards}', { v: text, towards: tr(TOWARDS[Math.round((fromOf(v) + 180) / 45) % 8]) }), text];
    },
    glaces: (v) => { const text = tr('{v} %', { v: plain(v) }); return [`${tr(ICE_LEVELS.findLast(([from]) => v >= from)[1])} (${text})`, text]; },
    eau: (v) => { const text = tr('{v} °C', { v: plain(v) }); return [tr('eau à {v}', { v: text }), text]; },
  };
  let land = null;
  const readCurrent = (grid, x, y) => (seaAt('courants', grid, x, y, 0.5) ?? [0, 0]).map((v) => v * 12); // un courant de 4 km/h file comme un vent de 48
  const seaLine = (kind) => ({
    at: null, times: [], key: null, grids: new Map(), failure: tr('Cette prévision du fleuve est indisponible pour le moment.'), list: lasting(() => get(`/api/fleuve/${kind}`)), url: `/api/fleuve/${kind}`, bytes: bytesOf(kind),
    form: kind === 'courants' ? Int8Array : Uint8Array, ...FORECAST,
    async read(t) {
      if (kind === 'courants') land ??= await readLand().catch((error) => { console.warn('Rivage :', error); return null; });
      return FORECAST.read.call(this, t);
    },
    show(t, grid) {
      basemap.setSea(grid, () => seaPicture(kind, grid));
      if (kind === 'courants') particles.show(grid, readCurrent, land);
      else particles.show(null);
      const value = seaAt(kind, grid, ...point);
      const [text, label] = value === null ? [tr('aucune donnée'), '–'] : SEA_WORDS[kind](value);
      status.textContent = chosen() ? tr('Prévu au point choisi : {text}', { text }) : tr('Prévu au large de {name} : {text}', { name, text });
      setPin(label);
      return tr('Carte du fleuve');
    },
  });
  const skyLine = (kind) => ({
    at: null, times: [], key: null, grids: new Map(), failure: tr(kind === 'nuages' ? 'La prévision des nuages est indisponible pour le moment.' : 'La prévision de la température est indisponible pour le moment.'),
    list: lasting(() => get(`/api/ciel/${kind}`)), url: `/api/ciel/${kind}`, bytes: SKY_BYTES, form: Uint8Array, ...FORECAST,
    show(t, grid) {
      basemap.setAir(grid, () => airPicture((width, height) => skyColors(kind, grid, width, height)));
      particles.show(null);
      const value = skyAt(kind, grid, ...point);
      const label = tr(kind === 'nuages' ? '{v} %' : '{v} °C', { v: plain(value) });
      const text = kind === 'nuages' ? `${tr(CLOUD_LEVELS.findLast(([from]) => Math.round(value) >= from)[1])} (${label})` : label;
      status.textContent = chosen() ? tr('Prévu au point choisi : {text}', { text }) : tr('Prévu à {name} : {text}', { name, text });
      setPin(label);
      return tr(kind === 'nuages' ? 'Carte des nuages prévus autour de {name}' : 'Carte de la température prévue autour de {name}', { name });
    },
  });
  /** Une seule heure : la NOAA ne prévoit pas plus loin sur cette carte. */
  const auroraLine = {
    at: 0, times: [], alone: true, failure: tr('La carte des aurores est indisponible pour le moment.'), list: lasting(() => get('/api/aurores')),
    async open() {
      const { t } = await this.list();
      if (seconds() - t > HOUR) throw new Error('prévision trop ancienne');
      this.times = [t];
    },
    async read() { return (await this.list()).grid; },
    show(t, grid) {
      basemap.setAir(grid, () => airPicture((width, height) => auroraColors(grid, width, height)));
      particles.show(null);
      const label = tr('{v} %', { v: plain(auroraAt(grid, ...point)) });
      const said = chosen() ? tr('Chances d’aurores au point choisi : {text}.', { text: label }) : tr('Chances d’aurores à {name} : {text}.', { name, text: label });
      status.textContent = sunAltitude(t, point) < DARK ? said : `${said} ${tr('Le ciel n’y est pas assez noir à cette heure-là.')}`;
      setPin(label);
      return tr('Carte des aurores autour de {name}', { name });
    },
  };
  /** Une seule image par an. */
  const darkLine = {
    at: 0, times: [], alone: true, failure: tr('La carte du ciel noir est indisponible pour le moment.'),
    async open() { this.times = [YEAR]; },
    read: () => readDark(),
    label: () => tr('Lumières de {year}', { year: YEAR }),
    show(t, grid) {
      basemap.setAir(grid, () => airPicture((width, height) => darkColors(grid, width, height), [1000, 1250]), DARK_GRID.box);
      particles.show(null);
      const label = tr(levelOf(darkAt(grid, ...point))[1]);
      status.textContent = chosen() ? tr('La nuit, au point choisi : {text}.', { text: label }) : tr('La nuit, à {name} : {text}.', { name, text: label });
      setPin(label);
      return tr('Carte du ciel noir autour de {name}', { name });
    },
  };
  /** Une seule grille : le fond ne change pas avec l'heure. */
  const depthLine = {
    at: 0, times: [], alone: true, failure: tr('La carte des profondeurs est indisponible pour le moment.'),
    async open() { this.times = [DEPTH_YEAR]; },
    async read() {
      const [grid] = await Promise.all([readDepth(), readLand().then((known) => { land = known; }).catch((error) => { console.warn('Rivage :', error); })]);
      return grid;
    },
    label: () => tr('Profondeur de l’eau'),
    show(t, grid) {
      basemap.setSea(grid, () => airPicture((width, height) => depthColors(grid, width, height), [2600, 1390]), DEPTH_GRID.box);
      particles.show(null);
      if (chosen()) {
        const dry = land && isInside(point, { type: 'MultiPolygon', coordinates: land }); // la grille déborde un peu sur la rive
        const value = dry ? null : depthAt(grid, ...point);
        const label = value === null ? '–' : tr('{v} m', { v: plain(roundDepth(value)) });
        status.textContent = tr('Au point choisi : {text}.', { text: value === null ? tr('aucune donnée') : tr('environ {v}', { v: label }) });
        setPin(label);
      } else {
        status.textContent = tr('Touche l’eau pour lire la profondeur.');
        pin.remove();
      }
      return tr('Carte des profondeurs du Saint-Laurent');
    },
  };
  const snowLine = {
    at: null, times: [], key: null, grids: new Map(), failure: tr('La prévision de la neige est indisponible pour le moment.'), list: lasting(() => get('/api/neige')), url: '/api/neige', bytes: SNOW_BYTES, form: Uint8Array, ...FORECAST,
    first: (times) => Math.max(0, times.findLastIndex((t) => t < seconds() + 48 * HOUR)), // les deux prochains jours, avant de regarder plus loin
    // Dix jours : le nom du jour ne suffit pas.
    label: (t) => tr('D’ici {when}', { when: `${new Date(t * 1000).toLocaleDateString(locale, { timeZone, weekday: 'long', day: 'numeric', month: 'long' })}${tr(', ')}${clockOf(t)}` }),
    show(t, grid) {
      basemap.setAir(grid, () => airPicture((width, height) => snowColors(grid, width, height)));
      particles.show(null);
      const value = snowAt(grid, ...point);
      const label = tr('{v} cm', { v: value < SOME ? shown('0') : plain(value) });
      const text = value < SOME ? tr('presque rien') : tr('environ {v}', { v: label });
      status.textContent = [chosen() ? tr('Neige à venir au point choisi : {text}.', { text }) : tr('Neige à venir à {name} : {text}.', { name, text }), t - seconds() > 5 * 24 * HOUR && tr('Si loin, c’est une tendance.')].filter(Boolean).join(' ');
      setPin(label);
      return tr('Carte de la neige à venir autour de {name}', { name });
    },
  };
  // Oiseaux : une moyenne sur cinq ans, deux périodes par mois. Le rang de la période sert d'heure.
  const monthOf = (month) => new Date(Date.UTC(2025, month, 15)).toLocaleDateString(locale, { timeZone: 'UTC', month: 'long' });
  const birdLine = {
    at: null, times: [], failure: tr('Les données sur les oiseaux sont indisponibles pour le moment.'),
    async open() {
      if (!this.times.length) bird = seasonOf((await readBirds()).birds, periodOf(now), lon, lat).now[0] ?? bird; // d'abord, l'oiseau du moment
      this.times = PERIODS;
      this.at ??= periodOf(now);
    },
    read: () => readBirds(),
    label: (period) => { const [from, to] = daysOf(period); return shown(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'long' }).formatRange(from, to)); },
    show(period, data) {
      sortBirds(data, period, point);
      const known = data.birds[bird];
      const grid = known.grids[period];
      basemap.setAir(`${bird} ${period}`, () => airPicture((width, height) => birdColors(grid, width, height)), BIRD_BOX);
      particles.show(null);
      const share = shareAt(known, period, ...point);
      const n = share !== null && oneIn(share);
      const text = share === null ? tr('trop peu de gens observent ici pour le dire') : n ? tr('environ 1 observation d’oiseau sur {n}', { n: plain(n) }) : tr('presque aucune observation');
      const said = { bird: tr(BIRDS.find(([key]) => key === bird)[1]), name, text };
      const { all, spans } = bestMonths(known, ...point);
      const months = spans.map(([from, to]) => (from === to ? monthOf(from) : tr('{from} à {to}', { from: monthOf(from), to: monthOf(to) }))).join(tr(', '));
      status.textContent = [chosen() ? tr('{bird} au point choisi : {text}.', said) : tr('{bird} près de {name} : {text}.', said), all ? tr('On en voit presque toute l’année ici.') : months && tr('Meilleurs mois ici : {months}.', { months })].filter(Boolean).join(' ');
      setPin(n ? tr('1 sur {n}', { n: plain(n) }) : '–');
      return tr('Carte des observations d’oiseaux autour de {name}', { name });
    },
  };
  /** Signes du printemps : de mars à juin, avec les gestes des oiseaux. */
  const springLine = {
    at: null, times: [], failure: tr('Les signes du printemps sont indisponibles pour le moment.'),
    async open() {
      const today = periodOf(now);
      if (!sign) { const { now: here, soon, rest } = signsAt(await readSpring(), today, lon, lat); sign = [...here, ...soon, ...rest][0] ?? SIGNS[0][0]; signs.value = sign; }
      this.times = WEEKS;
      this.at ??= Math.max(0, WEEKS.indexOf(today));
    },
    read: () => readSpring(),
    label: birdLine.label,
    show(period, data) {
      const known = data[sign];
      const grid = known.grids[WEEKS.indexOf(period)];
      basemap.setAir(`${sign} ${period}`, () => airPicture((width, height) => birdColors(grid, width, height)), BIRD_BOX);
      particles.show(null);
      const share = signAt(known, period, ...point);
      const n = share !== null && signIn(share);
      const said = { sign: tr(SIGNS.find(([key]) => key === sign)[1]), name, text: share === null ? tr('trop peu de gens observent ici pour le dire') : n ? tr('environ 1 observation de la nature sur {n}', { n: plain(n) }) : tr('presque aucune observation') };
      const best = bestDays(known, ...point);
      status.textContent = [chosen() ? tr('{sign} au point choisi : {text}.', said) : tr('{sign} près de {name} : {text}.', said), best && tr('Meilleur moment ici : {when}.', { when: shown(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'long' }).formatRange(...best)) })].filter(Boolean).join(' ');
      setPin(n ? tr('1 sur {n}', { n: plain(n) }) : '–');
      return tr('Carte des signes du printemps autour de {name}', { name });
    },
  };
  // Essence et bornes : une seule lecture pour les deux couches.
  const cents = (v) => tr('{v} ¢', { v: plain(v, 1) });
  const ENERGY_WORDS = {
    price: (v) => (v === null ? '–' : plain(v, 1)),
    gas: ({ brand, address, regular, premium, diesel }) => ({ head: brand || tr('Station-service'), more: address,
      text: [[regular, 'Ordinaire {v}'], [premium, 'Super {v}'], [diesel, 'Diesel {v}']].filter(([v]) => v !== null).map(([v, text]) => tr(text, { v: cents(v) })).join(tr(', ')) }),
    site: ({ name: site, address, fast, slow, power }) => ({ head: site, more: address,
      text: [fast && tr(fast > 1 ? '{n} bornes rapides' : '{n} borne rapide', { n: fast }), slow && tr(slow > 1 ? '{n} bornes de niveau 2' : '{n} borne de niveau 2', { n: slow }), power && tr('jusqu’à {v} kW', { v: plain(power) })].filter(Boolean).join(tr(', ')) }),
  };
  /** Les couches cochées, par-dessus l'état des routes. Une source muette se dit et ne cache pas les routes. */
  function energyOver({ date, gas, sites, marks }) {
    const said = [];
    if (over.gas) {
      const best = gas && cheapest(gas, point);
      said.push(!gas ? tr('Les prix sont indisponibles pour le moment.') : [tr('Prix du {date}, à 7 h', { date: new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'long' }) }), '. ', best
        ? tr('Le moins cher à moins de {km} km : {v}, {brand}, {address}.', { km: AROUND, v: cents(best.regular), brand: best.brand || tr('Station-service'), address: best.address }) : tr('Aucune station à moins de {km} km.', { km: AROUND })].join(''));
    }
    if (over.charger) {
      const plug = sites && nearestFast(sites, point);
      said.push(!sites ? tr('L’état des bornes est inconnu pour le moment.') : plug ? tr('Borne rapide la plus proche : {name}, à {n} km.', { name: plug.name, n: plain(Math.max(1, plug.away)) }) : tr('Aucune borne rapide à moins de {km} km.', { km: 300 }));
    }
    return { said, features: marks.features.filter(({ properties }) => over[properties.kind]) };
  }
  const SILENT = { date: null, gas: null, sites: null, marks: { features: [] } };
  let mixed = {}; // la dernière réunion : la carte ne redessine que si une donnée ou un choix change
  function roadMarks(roads, features, energy) {
    const key = `${over.gas}/${over.charger}`;
    if (mixed.roads !== roads || mixed.energy !== energy || mixed.key !== key) mixed = { roads, energy, key, data: { ...roads, features: [...roads.features, ...features] } };
    return mixed.data;
  }
  // Couches animées : les mêmes gestes pour le radar et pour le vent. `at` : rang de l'heure affichée.
  const lines = {
    radar: {
      at: null, times: [], failure: tr('Cette image radar est indisponible pour le moment. La carte ne dit rien des précipitations.'),
      async open() {
        const { times, latest } = await radar.list();
        const t = this.times[this.at];
        // Qui regardait la dernière image passe à la nouvelle ; qui regardait une autre heure la garde.
        const same = this.at === null || this.at === this.latest ? -1 : times.indexOf(t);
        Object.assign(this, { times, latest, at: same < 0 ? latest : same });
      },
      read: (t) => radar.frame(t, whole),
      show(t, frame) {
        basemap.setRadar(frame, timer ? FADE : 0, frame.extent);
        const ahead = this.at > this.latest;
        const age = Math.round((seconds() - t) / 60);
        status.textContent = ahead ? (age < 0 ? tr('Prévu dans {n} min, d’après le mouvement des échos', { n: -age }) : tr('Prévu pour maintenant, d’après le mouvement des échos'))
          : tr(this.at === this.latest && age > 30 ? 'Image prise il y a {n} min : le radar est en retard' : 'Image prise il y a {n} min', { n: Math.max(0, age) });
        return tr('Carte radar autour de {name}', { name });
      },
    },
    satellite: {
      at: null, times: [], failure: tr('L’image du satellite est indisponible pour le moment.'), frames: new Map(),
      async open() {
        const { times } = await readSatellite();
        const same = this.at === null || this.at === this.times.length - 1 ? -1 : times.indexOf(this.times[this.at]);
        for (const t of this.frames.keys()) if (!times.includes(t)) this.frames.delete(t);
        Object.assign(this, { times, at: same < 0 ? times.length - 1 : same });
      },
      read(t) {
        const load = async () => {
          const [clouds, flashes] = await Promise.all([['nuages', 'jpg'], ['foudre', 'png']].map(async ([kind, type]) => {
            const image = new Image();
            image.src = `/api/satellite/${picture === NORTH ? 'nord/' : ''}${kind}/${t}.${type}`;
            await image.decode();
            return image;
          }));
          const canvas = node('canvas', { width: WHOLE.side, height: picture.rows * 280 });
          const c = canvas.getContext('2d', { willReadFrequently: true });
          c.drawImage(flashes, 0, 0);
          // Éclair le plus proche, lu avant de dessiner les nuages dessous.
          const { data } = c.getImageData(0, 0, canvas.width, canvas.height);
          const km = Math.cos(lat * Math.PI / 180) * WHOLE.km; // la projection agrandit le nord
          let nearest = Infinity;
          for (let i = 3; i < data.length; i += 4) if (data[i]) nearest = Math.min(nearest, Math.hypot((i >> 2) % canvas.width - (x - GRID.west) / 1000 / WHOLE.km, Math.floor((i >> 2) / canvas.width) - (picture.north - y) / 1000 / WHOLE.km) * km);
          c.globalCompositeOperation = 'destination-over';
          c.drawImage(clouds, 0, 0);
          return Object.assign(canvas, { nearest });
        };
        if (!this.frames.has(t)) this.frames.set(t, load().catch((error) => { this.frames.delete(t); throw error; }));
        return this.frames.get(t);
      },
      show(t, frame) {
        basemap.setRadar(frame, timer ? FADE : 0, [lonOf(GRID.west), latOf(picture.north - picture.rows * GRID.size), lonOf(GRID.west + GRID.columns * GRID.size), latOf(picture.north)], 1);
        const { nearest } = frame;
        const flash = nearest < 300 ? tr('Éclair le plus proche de {name} : {n} km.', { name, n: plain(Math.max(1, nearest)) }) : tr('Aucun éclair à moins de 300 km de {name}.', { name });
        status.textContent = `${flash} ${tr('Image prise il y a {n} min', { n: Math.max(0, Math.round((seconds() - t) / 60)) })}.`;
        return tr('Image satellite autour de {name}', { name });
      },
    },
    wind: {
      at: null, times: [], key: null, grids: new Map(), failure: tr('La prévision du vent est indisponible pour le moment.'), list: () => readWinds(), url: '/api/vent', bytes: GRID_BYTES, form: Int8Array, ...FORECAST,
      show(t, grid) {
        basemap.setWind(grid, () => windPicture(grid));
        particles.show(grid);
        const speeds = windAt(grid, ...point);
        const speed = Math.round(Math.hypot(...speeds));
        const wind = speed < 1 ? tr('calme') : tr('{n} km/h, {from}', { n: speed, from: tr(DIRECTIONS[Math.round(fromOf(speeds) / 45) % 8]) });
        status.textContent = chosen() ? tr('Vent prévu au point choisi : {wind}', { wind }) : tr('Vent prévu à {name} : {wind}', { name, wind });
        setPin(`${speed} km/h`);
        return tr('Carte du vent prévu autour de {name}', { name });
      },
    },
    smoke: {
      at: null, times: [], key: null, grids: new Map(), failure: tr('La prévision de la fumée est indisponible pour le moment.'), list: () => readSmokes(), url: '/api/fumee', bytes: SMOKE_BYTES, form: Uint8Array, ...FORECAST,
      // Sans les foyers, la fumée reste utile : la carte dit alors ce qui manque.
      read(t) { return Promise.all([FORECAST.read.call(this, t), readFires().catch((error) => { console.warn('Foyers :', error); return null; })]); },
      show(t, [grid, known]) {
        basemap.setAir(grid, () => airPicture((width, height) => smokeColors(grid, width, height)));
        basemap.setMarks(known?.data ?? null);
        particles.show(null);
        const value = smokeAt(grid, ...point);
        const label = tr('{v} µg/m³', { v: plain(value) }).replace(' ', '\u00a0');
        const text = `${tr(SMOKE_LEVELS.findLast(([from]) => Math.round(value) >= from)[1])} (${label})`;
        const features = known?.data.features ?? [];
        const bans = features.filter(({ properties, geometry }) => properties.kind === 'ban' && isInside(point, geometry)).map(({ properties }) => properties.ban);
        const near = Math.min(...features.filter(({ properties }) => properties.kind === 'fire').map(({ geometry }) => kmBetween(point, geometry.coordinates)));
        status.textContent = [
          chosen() ? tr('Fumée prévue au point choisi : {text}.', { text }) : tr('Fumée prévue à {name} : {text}.', { name, text }),
          !known?.fires ? tr('Les foyers sont inconnus pour le moment.') : near < 300 ? tr('Foyer le plus proche : {n} km.', { n: plain(Math.max(1, near)) }) : tr('Aucun foyer vu à moins de 300 km.'),
          bans.includes('open') && tr('Feux à ciel ouvert interdits ici.'), bans.includes('access') && tr('Accès à la forêt interdit ici.'),
          !known?.bans && tr('Impossible de vérifier les interdictions de feu.'),
        ].filter(Boolean).join(' ');
        setPin(label);
        return tr('Carte de la fumée et des feux autour de {name}', { name });
      },
    },
    aurores: auroraLine,
    ciel: darkLine,
    profondeur: depthLine,
    neige: snowLine,
    oiseaux: birdLine,
    printemps: springLine,
    ...Object.fromEntries(Object.keys(SKY).map((kind) => [kind, skyLine(kind)])),
    ...Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, seaLine(kind)])),
  };
  const readSatellite = lasting(() => get('/api/satellite'));
  const readDark = once(async () => parseDark(await get('/ciel.json?v=1')));
  const readDepth = once(async () => parseDepth(await get('/profondeur.json?v=1')));
  const readSpring = once(async () => parseSpring(await get('/printemps.json?v=1')));
  const readBirds = once(async () => parseBirds(await get('/oiseaux.json?v=4')));
  const readGas = lasting(async () => { const data = await get('/api/essence'); const known = readEnergy(data); return { date: data.date, ...known, marks: energyMarks(known, ENERGY_WORDS) }; });
  const readSki = lasting(() => get(`${base}/api/ski`));
  const readQuakes = lasting(async () => {
    const response = await fetch(quakesUrl(seconds()), { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`réponse ${response.status}`);
    return { t: seconds(), list: parseQuakes(await response.text()) };
  });
  const quakeDay = (t) => new Date(t * 1000).toLocaleDateString(locale, { timeZone, day: 'numeric', month: 'long' });
  const quakeMark = ({ at, t, magnitude, depth, town, km, felt, human }, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: {
    kind: 'quake', key: `s${i}`, magnitude, human: human !== null,
    head: shown(`${human ? `${tr(human)[0].toUpperCase()}${tr(human).slice(1)}, ` : ''}${human ? tr('Magnitude {v}', { v: magnitude.toLocaleString(locale, { maximumFractionDigits: 1 }) }).toLowerCase() : tr('Magnitude {v}', { v: magnitude.toLocaleString(locale, { maximumFractionDigits: 1 }) })}`),
    text: km === null ? town : shown(tr('À {km} km de : {town}', { km, town })),
    more: shown([tr('{date} à {time}.', { date: quakeDay(t), time: clockOf(t) }), !human && depth > 0 && tr('Profondeur : {km} km.', { km: Math.max(1, Math.round(depth)) }), felt && tr('Des gens l’ont ressenti.')].filter(Boolean).join(' ')),
  } });
  const trailName = ({ kind, number }) => (kind === 'tq' ? tr('Sentier Trans-Québec {n}', { n: number }) : kind === 'regional' ? tr('Sentier régional {n}', { n: number }) : tr('Sentier local'));
  const readTrails = once(async () => {
    const { trails } = parseTrails(await get('/motoneige.json?v=1'));
    return { nearest: nearestTrail(trails, [lon, lat]), marks: trailMarks(trails, (trail) => ({ head: trailName(trail), ...(trail.club && { text: trail.club, of: 'fr' }), url: TRAIL_STATE })) };
  });
  const readOutages = lasting(() => get(`${base}/api/pannes`));
  const readRoads = lasting(() => get(`${base}/api/routes`));
  const readWater = lasting(() => get(`${base}/api/eau`));
  const readWinds = lasting(() => get('/api/vent'));
  const readSmokes = lasting(() => get('/api/fumee'));
  const readFires = lasting(() => get(`${base}/api/feux`));

  /** Courants de l'heure présente, sous les stations. Rend ce qu'il faut en dire. Une panne ne cache pas les stations. */
  async function readFlow() {
    const line = lines.courants;
    await line.open();
    return { t: line.times[0], grid: await line.read(line.times[0]) };
  }
  function showFlow(flow) {
    basemap.setSea(flow?.grid ?? null, () => seaPicture('courants', flow.grid));
    particles.show(flow?.grid ?? null, readCurrent, land);
    const value = flow && seaAt('courants', flow.grid, ...point);
    if (!value) pin.remove();
    if (!flow) return tr('Les courants du fleuve sont indisponibles pour le moment.');
    const said = tr('Courants prévus à {time}.', { time: clockOf(flow.t) });
    if (!value) return said;
    const [text, label] = SEA_WORDS.courants(value);
    setPin(label);
    return `${said} ${chosen() ? tr('Prévu au point choisi : {text}', { text }) : tr('Prévu au large de {name} : {text}', { name, text })}.`;
  }

  function setTime(text) { time.textContent = text; slider.setAttribute('aria-valuetext', text); }
  function failed(error, text) {
    console.warn('Carte :', error);
    pause();
    time.textContent = '';
    status.textContent = text;
    // Sans donnée, l'ancienne image mentirait.
    basemap?.setRadar(null);
    basemap?.setWind(null);
    basemap?.setSea(null);
    basemap?.setAir(null);
    basemap?.setMarks(null);
    particles?.show(null);
    pin?.remove();
  }

  /** Montre l'onglet ouvert, à son heure. Rend faux si la lecture échoue ou si autre chose a été demandé. */
  async function update() {
    if (!basemap) return false;
    const mine = ++turn;
    const line = lines[mode];
    player.hidden = slider.hidden = !line || line.alone;
    birds.hidden = mode !== 'oiseaux';
    signs.hidden = mode !== 'printemps';
    extras.hidden = mode !== 'roads';
    slider.disabled = !line?.times.length;
    if (mode !== 'radar' && mode !== 'satellite') basemap.setRadar(null);
    basemap.setPhoto(mode === 'satellite');
    if (mode !== 'wind') basemap.setWind(null);
    const flowing = flows && mode === 'water';
    if (!inWater(mode) && !flowing) basemap.setSea(null);
    if (mode !== 'smoke' && !AIR[mode]) basemap.setAir(null);
    if (mode !== 'wind' && mode !== 'smoke' && !AIR[mode] && !inWater(mode) && !flowing) { particles.show(null); pin.remove(); }
    if (line && mode !== 'smoke') basemap.setMarks(null);
    try {
      if (line) {
        if (!timer || !line.times.length) await wait(line.open()); // pendant l'animation, la liste ne change pas
        if (mine !== turn || ended) return false;
        slider.disabled = false;
        const t = line.times[line.at];
        slider.max = line.times.length - 1;
        slider.value = line.at;
        slider.setAttribute('aria-label', mode === 'oiseaux' || mode === 'printemps' ? tr('Période de l’année') : mode === 'radar' || mode === 'satellite' ? tr('Heure de l’image') : tr('Heure de la prévision'));
        const data = await wait(line.read(t));
        if (mine !== turn || ended) return false;
        setTime(line.label?.(t) ?? capital(`${dayOf(t)}${clockOf(t)}`));
        basemap.map.getCanvas().setAttribute('aria-label', `${line.show(t, data)}${tr(', ')}${time.textContent}`);
        return true;
      }
      if (mode === 'ski') {
        const { days, when, marks } = await wait(readSki());
        if (mine !== turn || ended) return false;
        for (const { properties: hill } of marks.features) hill.order = Math.hypot((hill.lon - lon) * Math.cos(lat * Math.PI / 180), hill.lat - lat); // la plus proche garde sa boîte
        basemap.setMarks(marks);
        time.textContent = days ? tr('Neige tombée et neige à venir') : tr('Neige à venir inconnue');
        status.textContent = `${tr('Touche une montagne pour les détails.')} ${when}`;
        basemap.map.getCanvas().setAttribute('aria-label', tr('Carte des montagnes de ski autour de {name}', { name }));
        return true;
      }
      if (mode === 'motoneige') {
        const { nearest: { km }, marks } = await wait(readTrails());
        if (mine !== turn || ended) return false;
        basemap.setMarks(marks);
        time.textContent = tr('Tracé des sentiers, ouverts ou non');
        status.textContent = shown(`${km < 1 ? tr('Un sentier passe à moins de 1 km.') : tr('Le sentier le plus proche est à {km} km.', { km: Math.round(km).toLocaleString(locale) })} ${tr('Touche un sentier pour voir son club.')}`);
        basemap.map.getCanvas().setAttribute('aria-label', tr('Carte des sentiers de motoneige autour de {name}', { name }));
        return true;
      }
      if (mode === 'seismes') {
        const { t, list } = await wait(readQuakes());
        if (mine !== turn || ended) return false;
        const now = seconds();
        const month = lately(list, now);
        basemap.setMarks({ type: 'FeatureCollection', features: month.map(quakeMark) });
        const count = month.filter(({ human }) => !human).length;
        time.textContent = shown(count ? tr(count > 1 ? '{n} séismes en 30 jours' : '{n} séisme en 30 jours', { n: count.toLocaleString(locale) }) : tr('Aucun séisme en 30 jours'));
        const { recent, strongest, felt, blasts } = quakesNear(list, [lon, lat], now);
        const about = (one) => ({ v: one.magnitude.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), date: quakeDay(one.t), km: one.away, n: blasts.length });
        status.textContent = shown([
          tr(recent.length > 1 ? '{n} séismes à moins de {km} km en 30 jours.' : recent.length ? '{n} séisme à moins de {km} km en 30 jours.' : 'Aucun séisme à moins de {km} km en 30 jours.', { n: recent.length, km: NEAR }),
          strongest && tr('Le plus fort : magnitude {v}, le {date}, à {km} km.', about(strongest)), felt && tr('Dernier ressenti : magnitude {v}, le {date}, à {km} km.', about(felt)),
          blasts.length ? tr('Dynamitages et mines : {n} en un an, le dernier le {date}, à {km} km.', about(blasts[0])) : tr('Aucun dynamitage détecté en un an.'),
          tr('Liste lue à {time}.', { time: clockOf(t) }), month.length > 0 && tr('Touche un point pour les détails.'),
        ].filter(Boolean).join(' '));
        basemap.map.getCanvas().setAttribute('aria-label', tr('Carte des séismes autour de {name}', { name }));
        return true;
      }
      if (mode === 'pannes') {
        const { t, count, clients, marks } = await wait(readOutages());
        if (mine !== turn || ended) return false;
        basemap.setMarks(marks);
        const values = { n: count.toLocaleString(locale), clients: clients.toLocaleString(locale) };
        time.textContent = shown(count ? tr(count > 1 ? '{n} pannes au Québec' : '{n} panne au Québec', values) : tr('Aucune panne signalée au Québec'));
        status.textContent = `${count ? `${shown(tr('Clients sans courant : {clients}.', values))} ` : ''}${tr('Liste faite à {time}.', { time: clockOf(t) })}${count ? ` ${tr('Touche un point pour les détails.')}` : ''}`;
        basemap.map.getCanvas().setAttribute('aria-label', tr('Carte des pannes d’électricité autour de {name}', { name }));
        return true;
      }
      const [data, flow, energy] = await wait(Promise.all([mode === 'roads' ? readRoads() : readWater(), flowing ? readFlow().catch((error) => { console.warn('Courants :', error); return null; }) : null,
        mode === 'roads' && (over.gas || over.charger) ? readGas().catch((error) => { console.warn('Essence et bornes :', error); return SILENT; }) : null]));
      if (mine !== turn || ended) return false;
      if (mode === 'roads') {
        const { said, features } = energy ? energyOver(energy) : { said: [], features: [] };
        basemap.setMarks(roadMarks(data.data, features, energy));
        time.textContent = data.at ? capital(tr('{day}lu à {time}', { day: dayOf(data.at), time: clockOf(data.at) })) : tr('État des routes inconnu');
        status.textContent = [data.at && !data.season && tr('Québec 511 publie l’état des routes en hiver seulement.'), !data.sure && tr('Certaines fermetures sont peut-être absentes.'), ...said, tr('Touche une route, une caméra ou un avertissement.')].filter(Boolean).join(' ');
      } else {
        const { features } = data.data;
        basemap.setMarks(data.data);
        const known = features.filter(({ properties: { state } }) => state !== 'unknown').length;
        const over = features.filter(({ properties: { state } }) => ['minor', 'medium', 'major'].includes(state)).length;
        time.textContent = over ? tr(over > 1 ? '{n} stations en inondation au Québec' : '{n} station en inondation au Québec', { n: over }) : known ? tr('Aucune inondation signalée') : tr('État des cours d’eau inconnu');
        status.textContent = `${data.failing ? tr('Vigilance ne répond pas. Dernière lecture : {when}.', { when: `${dayOf(data.at)}${clockOf(data.at)}` }) : tr('Lu à {time}.', { time: clockOf(data.at) })} ${tr('État connu à {n} stations sur {all}. Touche un point pour le détail.', { n: known, all: features.length })}${flowing ? ` ${showFlow(flow)}` : ''}`;
      }
      basemap.map.getCanvas().setAttribute('aria-label', tr(mode === 'roads' ? 'Carte des routes autour de {name}' : 'Carte des cours d’eau autour de {name}', { name }));
      return true;
    } catch (error) {
      if (mine === turn && !ended) failed(error, line?.failure ?? (mode === 'ski' ? tr('La météo des montagnes est indisponible pour le moment.') : mode === 'motoneige' ? tr('Les sentiers de motoneige sont indisponibles pour le moment.') : mode === 'seismes' ? tr('La liste des séismes est indisponible pour le moment.') : mode === 'pannes' ? tr('Impossible de vérifier les pannes pour le moment.') : mode === 'roads' ? tr('L’état des routes est indisponible pour le moment.') : tr('L’état des cours d’eau est inconnu pour le moment.')));
      return false;
    }
  }
  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

  function setPlayer(on) {
    const label = tr(on ? 'Pause' : 'Animer');
    player.replaceChildren(drawing(on ? PAUSED : PLAY));
    player.setAttribute('aria-label', label);
    player.title = label;
  }
  function pause() { run += 1; clearTimeout(timer); timer = null; setPlayer(false); }
  async function play() {
    const line = lines[mode];
    if (!line?.times.length) return;
    const mine = ++run;
    const on = () => run === mine && !ended;
    timer = setTimeout(() => {}, 0); // l'animation est demandée ; elle part quand les images sont là
    setPlayer(true);
    if (mode === 'radar') {
      // Deux à la fois, de la plus récente à la plus ancienne : la source interdit les rafales.
      const left = [...line.times];
      const load = async () => { while (left.length && on()) await line.read(left.pop()).catch(() => {}); };
      await wait(Promise.all([load(), load()]));
    }
    const next = async () => {
      const from = Date.now();
      line.at = (line.at + 1) % line.times.length;
      const ok = await update();
      if (!on()) return;
      if (!ok) { pause(); return; }
      if (mode !== 'radar' && line.at + 1 < line.times.length) line.read(line.times[line.at + 1]).catch(() => {}); // l'heure suivante, d'avance
      const rest = mode === 'radar' ? (line.at === line.times.length - 1 || line.at === line.latest ? PAUSE : STEP) : 900;
      timer = setTimeout(next, Math.max(0, rest - (mode === 'radar' ? 0 : Date.now() - from)));
    };
    if (on()) next();
  }

  /** Seulement sur demande : changer d'onglet garde la place et le zoom. Le radar se lit de loin, une route de près. */
  function fit() {
    const reach = { roads: CLOSE, water: WATER, ski: WATER, motoneige: WATER, pannes: WATER, seismes: WATER, smoke: SMOKY, oiseaux: SMOKY, printemps: SMOKY, aurores: SMOKY }[mode] ?? first;
    basemap?.map.fitBounds(around(reach), { duration: still.matches ? 0 : 600 });
  }
  /** Barre de couleurs et ses repères. */
  function scaleOf({ from, to, step, unit }, { scale }) {
    const bar = node('div', { class: 'bar' });
    const share = (value) => Math.max(0, Math.min(100, (value - from) / (to - from) * 100));
    bar.style.background = `linear-gradient(to right, ${scale.filter(([value]) => value <= to).map(([value, [r, g, b, a = 255]]) => `rgb(${r} ${g} ${b} / ${a / 255}) ${share(value)}%`).join(', ')})`;
    const marks = Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
    const ends = node('div', { class: 'ends' }, ...marks.map((value, i) => node('span', {}, shown(i === marks.length - 1 ? `${value} ${unit}` : String(value)))));
    return [bar, ends];
  }
  function setLegend() {
    if (KINDS[mode]) {
      legend.replaceChildren(...scaleOf(SEA_LEGENDS[mode], KINDS[mode]), node('p', { class: 'soft small' }, `${tr(SEA_LEGENDS[mode].note)} ${tr('Touche l’eau pour lire un autre endroit. Sans couleur : aucune donnée. Prévision d’Environnement Canada, ne sert pas à la navigation.')}`));
      return;
    }
    if (mode === 'oiseaux' || mode === 'printemps') {
      const [bar] = scaleOf({ from: 0, to: 1, step: 1, unit: '' }, AIR[mode]);
      legend.replaceChildren(bar, node('div', { class: 'ends' }, node('span', {}, tr('peu')), node('span', {}, tr('beaucoup'))), node('p', { class: 'soft small' }, mode === 'printemps' ? tr('Moyenne de 2021 à 2026, et non les observations d’aujourd’hui. La couleur montre la part de cette espèce parmi toutes les observations de la nature. Sans couleur : presque aucune, ou trop peu de gens pour le dire. Touche la carte pour lire un autre endroit. Source : iNaturalist, publié par GBIF, données simplifiées, licence CC BY-NC 4.0.') : `${tr('Moyenne de 2021 à 2025, et non les oiseaux d’aujourd’hui. La couleur montre la part de cette espèce parmi toutes les observations d’oiseaux. Sans couleur : presque aucune, ou trop peu de gens pour le dire. Touche la carte pour lire un autre endroit.')} ${tr('Source : eBird, publié par GBIF, données simplifiées, licence CC-BY 4.0.')}`));
      return;
    }
    if (mode === 'profondeur') {
      legend.replaceChildren(node('ul', { class: 'legend' }, ...DEPTH_LEVELS.map(([from, color], i) => {
        const swatch = node('i', { class: 'sky' });
        swatch.style.background = `rgb(${color})`;
        const to = DEPTH_LEVELS[i + 1]?.[0];
        return node('li', {}, swatch, shown(!from ? tr('moins de {v} m', { v: to }) : to ? tr('{from} à {to} m', { from, to }) : tr('plus de {v} m', { v: from })));
      })), node('p', { class: 'soft small' }, `${tr('Profondeur approximative, par rapport au niveau moyen de l’eau. Elle ne suit pas la marée. Ne sert pas à la navigation.')} ${tr('Source : GEBCO {year}.', { year: DEPTH_YEAR })}`));
      return;
    }
    if (mode === 'ciel') {
      legend.replaceChildren(node('ul', { class: 'legend' }, ...DARK_LEVELS.map(([, text, color]) => {
        const swatch = node('i', { class: 'sky' });
        swatch.style.background = `rgb(${color})`;
        return node('li', {}, swatch, capital(tr(text)));
      })), node('p', { class: 'soft small' }, `${tr('Lumière des villes dans le ciel, au-dessus de la tête, estimée d’après les lumières vues par satellite. Plus le ciel est noir, plus tu vois d’étoiles et d’aurores.')} ${tr('L’estimation ne compte ni les montagnes, ni la Lune, ni les nuages. Touche la carte pour lire un autre endroit.')}`));
      return;
    }
    if (AIR[mode]) { legend.replaceChildren(...scaleOf(AIR_LEGENDS[mode], AIR[mode]), node('p', { class: 'soft small' }, tr(AIR_LEGENDS[mode].note))); return; }
    if (mode === 'wind') {
      const bar = node('div', { class: 'bar' });
      const top = SCALE.at(-1)[0];
      bar.style.background = `linear-gradient(to right, ${SCALE.map(([speed, color]) => `rgb(${color}) ${speed / top * 100}%`).join(', ')})`;
      legend.replaceChildren(bar, node('div', { class: 'ends' }, ...[0, 20, 40, 60, 80, shown('100 km/h')].map((speed) => node('span', {}, String(speed)))), node('p', { class: 'soft small' }, tr('Touche la carte pour lire le vent à un autre endroit.')));
      return;
    }
    const notes = {
      smoke: [`${tr('Fumée des feux de forêt près du sol, prévue par Environnement Canada. Touche la carte pour lire un autre endroit. Les foyers datent de deux jours au plus, et les nuages en cachent.')} ${tr('Ta municipalité peut avoir ses propres règles. Avant de faire un feu, vérifie :')} `, node('a', { href: 'https://sopfeu.qc.ca/', rel: 'noopener' }, 'SOPFEU'), '. ', `${tr('Selon la SOPFEU :')} `, node('a', { href: 'https://sopfeu.qc.ca/prevention/danger-incendie/', rel: 'noopener' }, tr('danger d’incendie')), tr(', '), node('a', { href: 'https://sopfeu.qc.ca/carte/', rel: 'noopener' }, tr('feux en cours')), '.'],
      satellite: [tr('Nuages vus par le satellite GOES-Est. Bleu, puis jaune : des sommets très froids, donc très hauts. La nuit, l’image vient de la chaleur des nuages. Foudre : réseau canadien de détection.')],
      ski: [`${tr('Ligne blanche : la neige tombée en 24 h, selon la station. Un tiret : la station ne le dit pas. Lignes bleues : le total prévu par Environnement Canada, à partir de maintenant. Un point bleu est une montagne : approche la carte pour voir sa boîte.')} ${tr('Nous prenons les pistes ouvertes, la neige tombée et la couverture sur le site des stations qui permettent la lecture automatique.')} `, node('a', { href: `${base}/ski` }, tr('Toutes les montagnes de ski')), '.'],
      motoneige: [`${tr('La carte ne dit pas si un sentier est ouvert, ni s’il est entretenu. Avant de partir, vérifie auprès du club ou de la fédération :')} `, node('a', { href: TRAIL_STATE, rel: 'noopener' }, tr('carte de la FCMQ')), `. ${tr('Sur un téléphone, elle mène à une application payante.')} ${tr('Source : AQréseau+, gouvernement du Québec, tracés simplifiés, licence CC-BY 4.0.')}`],
      radar: [tr('Sans couleur, le radar ne détecte rien, ou la zone est hors de sa portée.')],
      roads: [`${tr('Données de Québec 511. Un nombre réunit des caméras voisines : touche-le. Avant de partir, vérifie sur le site officiel :')} `, node('a', { href: `https://www.quebec511.info/${lang === 'fr' ? 'fr' : 'en'}/`, rel: 'noopener' }, 'Québec 511'), '.',
        ...(over.gas ? [' ', `${tr('Ordinaire, en cents le litre, dans chaque station à 7 h ce matin-là : le prix a pu changer. Touche un prix pour les détails.')} ${tr('Source : Régie de l’énergie, données simplifiées, licence CC-BY 4.0.')}`] : []), ...(over.charger ? [' ', `${tr('Bornes du Circuit électrique seulement. La carte ne dit pas si elles sont libres. Touche une borne pour les détails.')} ${tr('Source : Circuit électrique, données simplifiées, licence CC-BY 4.0.')}`] : [])],
      seismes: [`${tr('Au Québec et autour, secousses détectées par Séismes Canada. Les petits dynamitages peuvent manquer.')} ${tr('Sous une magnitude de 2, presque aucun séisme n’est ressenti.')} ${tr('Source : Séismes Canada, licence du gouvernement ouvert – Canada.')} `, node('a', { href: lang === 'fr' ? 'https://www.seismescanada.rncan.gc.ca/index-fr.php' : 'https://www.earthquakescanada.nrcan.gc.ca/index-en.php', rel: 'noopener' }, tr('Voir Séismes Canada')), '.'],
      pannes: [`${tr('Chaque panne est placée à un seul point, au milieu du secteur touché. Certaines villes ont leur propre réseau, comme Sherbrooke, Joliette ou Alma : leurs pannes peuvent manquer.')} ${tr('Source : Hydro-Québec, données simplifiées, licence CC BY-NC 4.0.')} `, node('a', { href: 'https://infopannes.hydroquebec.com/', rel: 'noopener' }, tr('Vérifier ton adresse chez Hydro-Québec')), '.'],
      water: [tr('Un état inconnu ne veut pas dire normal. Source : Vigilance, sécurité publique du Québec.')],
    };
    const scale = [];
    if (mode === 'smoke') {
      const bar = node('div', { class: 'bar' });
      bar.style.background = `linear-gradient(to right, ${SMOKE_SCALE.map(([value, [r, g, b, a]]) => `rgb(${r} ${g} ${b} / ${a / 255}) ${Math.min(100, value / 1.2)}%`).slice(0, -1).join(', ')})`;
      scale.push(bar, node('div', { class: 'ends' }, ...['0', '30', '60', '90', '120 µg/m³'].map((text) => node('span', {}, shown(text)))));
    }
    legend.replaceChildren(...scale, node('ul', { class: 'legend' }, ...[...LEGENDS[mode], ...(mode === 'roads' && over.charger ? LEGENDS.charger : [])].map(([text, kind]) => node('li', {}, node('i', { class: kind }), tr(text)))), node('p', { class: 'soft small' }, ...notes[mode]));
    if (flows && mode === 'water') legend.append(...scaleOf(SEA_LEGENDS.courants, KINDS.courants), node('p', { class: 'soft small' }, tr('Couleurs et traits sur le fleuve : courant en surface, de Québec au golfe. Il change avec la marée. Touche l’eau pour le lire. Prévision d’Environnement Canada, ne sert pas à la navigation.')));
  }
  function change(next) {
    pause();
    mode = next;
    time.textContent = status.textContent = '';
    setLegend();
    update();
  }
  slider.addEventListener('input', () => { pause(); lines[mode].at = Number(slider.value); update(); });

  /** Dit si des précipitations arrivent ici dans l'heure, même sans regarder la carte. */
  async function tellHere() {
    const [{ times, latest }, covered] = await Promise.all([radar.list(), radar.covered()]);
    if (ended) return;
    if (!covered) { here.textContent = tr('{name} est hors de portée du radar : une carte vide ne veut pas dire un temps sec.', { name }); here.hidden = false; return; }
    if (times.length - 1 === latest || seconds() - times[latest] > 1800) { here.hidden = true; return; } // sans prochaine heure, ou radar en retard : rien n'est annoncé
    const wet = [];
    for (const t of times.slice(latest)) wet.push(await radar.wet(t));
    if (ended) return;
    const turned = wet.findIndex((value) => value !== wet[0]);
    const when = turned > 0 && clockOf(times[latest + turned]);
    const end = clockOf(times.at(-1));
    here.textContent = tr(wet[0] ? (when ? 'Les précipitations cessent ici vers {when}, selon le radar.' : 'Les précipitations continuent ici au moins jusqu’à {end}, selon le radar.')
      : when ? 'Des précipitations arrivent ici vers {when}, selon le radar.' : 'Aucune précipitation en vue avant {end}, selon le radar.', { when, end }).replace(/\blas (1:\d)/, 'la $1');
    here.hidden = false;
  }

  /** Rappelle la phrase du radar ; un échec l'efface, car l'ancienne ne vaut plus. */
  const announce = async () => {
    if (north) { here.textContent = tr('Aucun radar ne voit {name}. Le satellite montre les nuages, mais pas la pluie ni la neige.', { name }); here.hidden = false; return; }
    if (river) return;
    await tellHere().catch((error) => { console.warn('Prochaine heure :', error); here.hidden = true; });
  };
  /** Chaque minute, l'âge affiché avance, et les données de plus de cinq minutes sont relues. */
  const clock = setInterval(async () => {
    if (document.hidden || timer || !basemap) return;
    status.setAttribute('aria-live', 'off'); // un lecteur d'écran n'a pas à redire l'âge chaque minute
    await update();
    status.removeAttribute('aria-live');
    if (!navigator.connection?.saveData) await announce();
  }, 60_000);
  const hide = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', hide);
  setLegend();
  (async () => {
    status.textContent = tr('Chargement de la carte…');
    try {
      const [{ createMap }, { createParticles }, { places }] = await wait(Promise.all([import('./basemap.js'), import('./particles.js'), readPlaces(), document.fonts.load('700 15px Barlow')]));
      if (ended) return;
      const inside = places.filter(([, , , px, py]) => px > limits[0] && px < limits[2] && py > limits[1] && py < limits[3]);
      const made = await wait(createMap(canvas, {
        box: radar.box, limits, whole: !river, bounds: around(first), label: tr('Carte autour de {name}', { name }),
        places: inside.map(([other, label, , px, py]) => ({ name: label, at: [px, py], rank: other === slug ? 0 : BIG.includes(other) ? BIG.indexOf(other) + 1 : 100 })),
      }));
      if (ended) { made.remove(); return; }
      if (large) made.map.cooperativeGestures.disable();
      basemap = made;
      particles = createParticles(made.map);
      pin = new made.Marker({ element: node('div', { class: 'wind-pin' }), anchor: 'bottom' });
      made.map.on('click', async ({ lngLat, point: spot }) => {
        if (lngLat.lng < limits[0] || lngLat.lat < limits[1] || lngLat.lng > limits[2] || lngLat.lat > limits[3]) return; // la marge, de très loin
        const read = () => { point = [lngLat.lng, lngLat.lat]; update(); };
        if (mode === 'wind' || AIR[mode] || inWater(mode)) { read(); return; }
        if (mode === 'radar' || mode === 'satellite') return;
        const asked = mode;
        const marks = await made.marksAt(spot).catch((error) => { console.warn('Carte :', error); return []; }); // les groupes ont pu changer entre-temps
        if (ended || mode !== asked) return;
        if (marks.length) openSheet(marks);
        else if (mode === 'smoke' || (mode === 'roads' && (over.gas || over.charger)) || (flows && mode === 'water')) read();
      });
      made.map.on('zoomend', () => { zoomIn.disabled = made.map.getZoom() >= made.map.getMaxZoom() - 0.01; });
      made.map.on('moveend', () => {
        const [[west, south], [east, north]] = made.map.getBounds().toArray();
        const out = west < radar.box[0] || south < radar.box[1] || east > radar.box[2] || north > radar.box[3];
        if (out === whole) return;
        whole = out;
        if (mode === 'radar' && !timer) update();
      });
      status.textContent = '';
      await update();
    } catch (error) {
      console.warn('Carte :', error);
      spinner.hidden = true;
      status.textContent = tr('Cet appareil ne peut pas afficher la carte.');
      canvas.parentElement.hidden = tabs.hidden = legend.hidden = slider.hidden = true;
    }
    if (!navigator.connection?.saveData) await announce();
  })();

  return () => {
    ended = true;
    enlarge(false);
    document.removeEventListener('keydown', escape);
    clearInterval(clock);
    pause();
    document.removeEventListener('visibilitychange', hide);
    particles?.stop();
    basemap?.remove();
    basemap = null;
  };
}

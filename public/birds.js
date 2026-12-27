// Oiseaux au fil de l'année : où et quand chaque espèce est notée, en moyenne sur cinq ans. Sans DOM : partagé avec les tests et scripts/birds.js.
// Observations eBird publiées par GBIF (CC-BY 4.0). Une couleur est une part des observations, pas un nombre d'oiseaux.
const RADIUS = 6378137; // m, EPSG:3857
const DEGREE = 180 / Math.PI;
const WORLD = Math.PI * RADIUS;

/** Cases carrées de la carte, environ 55 km : les mêmes que celles de GBIF au zoom 4. `west` et `north` : rang de la première. */
export const CELLS = { west: 141, north: 166, cols: 36, rows: 26, across: 512 };
const SIDE = 2 * WORLD / CELLS.across;
const edges = { left: -WORLD + CELLS.west * SIDE, top: WORLD - CELLS.north * SIDE };
/** [ouest, sud, est, nord] en degrés */
export const BIRD_BOX = [edges.left / RADIUS * DEGREE, Math.atan(Math.sinh((edges.top - CELLS.rows * SIDE) / RADIUS)) * DEGREE,
  (edges.left + CELLS.cols * SIDE) / RADIUS * DEGREE, Math.atan(Math.sinh(edges.top / RADIUS)) * DEGREE];

/** [clé, nom, espèce pour GBIF] */
export const BIRDS = [
  ['oie', 'Oie des neiges', 'Anser caerulescens'], ['bernache', 'Bernache du Canada', 'Branta canadensis'],
  ['grue', 'Grue du Canada', 'Grus canadensis'], ['merlebleu', 'Merlebleu de l’Est', 'Sialia sialis'],
  ['hirondelle', 'Hirondelle bicolore', 'Tachycineta bicolor'], ['colibri', 'Colibri à gorge rubis', 'Archilochus colubris'],
  ['croupion', 'Paruline à croupion jaune', 'Setophaga coronata'], ['rayee', 'Paruline rayée', 'Setophaga striata'], // la première arrivée et la dernière
  ['alouette', 'Alouette hausse-col', 'Eremophila alpestris'], ['arctique', 'Goéland arctique', 'Larus glaucoides'],
  ['harfang', 'Harfang des neiges', 'Bubo scandiacus'], ['buse', 'Buse pattue', 'Buteo lagopus'],
  ['jaseur', 'Jaseur boréal', 'Bombycilla garrulus'], ['plectrophane', 'Plectrophane des neiges', 'Plectrophenax nivalis'],
  ['bruant', 'Bruant hudsonien', 'Spizelloides arborea'], ['sizerin', 'Sizerin flammé', 'Acanthis flammea'],
  ['durbec', 'Durbec des sapins', 'Pinicola enucleator'], ['sarcelle', 'Sarcelle d’hiver', 'Anas crecca'], ['pilet', 'Canard pilet', 'Anas acuta'],
];
/** Oiseau montré d'abord, de janvier à décembre, si les données ne le disent pas. */
const SEASON = ['harfang', 'harfang', 'bernache', 'oie', 'hirondelle', 'colibri', 'colibri', 'colibri', 'croupion', 'oie', 'oie', 'harfang'];
export const birdOf = (date) => SEASON[date.getMonth()];

/** Deux périodes par mois : du 1er au 15, puis le reste. */
export const PERIODS = Array.from({ length: 24 }, (_, i) => i);
export const periodOf = (date) => date.getMonth() * 2 + (date.getDate() > 15 ? 1 : 0);
/** Premier et dernier jour, à midi UTC. Année sans 29 février : les jours GBIF 1 à 365. */
export const daysOf = (period) => {
  const month = Math.floor(period / 2);
  return (period % 2 ? [Date.UTC(2025, month, 16, 12), Date.UTC(2025, month + 1, 0, 12)] : [Date.UTC(2025, month, 1, 12), Date.UTC(2025, month, 15, 12)]).map((t) => new Date(t));
};

/** Un caractère par case : une espace si les observations manquent, sinon la racine de la part, sur TOP. Précis pour les petites parts. */
export const TOP = 56;
const FIRST = 35; // « # » : ni guillemet, ni barre oblique inverse jusqu'à « [ »
export const written = (share, peak) => (share === null ? ' ' : String.fromCharCode(FIRST + Math.round(Math.sqrt(Math.min(1, share / peak)) * TOP)));
const strength = (code) => (code === 32 ? null : (code - FIRST) / TOP);

/** Vérifie le fichier. Une grille abîmée est refusée : une couleur fausse ne se verrait pas. */
export function parseBirds(data) {
  for (const [key] of BIRDS) {
    const bird = data?.birds?.[key];
    if (!(bird?.peak > 0 && bird.peak < 1) || bird.grids?.length !== PERIODS.length || !bird.grids.every((grid) => grid.length === CELLS.cols * CELLS.rows && /^[ #-[]+$/.test(grid))) throw new Error(`oiseaux : ${key} illisible`);
  }
  return data;
}

/** Force de 0 à 1 entre les quatre cases voisines, et part connue de ce voisinage. */
function mix(grid, x, y) {
  const [x0, y0] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
  let [sum, known] = [0, 0];
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const [col, row] = [x0 + i, y0 + j];
    if (col < 0 || row < 0 || col >= CELLS.cols || row >= CELLS.rows) continue;
    const value = strength(grid.charCodeAt(row * CELLS.cols + col));
    const weight = (1 - Math.abs(x - 0.5 - col)) * (1 - Math.abs(y - 0.5 - row));
    if (value !== null) { sum += value * weight; known += weight; }
  }
  return [known ? sum / known : 0, known];
}
const at = (grid, lon, lat) => mix(grid, (lon / DEGREE * RADIUS - edges.left) / SIDE, (edges.top - Math.asinh(Math.tan(lat / DEGREE)) * RADIUS) / SIDE);
/** Part des observations d'oiseaux qui notent cette espèce, ou null si trop peu de gens observent ici. */
export function shareAt({ grids, peak }, period, lon, lat) {
  const [value, known] = at(grids[period], lon, lat);
  return known < 0.5 ? null : value ** 2 * peak;
}
/** « 1 observation sur n », arrondi ; null : presque aucune. */
export function oneIn(share, least = 1 / 2000) {
  if (share < least) return null;
  const n = 1 / share;
  const step = n < 20 ? 1 : n < 100 ? 5 : n < 500 ? 25 : 100;
  return Math.max(1, Math.round(n / step) * step);
}
/** Mois où l'espèce est notée au moins à moitié de son maximum ici : [[premier, dernier]] de 0 à 11. Vide : inconnue ou trop rare. `all` : plus de neuf mois. */
export function bestMonths(bird, lon, lat) {
  const shares = PERIODS.map((period) => shareAt(bird, period, lon, lat));
  const most = Math.max(...shares.map((share) => share ?? 0));
  if (shares.filter((share) => share === null).length > 12 || oneIn(most) === null) return { all: false, spans: [] };
  const good = Array.from({ length: 12 }, (_, month) => Math.max(shares[month * 2] ?? 0, shares[month * 2 + 1] ?? 0) >= most / 2);
  if (good.filter(Boolean).length > 9) return { all: true, spans: [] };
  const spans = [];
  for (let month = 0; month < 12; month++) {
    if (!good[month] || good[(month + 11) % 12]) continue; // une plage commence après un mois calme ; décembre et janvier se suivent
    let end = month;
    while (good[(end + 1) % 12]) end += 1;
    spans.push([month, end % 12]);
  }
  return { all: false, spans };
}

/** Clés des oiseaux notés ici à cette période, les plus près de leur meilleur moment d'abord : `now`, puis `later`, en baisse mais encore notés. `none` : presque jamais notés à cette période, ou trop peu de gens observent ici. */
export function seasonOf(birds, period, lon, lat) {
  const near = new Map(BIRDS.map(([key]) => {
    const shares = PERIODS.map((one) => shareAt(birds[key], one, lon, lat) ?? 0);
    return [key, oneIn(shares[period]) === null ? 0 : shares[period] / Math.max(...shares)];
  }));
  const keys = [...near.keys()].sort((a, b) => near.get(b) - near.get(a));
  return { now: keys.filter((key) => near.get(key) >= 0.25), later: keys.filter((key) => near.get(key) > 0 && near.get(key) < 0.25), none: keys.filter((key) => near.get(key) === 0) };
}

/** Force -> couleur et opacité. Sans couleur : presque aucune observation, ou trop peu de gens pour le dire. */
export const BIRD_SCALE = [[0, [246, 206, 120, 0]], [0.08, [246, 206, 120, 0]], [0.2, [244, 196, 104, 150]], [0.45, [234, 142, 66, 215]], [0.7, [206, 78, 72, 240]], [1, [128, 34, 96, 255]]];
function shade(value) {
  const next = BIRD_SCALE.findIndex(([limit]) => limit > value);
  if (next < 0) return BIRD_SCALE.at(-1)[1];
  const [[low, a], [high, b]] = [BIRD_SCALE[next - 1], BIRD_SCALE[next]];
  return a.map((part, i) => part + (b[i] - part) * (value - low) / (high - low));
}
/** Couleurs RGBA de la boîte, projetées comme la carte. */
export function birdColors(grid, width, height) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [value, known] = mix(grid, (x + 0.5) / width * CELLS.cols, (y + 0.5) / height * CELLS.rows);
      const [r, g, b, a] = shade(value);
      pixels.set([r, g, b, a * Math.min(1, known * 2)], (y * width + x) * 4);
    }
  }
  return pixels;
}

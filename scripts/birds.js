// Écrit public/oiseaux.json : la part des observations d'oiseaux qui notent chaque espèce, par case et par demi-mois.
// Source : EOD – eBird Observation Dataset, publié par GBIF (CC-BY 4.0), https://doi.org/10.15468/aomfnb
// À relancer une fois par an : npm run birds. Environ cinq minutes. Un dossier en argument garde les réponses de GBIF.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BIRDS, CELLS, PERIODS, daysOf, written } from '../public/birds.js';

const YEARS = [2021, 2025];
const DATASET = '4fa7b334-ce0d-4e88-aaae-2e0c138d049e';
const ENOUGH = 300; // observations dans une case et ses voisines, en cinq ans : en dessous, la part ne veut rien dire
const cache = process.argv[2];
if (cache) mkdirSync(cache, { recursive: true });

async function get(url, read) {
  for (let pass = 1; ; pass++) {
    try {
      const response = await fetch(url, { headers: { 'user-agent': 'site-meteo/1.0' }, signal: AbortSignal.timeout(60_000) });
      // GBIF refuse de dessiner une tuile vide : aucune observation, donc aucune case.
      if (response.status === 400 && (await response.clone().text()).startsWith('Tile is missing the expected layer')) return new ArrayBuffer(0);
      if (!response.ok) throw new Error(`réponse ${response.status}`);
      return await response[read]();
    } catch (error) {
      if (pass === 4) throw new Error(`${url} : ${error.message}`);
      await new Promise((resolve) => { setTimeout(resolve, 2000 * pass); });
    }
  }
}

/** Tuile vectorielle de GBIF : un carré par case, avec son nombre d'observations. */
function countsOf(bytes) {
  let at = 0;
  const varint = () => { let [value, shift] = [0, 1]; for (;;) { const byte = bytes[at++]; value += (byte & 127) * shift; if (byte < 128) return value; shift *= 128; } };
  /** Lit les champs d'un message jusqu'à `end`. */
  const fields = (end, use) => {
    while (at < end) {
      const tag = varint();
      if ((tag & 7) === 0) use(tag >> 3, varint());
      else if ((tag & 7) === 2) { const size = varint(); const stop = at + size; use(tag >> 3, stop); at = stop; }
      else throw new Error('tuile inattendue');
    }
  };
  const packed = (end) => { const list = []; while (at < end) list.push(varint()); return list; };
  const [keys, values, features] = [[], [], []];
  let extent = 0;
  fields(bytes.length, (layer, layerEnd) => {
    if (layer !== 3) return;
    fields(layerEnd, (field, end) => {
      if (field === 2) {
        const feature = {};
        fields(end, (part, value) => { if (part === 2) feature.tags = packed(value); if (part === 4) feature.shape = packed(value); });
        features.push(feature);
      } else if (field === 3) keys.push(new TextDecoder().decode(bytes.subarray(at, end)));
      else if (field === 4) { let number = null; fields(end, (kind, value) => { if (kind === 4 || kind === 5) number = value; if (kind === 6) number = value / 2; }); values.push(number); }
      else if (field === 5) extent = end;
    });
  });
  if (features.length && (extent !== 4096 || !keys.includes('total'))) throw new Error('tuile inattendue');
  const signed = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);
  return features.map(({ tags, shape }) => {
    const total = tags.findIndex((key, i) => i % 2 === 0 && keys[key] === 'total');
    return [signed(shape[1]) / 128, signed(shape[2]) / 128, values[tags[total + 1]]]; // premier coin du carré
  });
}

const dayOfYear = (date) => Math.round((date - Date.UTC(2025, 0, 0, 12)) / 86_400_000);
async function read(name, taxon, period) {
  const grid = new Float64Array(CELLS.cols * CELLS.rows);
  for (const tile of [4, 5]) {
    const path = cache && join(cache, `${name}-${period}-${tile}.mvt`);
    let bytes = path && existsSync(path) ? readFileSync(path) : null;
    if (!bytes) {
      const [from, to] = daysOf(period).map(dayOfYear);
      bytes = new Uint8Array(await get(`https://api.gbif.org/v2/map/occurrence/adhoc/4/${tile}/5.mvt?srs=EPSG:3857&datasetKey=${DATASET}${taxon ? `&taxonKey=${taxon}` : ''}&year=${YEARS}&startDayOfYear=${from},${period === 23 ? 366 : to}&bin=square&squareSize=128`, 'arrayBuffer'));
      if (path) writeFileSync(path, bytes);
    }
    for (const [x, y, total] of countsOf(bytes)) {
      if (!(Number.isInteger(x) && Number.isInteger(y) && total > 0)) throw new Error(`${name} ${period} : case inattendue`);
      const [col, row] = [tile * 32 + x - CELLS.west, 5 * 32 + y - CELLS.north];
      if (x >= 0 && x < 32 && y >= 0 && y < 32 && col >= 0 && col < CELLS.cols && row >= 0 && row < CELLS.rows) grid[row * CELLS.cols + col] += total;
    }
  }
  return grid;
}
async function year(name, taxon) {
  const grids = [];
  const left = [...PERIODS];
  await Promise.all(Array.from({ length: 4 }, async () => { while (left.length) { const period = left.shift(); grids[period] = await read(name, taxon, period); } }));
  return grids;
}
/** Somme pondérée des cases voisines et des périodes voisines : le hasard d'une seule sortie s'efface. */
const smooth = (grids) => PERIODS.map((period) => {
  const out = new Float64Array(CELLS.cols * CELLS.rows);
  for (const [step, share] of [[-1, 0.5], [0, 1], [1, 0.5]]) {
    const grid = grids[(period + step + 24) % 24];
    for (let row = 0; row < CELLS.rows; row++) for (let col = 0; col < CELLS.cols; col++) {
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const [x, y] = [col + i, row + j];
        if (x >= 0 && y >= 0 && x < CELLS.cols && y < CELLS.rows) out[row * CELLS.cols + col] += grid[y * CELLS.cols + x] * share * [1, 0.4, 0.15][Math.abs(i) + Math.abs(j)];
      }
    }
  }
  return out;
});

const all = smooth(await year('tous', null));
const birds = {};
for (const [key, name, species] of BIRDS) {
  const { usageKey, matchType } = await get(`https://api.gbif.org/v1/species/match?class=Aves&name=${encodeURIComponent(species)}`, 'json');
  if (matchType !== 'EXACT') throw new Error(`${species} : espèce inconnue de GBIF`);
  const seen = smooth(await year(key, usageKey));
  const shares = seen.map((grid, period) => Array.from(grid, (count, i) => (all[period][i] < ENOUGH ? null : count / all[period][i])));
  // Le haut de l'échelle : dépassé par une case sur 200, pour qu'un seul endroit n'éteigne pas les autres.
  const sorted = shares.flat().filter(Boolean).sort((a, b) => a - b);
  const peak = Number(sorted[Math.floor(sorted.length * 0.995)].toPrecision(3));
  birds[key] = { peak, grids: shares.map((grid) => grid.map((share) => written(share, peak)).join('')) };
  console.log(name, `: au plus ${(peak * 100).toFixed(2)} % des observations`);
}
writeFileSync(join(import.meta.dirname, '../public/oiseaux.json'), JSON.stringify({ years: YEARS, birds }));

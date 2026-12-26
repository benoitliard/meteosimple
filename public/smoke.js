// Fumée prévue près du sol : grille, lecture en un point et couleurs. Sans DOM : le Worker et la carte partagent ces valeurs.
import { latOf, yOf } from './geo.js';

/** Boîte : [ouest, sud, est, nord]. Même grille que le vent. */
export const SMOKE = { box: [-81, 41.5, -62, 53], cols: 228, rows: 200 };
export const SMOKE_BYTES = SMOKE.cols * SMOKE.rows;
/** Un octet par case : (octet / 8)², en µg/m³ de particules fines. Précis dans l'air pur, jusqu'à 1 016 dans la fumée dense. */
export const packed = (value) => Math.min(255, Math.round(Math.sqrt(Math.max(0, value)) * 8));
const unpacked = (byte) => (byte / 8) ** 2;

/** Du moins au plus : [à partir de (µg/m³), mots]. Repères de lecture, pas des seuils officiels. */
export const SMOKE_LEVELS = [[0, 'pas ou peu de fumée'], [10, 'un peu de fumée'], [30, 'fumée modérée'], [60, 'fumée dense'], [120, 'fumée très dense']];
/** µg/m³ -> couleur et opacité. */
export const SMOKE_SCALE = [[3, [240, 222, 160, 0]], [10, [240, 214, 140, 150]], [30, [232, 172, 88, 205]], [60, [208, 116, 62, 230]], [120, [150, 66, 62, 245]], [250, [92, 42, 66, 255]]];

/** Fumée au point, en µg/m³. */
export function smokeAt(grid, lon, lat) {
  const [west, south, east, north] = SMOKE.box;
  const between = (value, top) => Math.max(0, Math.min(top, value));
  const x = between((lon - west) / (east - west) * SMOKE.cols - 0.5, SMOKE.cols - 1);
  const y = between((north - lat) / (north - south) * SMOKE.rows - 0.5, SMOKE.rows - 1);
  const [x0, y0] = [Math.min(Math.floor(x), SMOKE.cols - 2), Math.min(Math.floor(y), SMOKE.rows - 2)];
  const [fx, fy] = [x - x0, y - y0];
  const at = (i, j) => unpacked(grid[(y0 + j) * SMOKE.cols + x0 + i]);
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}
export function smokeShade(value) {
  const next = SMOKE_SCALE.findIndex(([limit]) => limit > value);
  if (next < 0) return SMOKE_SCALE.at(-1)[1];
  if (!next) return [0, 0, 0, 0];
  const [[low, a], [high, b]] = [SMOKE_SCALE[next - 1], SMOKE_SCALE[next]];
  return a.map((part, i) => Math.round(part + (b[i] - part) * (value - low) / (high - low)));
}
/** Couleurs RGBA projetées comme la carte (EPSG:3857), transparentes dans l'air pur. */
export function smokeColors(grid, width, height) {
  const [west, south, east, north] = SMOKE.box;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const [top, bottom] = [yOf(north), yOf(south)];
  for (let y = 0; y < height; y++) {
    const lat = latOf(top + (bottom - top) * (y + 0.5) / height);
    for (let x = 0; x < width; x++) pixels.set(smokeShade(smokeAt(grid, west + (east - west) * (x + 0.5) / width, lat)), (y * width + x) * 4);
  }
  return pixels;
}

/** Distance en km, assez juste à l'échelle de la carte. */
export const kmBetween = ([aLon, aLat], [bLon, bLat]) => Math.hypot((aLon - bLon) * Math.cos((aLat + bLat) / 2 * Math.PI / 180), aLat - bLat) * 111.2;
/** Le point est-il dans cette zone (MultiPolygon GeoJSON) ? */
export function isInside([x, y], { coordinates }) {
  let inside = false;
  for (const ring of coordinates.flat()) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[ax, ay], [bx, by]] = [ring[i], ring[j]];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}

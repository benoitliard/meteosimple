// Fumée prévue près du sol : grille, lecture en un point et couleurs. Sans DOM : le Worker et la carte partagent ces valeurs.
import { latOf, yOf } from './geo.js';

/** Boîte : [ouest, sud, est, nord]. Même grille que le vent. */
export const SMOKE = { box: [-81, 41.5, -56, 63], cols: 300, rows: 374 };
export const SMOKE_BYTES = SMOKE.cols * SMOKE.rows;
/** Un octet par case : (octet / 8)², en µg/m³ de particules fines. Précis dans l'air pur, jusqu'à 1 016 dans la fumée dense. */
export const packed = (value) => Math.min(255, Math.round(Math.sqrt(Math.max(0, value)) * 8));
const unpacked = (byte) => (byte / 8) ** 2;

/** Du moins au plus : [à partir de (µg/m³), mots]. Repères de lecture, pas des seuils officiels. */
export const SMOKE_LEVELS = [[0, 'pas ou peu de fumée'], [10, 'un peu de fumée'], [30, 'fumée modérée'], [60, 'fumée dense'], [120, 'fumée très dense']];
/** µg/m³ -> couleur et opacité. */
export const SMOKE_SCALE = [[3, [240, 222, 160, 0]], [10, [240, 214, 140, 150]], [30, [232, 172, 88, 205]], [60, [208, 116, 62, 230]], [120, [150, 66, 62, 245]], [250, [92, 42, 66, 255]]];

/** Valeur au point, entre les quatre cases voisines. `read` : octet -> valeur. */
export function mixAt(grid, lon, lat, read) {
  const [west, south, east, north] = SMOKE.box;
  const between = (value, top) => Math.max(0, Math.min(top, value));
  const x = between((lon - west) / (east - west) * SMOKE.cols - 0.5, SMOKE.cols - 1);
  const y = between((north - lat) / (north - south) * SMOKE.rows - 0.5, SMOKE.rows - 1);
  const [x0, y0] = [Math.min(Math.floor(x), SMOKE.cols - 2), Math.min(Math.floor(y), SMOKE.rows - 2)];
  const [fx, fy] = [x - x0, y - y0];
  const at = (i, j) => read(grid[(y0 + j) * SMOKE.cols + x0 + i]);
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}
/** Couleur et opacité d'une valeur, entre deux repères de l'échelle. */
export function shadeIn(scale, value) {
  const next = scale.findIndex(([limit]) => limit > value);
  if (next < 0) return scale.at(-1)[1];
  if (!next) return scale[0][1];
  const [[low, a], [high, b]] = [scale[next - 1], scale[next]];
  return a.map((part, i) => Math.round(part + (b[i] - part) * (value - low) / (high - low)));
}
/** Couleurs RGBA projetées comme la carte (EPSG:3857). */
export function colorsOf(width, height, colorAt) {
  const [west, south, east, north] = SMOKE.box;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const [top, bottom] = [yOf(north), yOf(south)];
  for (let y = 0; y < height; y++) {
    const lat = latOf(top + (bottom - top) * (y + 0.5) / height);
    for (let x = 0; x < width; x++) pixels.set(colorAt(west + (east - west) * (x + 0.5) / width, lat), (y * width + x) * 4);
  }
  return pixels;
}
/** Fumée au point, en µg/m³. Transparente dans l'air pur. */
export const smokeAt = (grid, lon, lat) => mixAt(grid, lon, lat, unpacked);
export const smokeShade = (value) => shadeIn(SMOKE_SCALE, value);
export const smokeColors = (grid, width, height) => colorsOf(width, height, (lon, lat) => smokeShade(smokeAt(grid, lon, lat)));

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

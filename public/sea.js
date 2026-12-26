// Couches du fleuve : grilles, lecture en un point et couleurs. Sans DOM : le Worker et la carte partagent ces valeurs.
import { latOf, yOf } from './geo.js';

/** Du port de Québec au golfe, environ 2 km par case. Boîte : [ouest, sud, est, nord]. */
export const SEA = { box: [-71.4, 45.9, -62, 50.8], cols: 340, rows: 260 };
/** Case sans donnée : la terre, ou l'eau que le modèle ne couvre pas. */
export const NONE = 255;
/** Courant : une unité vaut 0,1 km/h. */
export const CURRENT_UNIT = 0.1;

/** `step` et `from` : valeur = from + case × step. `scale` : valeur -> couleur. */
export const KINDS = {
  vagues: { from: 0, step: 0.05, scale: [[0, [198, 226, 240]], [0.5, [122, 190, 216]], [1, [62, 150, 190]], [2, [54, 104, 172]], [3, [92, 70, 160]], [4, [150, 52, 140]], [6, [186, 40, 84]]] },
  glaces: { from: 0, step: 1, scale: [[0, [58, 122, 178]], [10, [112, 184, 214]], [30, [246, 214, 102]], [60, [236, 138, 62]], [90, [190, 52, 74]]] },
  eau: { from: -3, step: 0.125, scale: [[-2, [70, 62, 150]], [0, [58, 104, 186]], [4, [60, 152, 196]], [8, [70, 178, 160]], [12, [142, 190, 88]], [16, [232, 190, 72]], [20, [222, 110, 58]]] },
  courants: { scale: [[0, [92, 124, 184]], [1, [66, 148, 188]], [2, [62, 158, 128]], [4, [190, 172, 52]], [6, [214, 134, 48]], [8, [204, 78, 62]]] },
};
/** Octets d'une heure : le courant a deux nombres par case, vers l'est puis vers le nord. */
export const bytesOf = (kind) => SEA.cols * SEA.rows * (kind === 'courants' ? 2 : 1);

/** Valeur au point : un nombre, ou [vers l'est, vers le nord] en km/h pour le courant. null : aucune donnée. */
/** `least` : part de l'eau autour du point, de 0 à 1, sous laquelle il compte comme la terre. */
export function seaAt(kind, grid, lon, lat, least = 0.01) {
  const [west, south, east, north] = SEA.box;
  const x = (lon - west) / (east - west) * SEA.cols - 0.5;
  const y = (north - lat) / (north - south) * SEA.rows - 0.5;
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const parts = kind === 'courants' ? 2 : 1;
  const sums = [0, 0];
  let total = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const [column, row] = [x0 + i, y0 + j];
    if (column < 0 || row < 0 || column >= SEA.cols || row >= SEA.rows) continue;
    const at = (row * SEA.cols + column) * parts;
    if (parts === 2 ? !grid[at] && !grid[at + 1] : grid[at] === NONE) continue;
    const weight = (1 - Math.abs(x - column)) * (1 - Math.abs(y - row));
    for (let k = 0; k < parts; k++) sums[k] += grid[at + k] * weight;
    total += weight;
  }
  if (total < least) return null;
  return parts === 2 ? sums.map((sum) => sum / total * CURRENT_UNIT) : KINDS[kind].from + sums[0] / total * KINDS[kind].step;
}

export function shadeOf(scale, value) {
  const next = scale.findIndex(([limit]) => limit > value);
  if (next < 0) return scale.at(-1)[1];
  if (!next) return scale[0][1];
  const [[low, a], [high, b]] = [scale[next - 1], scale[next]];
  return a.map((part, i) => Math.round(part + (b[i] - part) * (value - low) / (high - low)));
}
/** Couleurs RGBA projetées comme la carte (EPSG:3857), transparentes sans donnée. */
export function seaColors(kind, grid, width, height) {
  const [west, south, east, north] = SEA.box;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const [top, bottom] = [yOf(north), yOf(south)];
  for (let y = 0; y < height; y++) {
    const lat = latOf(top + (bottom - top) * (y + 0.5) / height);
    for (let x = 0; x < width; x++) {
      const value = seaAt(kind, grid, west + (east - west) * (x + 0.5) / width, lat);
      if (value !== null) pixels.set([...shadeOf(KINDS[kind].scale, Array.isArray(value) ? Math.hypot(...value) : value), 255], (y * width + x) * 4);
    }
  }
  return pixels;
}

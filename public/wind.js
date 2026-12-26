// Grille du vent prévu : lecture en un point et couleurs. Sans DOM. Repris du projet acurite.
import { latOf, yOf } from './geo.js';

/** [ouest, sud, est, nord], colonnes et rangées : mêmes valeurs dans src/wind.ts. */
export const WIND_BOX = [-81, 41.5, -62, 53];
const COLS = 228;
const ROWS = 200;
export const GRID_BYTES = COLS * ROWS * 2;
const [WEST, SOUTH, EAST, NORTH] = WIND_BOX;

const between = (value, top) => Math.max(0, Math.min(top, value));
/** Vent [vers l'est, vers le nord] en km/h, entre les quatre cases voisines. */
export function windAt(grid, lon, lat) {
  const x = between((lon - WEST) / (EAST - WEST) * COLS - 0.5, COLS - 1);
  const y = between((NORTH - lat) / (NORTH - SOUTH) * ROWS - 0.5, ROWS - 1);
  const [x0, y0] = [Math.min(Math.floor(x), COLS - 2), Math.min(Math.floor(y), ROWS - 2)];
  const [fx, fy] = [x - x0, y - y0];
  const i = (y0 * COLS + x0) * 2;
  const mix = (k) => (grid[i + k] * (1 - fx) + grid[i + 2 + k] * fx) * (1 - fy)
    + (grid[i + COLS * 2 + k] * (1 - fx) + grid[i + COLS * 2 + 2 + k] * fx) * fy;
  return [mix(0), mix(1)];
}
/** Direction d'où vient le vent, en degrés. */
export const fromOf = ([east, north]) => (Math.atan2(-east, -north) * 180 / Math.PI + 360) % 360;

/** km/h -> couleur, du calme à la tempête. */
export const SCALE = [
  [0, [92, 124, 184]], [10, [66, 148, 188]], [20, [62, 158, 128]], [30, [106, 168, 72]], [40, [190, 172, 52]],
  [50, [214, 134, 48]], [65, [204, 78, 62]], [80, [168, 52, 112]], [100, [112, 48, 140]],
];
export function colorAt(speed, scale = SCALE) {
  const next = scale.findIndex(([limit]) => limit > speed);
  if (next < 0) return scale.at(-1)[1];
  if (next === 0) return scale[0][1];
  const [[low, a], [high, b]] = [scale[next - 1], scale[next]];
  return a.map((value, i) => Math.round(value + (b[i] - value) * (speed - low) / (high - low)));
}

/** Couleurs RGBA de la région, projetées comme la carte (EPSG:3857). */
export function windColors(grid, width, height) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const [top, bottom] = [yOf(NORTH), yOf(SOUTH)];
  for (let y = 0; y < height; y++) {
    const lat = latOf(top + (bottom - top) * (y + 0.5) / height);
    for (let x = 0; x < width; x++) {
      const [east, north] = windAt(grid, WEST + (EAST - WEST) * (x + 0.5) / width, lat);
      pixels.set([...colorAt(Math.hypot(east, north)), 255], (y * width + x) * 4);
    }
  }
  return pixels;
}

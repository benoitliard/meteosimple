// Ciel noir : clarté artificielle du ciel la nuit, au-dessus de la tête. Sans DOM : partagé avec le Worker et les tests.
// Fichier écrit une fois par an par scripts/ciel.py, d'après les lumières vues par satellite. Une estimation, pas une mesure.
import { latOf, yOf } from './geo.js';

export const YEAR = 2024; // année des lumières
export const DARK_GRID = { box: [-81, 41.5, -56, 63], cols: 1000, rows: 1075 }; // mêmes valeurs dans scripts/ciel.py
const [LOW, HIGH, STEPS] = [5, 20000, 56];
/** [à partir de (µcd/m²), mots, couleur]. Le ciel naturel vaut 174. 13,9 ; 87 ; 688 et 3000 : seuils de Falchi et coll., 2016. 300 : repère à nous. */
export const DARK_LEVELS = [
  [0, 'ciel presque naturel', [9, 16, 34]], [13.9, 'ciel très sombre', [27, 62, 110]], [87, 'ciel sombre', [38, 121, 128]],
  [300, 'Voie lactée pâle', [120, 170, 80]], [688, 'Voie lactée cachée', [240, 180, 60]], [3000, 'ciel de ville', [250, 235, 215]],
];
export const levelOf = (value) => DARK_LEVELS.findLast(([from]) => value >= from);

/** Une case par octet, du nord-ouest au sud-est. */
export function parseDark(data) {
  const { cols, rows } = DARK_GRID;
  if (data?.rows?.length !== rows || !data.rows.every((row) => row.length === cols && /^[#-[]+$/.test(row))) throw new Error('ciel noir illisible');
  const grid = new Uint8Array(cols * rows);
  data.rows.forEach((row, y) => { for (let x = 0; x < cols; x++) grid[y * cols + x] = row.charCodeAt(x) - 35; });
  return grid;
}
/** Rang entre les quatre cases voisines, de 0 à 56. */
function stepAt(grid, lon, lat) {
  const { box: [west, south, east, north], cols, rows } = DARK_GRID;
  const x = Math.max(0, Math.min(cols - 1, (lon - west) / (east - west) * cols - 0.5));
  const y = Math.max(0, Math.min(rows - 1, (north - lat) / (north - south) * rows - 0.5));
  const [x0, y0] = [Math.min(Math.floor(x), cols - 2), Math.min(Math.floor(y), rows - 2)];
  const [fx, fy, i] = [x - x0, y - y0, y0 * cols + x0];
  return (grid[i] * (1 - fx) + grid[i + 1] * fx) * (1 - fy) + (grid[i + cols] * (1 - fx) + grid[i + cols + 1] * fx) * fy;
}
const RATIO = Math.log(HIGH / LOW) / STEPS;
/** Clarté artificielle au point, en µcd/m². */
export const darkAt = (grid, lon, lat) => LOW * Math.exp(stepAt(grid, lon, lat) * RATIO);

/** Couleurs RGBA projetées comme la carte (EPSG:3857), une couleur par palier. */
export function darkColors(grid, width, height) {
  const [west, south, east, north] = DARK_GRID.box;
  const [top, bottom] = [yOf(north), yOf(south)];
  const steps = DARK_LEVELS.map(([from]) => (from ? Math.log(from / LOW) / RATIO : -1));
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    const lat = latOf(top + (bottom - top) * (y + 0.5) / height);
    for (let x = 0; x < width; x++, i += 4) {
      const step = stepAt(grid, west + (east - west) * (x + 0.5) / width, lat);
      let level = steps.length - 1;
      while (step < steps[level]) level -= 1;
      const color = DARK_LEVELS[level][2];
      pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2]; pixels[i + 3] = 255;
    }
  }
  return pixels;
}

// Profondeur du Saint-Laurent, de Montréal au golfe. Sans DOM : partagé avec les tests.
// Fichier écrit une fois par an par scripts/depth.py, d'après la grille GEBCO.
import { latOf, yOf } from './geo.js';

export const DEPTH_YEAR = 2026;
export const DEPTH_GRID = { box: [-74.6, 45.2, -60, 50.4], cols: 3504, rows: 1248 }; // même cadre dans scripts/depth.py
const MARKS = [0]; // profondeur de chaque palier, en m
for (const [limit, step] of [[20, 1], [60, 2], [200, 5], [600, 20]]) while (MARKS.at(-1) < limit) MARKS.push(MARKS.at(-1) + step);
/** [à partir de (m), couleur]. */
export const DEPTH_LEVELS = [
  [0, [208, 236, 243]], [5, [164, 214, 231]], [10, [116, 186, 217]], [20, [70, 150, 202]],
  [50, [44, 114, 180]], [100, [35, 82, 152]], [200, [28, 54, 118]], [300, [16, 29, 76]],
];
const colorOf = (value) => DEPTH_LEVELS.findLast(([from]) => value >= from)[1];

/** Un rang de palier par case, du nord-ouest au sud-est ; 0 : la terre. Chaque ligne donne les écarts avec la case de gauche. */
export function parseDepth(data) {
  const { cols, rows } = DEPTH_GRID;
  if (data?.rows?.length !== rows) throw new Error('profondeurs illisibles');
  const grid = new Uint8Array(cols * rows);
  data.rows.forEach((line, row) => {
    let x = 0;
    let level = 0;
    for (let i = 0; i < line.length; i++) {
      let run = 1;
      if (line[i] === '!') { run = (line.charCodeAt(i + 1) - 35) * 88 + line.charCodeAt(i + 2) - 35; i += 2; }
      else level = (level + line.charCodeAt(i) - 35) % MARKS.length;
      if (!(run > 0 && x + run <= cols && level >= 0)) throw new Error('profondeurs illisibles');
      grid.fill(level, row * cols + x, row * cols + x + run);
      x += run;
    }
    if (x !== cols) throw new Error('profondeurs illisibles');
  });
  return grid;
}

/** Profondeur au point, en m, entre les cases d'eau voisines. null : la terre, ou l'eau hors du Saint-Laurent. */
export function depthAt(grid, lon, lat) {
  const { box: [west, south, east, north], cols, rows } = DEPTH_GRID;
  const x = (lon - west) / (east - west) * cols - 0.5;
  const y = (north - lat) / (north - south) * rows - 0.5;
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  if (x0 < 0 || y0 < 0 || x0 > cols - 2 || y0 > rows - 2) return null;
  const [fx, fy, i] = [x - x0, y - y0, y0 * cols + x0];
  const [a, b, c, d] = [grid[i], grid[i + 1], grid[i + cols], grid[i + cols + 1]];
  if (!a && !b && !c && !d) return null;
  const [p, q, r, s] = [a && (1 - fx) * (1 - fy), b && fx * (1 - fy), c && (1 - fx) * fy, d && fx * fy];
  const total = p + q + r + s;
  return total < 0.01 ? null : (MARKS[a] * p + MARKS[b] * q + MARKS[c] * r + MARKS[d] * s) / total;
}
/** Arrondi honnête : au mètre jusqu'à 20 m, à 5 m jusqu'à 100 m, à 10 m plus bas. */
export function roundDepth(value) {
  const step = value < 20 ? 1 : value < 100 ? 5 : 10;
  return Math.max(1, Math.round(value / step) * step);
}

/** Couleurs RGBA projetées comme la carte (EPSG:3857), une couleur par palier de la légende, transparentes sans donnée. */
export function depthColors(grid, width, height) {
  const [west, south, east, north] = DEPTH_GRID.box;
  const [top, bottom] = [yOf(north), yOf(south)];
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    const lat = latOf(top + (bottom - top) * (y + 0.5) / height);
    for (let x = 0; x < width; x++, i += 4) {
      const value = depthAt(grid, west + (east - west) * (x + 0.5) / width, lat);
      if (value === null) continue;
      const color = colorOf(value);
      pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2]; pixels[i + 3] = 255;
    }
  }
  return pixels;
}

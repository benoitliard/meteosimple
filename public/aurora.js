// Aurores : grille de la NOAA (modèle OVATION), lecture en un point, couleurs et nuit. Sans DOM : le Worker et la carte partagent ces valeurs.
import { colorsOf, shadeIn } from './smoke.js';

/** Un point par degré, du nord-ouest au sud-est. Dépasse un peu la carte, pour lire jusqu'à ses bords. */
export const AURORA = { west: -82, north: 64, cols: 28, rows: 24 };
/** Chances en % -> couleur et opacité. */
export const AURORA_SCALE = [[2, [70, 190, 130, 0]], [10, [70, 200, 130, 130]], [30, [130, 225, 110, 190]], [50, [240, 220, 90, 215]], [75, [240, 140, 60, 230]], [100, [220, 60, 70, 240]]];

/** Chances en % au point, entre les quatre points voisins. */
export function auroraAt(grid, lon, lat) {
  const between = (value, top) => Math.max(0, Math.min(top, value));
  const [x, y] = [between(lon - AURORA.west, AURORA.cols - 1), between(AURORA.north - lat, AURORA.rows - 1)];
  const [x0, y0] = [Math.min(Math.floor(x), AURORA.cols - 2), Math.min(Math.floor(y), AURORA.rows - 2)];
  const [fx, fy] = [x - x0, y - y0];
  const at = (i, j) => grid[(y0 + j) * AURORA.cols + x0 + i];
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}
export const auroraColors = (grid, width, height) => colorsOf(width, height, (lon, lat) => shadeIn(AURORA_SCALE, auroraAt(grid, lon, lat)));

export const DARK = -9; // hauteur du soleil, en degrés : assez noir pour une aurore
const rad = (degrees) => degrees * Math.PI / 180;
/** Hauteur du soleil en degrés, à une fraction de degré près. */
export function sunAltitude(t, [lon, lat]) {
  const days = (t - 946728000) / 86400;
  const mean = rad(357.529 + 0.98560028 * days);
  const along = rad(280.459 + 0.98564736 * days + 1.915 * Math.sin(mean) + 0.02 * Math.sin(2 * mean));
  const tilt = rad(23.439);
  const hour = rad(280.46062 + 360.98564737 * days + lon) - Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along));
  const rise = Math.asin(Math.sin(tilt) * Math.sin(along));
  return Math.asin(Math.sin(rad(lat)) * Math.sin(rise) + Math.cos(rad(lat)) * Math.cos(rise) * Math.cos(hour)) * 180 / Math.PI;
}

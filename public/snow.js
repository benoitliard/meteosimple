// Neige à venir : grille, lecture en un point et couleurs. Sans DOM : le Worker et la carte partagent ces valeurs.
import { SMOKE, colorsOf, mixAt, shadeIn } from './smoke.js';

/** Même boîte et mêmes cases que la fumée et le vent. */
export const SNOW_BYTES = SMOKE.cols * SMOKE.rows;
/** Un octet par case : (octet / 18)², en cm. Précis pour quelques flocons, jusqu'à 200 cm. */
export const packedSnow = (cm) => Math.min(255, Math.round(Math.sqrt(Math.max(0, cm)) * 18));
/** Moins d'un demi-centimètre : la carte reste nue. */
export const SOME = 0.5;
export const SNOW = { scale: [
  [SOME, [176, 214, 240, 0]], [1, [176, 214, 240, 150]], [5, [112, 176, 228, 220]], [10, [64, 128, 212, 240]], [20, [76, 82, 186, 255]], [30, [124, 60, 172, 255]], [40, [182, 54, 144, 255]], [50, [220, 84, 104, 255]], [100, [240, 168, 96, 255]],
] };
export const snowAt = (grid, lon, lat) => mixAt(grid, lon, lat, (byte) => (byte / 18) ** 2);
export const snowColors = (grid, width, height) => colorsOf(width, height, (lon, lat) => shadeIn(SNOW.scale, snowAt(grid, lon, lat)));

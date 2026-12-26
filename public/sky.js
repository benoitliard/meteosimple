// Température et nuages prévus : grille, lecture en un point et couleurs. Sans DOM : le Worker et la carte partagent ces valeurs.
import { SMOKE, colorsOf, mixAt, shadeIn } from './smoke.js';

/** Même boîte et mêmes cases que la fumée et le vent. */
export const SKY_BYTES = SMOKE.cols * SMOKE.rows;
/** Un octet par case : valeur = from + octet × step. `scale` : valeur -> couleur et opacité. */
export const SKY = {
  temperature: { from: -60, step: 0.5, scale: [
    [-40, [92, 42, 120, 255]], [-30, [120, 70, 170, 255]], [-20, [84, 92, 190, 255]], [-10, [66, 138, 208, 255]], [-2, [120, 192, 224, 255]], [0, [186, 222, 226, 255]],
    [2, [138, 196, 150, 255]], [10, [128, 184, 84, 255]], [18, [228, 200, 76, 255]], [25, [228, 138, 56, 255]], [32, [204, 66, 56, 255]], [40, [136, 32, 68, 255]],
  ] },
  nuages: { from: 0, step: 1, scale: [[5, [150, 164, 180, 0]], [30, [150, 164, 180, 90]], [60, [138, 152, 170, 165]], [100, [120, 134, 154, 245]]] },
};
/** Du moins au plus : [à partir de (%), mots]. */
export const CLOUD_LEVELS = [[0, 'ciel dégagé'], [15, 'quelques nuages'], [40, 'ciel partagé'], [70, 'ciel nuageux'], [95, 'ciel couvert']];

export const skyAt = (kind, grid, lon, lat) => mixAt(grid, lon, lat, (byte) => SKY[kind].from + byte * SKY[kind].step);
export const skyColors = (kind, grid, width, height) => colorsOf(width, height, (lon, lat) => shadeIn(SKY[kind].scale, skyAt(kind, grid, lon, lat)));

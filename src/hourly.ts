// Neige et pluie de chaque heure : modèle HRDPS d'Environnement Canada (2,5 km). Il donne le total depuis le début de son calcul : une heure est l'écart entre deux totaux.
import { mixAt } from '../public/smoke.js';
import type { Point } from './places.ts';
import { gridUrl, parseTiff } from './wind.ts';

const HOUR = 3600;
const REACH = 48 * HOUR;
const SPAN = 30; // heures lues : le bulletin en donne 24, et une copie peut avoir quelques heures
export type Total = 'tout' | 'neige';
export const TOTALS: Total[] = ['tout', 'neige'];
const LAYERS: Record<Total, string> = { tout: 'HRDPS.CONTINENTAL_PR', neige: 'HRDPS.CONTINENTAL_SN' };
export const totalUrl = (total: Total, run: number, t: number) => gridUrl(LAYERS[total], run, t);
/** Heures des totaux à lire. Au début du calcul, le total vaut zéro et n'est pas publié. */
export function momentsOf(run: number, now: number): number[] {
  const from = Math.max(run, Math.floor(now / HOUR) * HOUR);
  return Array.from({ length: SPAN + 1 }, (_, i) => from + i * HOUR).filter((t) => t <= run + REACH);
}
/** Total en chaque lieu, en mm d'eau. `null` : hors de la grille. */
export function totalsAt(buffer: ArrayBuffer, points: Point[]): (number | null)[] {
  const grid = parseTiff(buffer);
  return points.map(([lon, lat]) => {
    if (lat > 62.9 || lon < -80.9 || lon > -56.1) return null;
    const v = mixAt(grid, lon, lat, (mm: number) => mm);
    if (!(v > -1 && v < 3000)) throw new Error('quantité impossible');
    return Math.round(v * 100) / 100;
  });
}

/** Une valeur par heure à partir de `from`, pour l'heure qui commence. `snow` en cm, `rain` en mm. */
export interface Pours { from: number; snow: (number | null)[]; rain: (number | null)[] }
/** 1 mm d'eau donne environ 1 cm de neige. Le reste est de la pluie : la pluie verglaçante et le grésil comptent avec elle. */
export function poursOf(times: number[], all: (number | null)[], snowy: (number | null)[]): Pours {
  const each = (totals: (number | null)[]) => times.slice(1).map((_, i) => {
    const [start, end] = [totals[i] ?? null, totals[i + 1] ?? null];
    return start === null || end === null ? null : Math.max(0, end - start);
  });
  const [water, snow] = [each(all), each(snowy)];
  const tidy = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
  return { from: times[0] as number, snow: snow.map(tidy), rain: water.map((v, i) => { const white = snow[i] ?? null; return v === null || white === null ? null : tidy(Math.max(0, v - white)); }) };
}
export interface Pour { snow: number; rain: number }
/** `null` : inconnu, à ne jamais montrer comme un zéro. */
export function pourAt(pours: Pours | null, t: number): Pour | null {
  const i = pours ? Math.floor((t - pours.from) / HOUR) : -1;
  const [snow, rain] = [pours?.snow[i] ?? null, pours?.rain[i] ?? null];
  return snow === null || rain === null ? null : { snow, rain };
}

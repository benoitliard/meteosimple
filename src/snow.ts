// Neige à venir, en centimètres accumulés depuis maintenant. Deux modèles d'Environnement Canada se suivent :
// le HRDPS (2,5 km) pour ses 48 heures, puis le GDPS (15 km) jusqu'à 10 jours. Chacun donne le total depuis le début de son calcul.
import { SNOW_BYTES, packedSnow } from '../public/snow.js';
import { SMOKE } from '../public/smoke.js';
import { gridUrl, timesUrl } from './wind.ts';

const HOUR = 3600;
export type Model = 'fin' | 'mondial';
export const MODELS: Record<Model, { layer: string; every: number; reach: number }> = {
  fin: { layer: 'HRDPS.CONTINENTAL_SN', every: 6 * HOUR, reach: 48 * HOUR },
  mondial: { layer: 'GDPS_15km_Snow-Accum', every: 12 * HOUR, reach: 240 * HOUR },
};
export const snowTimesUrl = (model: Model) => timesUrl(MODELS[model].layer);
export const snowUrl = (model: Model, run: number, t: number) => gridUrl(MODELS[model].layer, run, t);

/** Heure du dernier calcul. */
export function parseSnowRun(xml: string): number {
  const run = Date.parse(/<Dimension name="reference_time"[^>]*default="([^"]+)"/.exec(xml)?.[1] ?? '') / 1000;
  if (!Number.isFinite(run)) throw new Error('aucun calcul de neige');
  return run;
}

/** `wide` : 0 si le modèle mondial manque ; la prévision s'arrête alors à 48 heures. `from` : début du total. */
export interface Plan { fine: number; wide: number; from: number }
export const keyOf = ({ fine, wide, from }: Plan) => `${fine}-${wide}-${from}`;
export function planFrom(key: string): Plan | null {
  const [, fine, wide, from] = /^(\d{10})-(\d{10}|0)-(\d{10})$/.exec(key) ?? [];
  return from ? { fine: Number(fine), wide: Number(wide), from: Number(from) } : null;
}
const START = 3 * HOUR; // le total repart toutes les trois heures : autant de grilles de moins à lire
export function planNow(fine: number, wide: number | null, now: number): Plan {
  if (now - fine > 24 * HOUR) throw new Error('calcul de neige trop ancien');
  return { fine, wide: wide && now - wide < 36 * HOUR && wide <= fine + 12 * HOUR ? wide : 0, from: Math.max(fine, Math.floor(now / START) * START) };
}
const STEP = 12 * HOUR; // minuit et midi, temps universel : le matin et le soir au Québec
const endOf = ({ fine, wide }: Plan) => (wide ? Math.max(wide + MODELS.mondial.reach, fine + MODELS.fin.reach) : fine + MODELS.fin.reach);
export function stepsOf(plan: Plan): number[] {
  const times: number[] = [];
  for (let t = Math.floor(plan.from / STEP) * STEP + STEP; t <= endOf(plan); t += STEP) times.push(t);
  return times;
}
/** Le plan présent, ou un plus ancien qu'une page ouverte lit encore. Toute autre adresse est refusée. */
export const isPlanned = (asked: Plan, now: Plan, t: number): boolean => [0, MODELS.fin.every].includes(now.fine - asked.fine)
  && (asked.wide === 0 || (now.wide > 0 && [0, MODELS.mondial.every].includes(now.wide - asked.wide)))
  && asked.from >= asked.fine && asked.from <= now.from && now.from - asked.from <= 6 * HOUR && asked.from % START === 0 && stepsOf(asked).includes(t);

/** Totaux à ajouter puis à retrancher. Au-delà de 48 h : la fin du modèle fin, puis ce que le modèle mondial ajoute ensuite. */
export function partsOf({ fine, wide, from }: Plan, t: number): { model: Model; run: number; t: number; sign: 1 | -1 }[] {
  const end = fine + MODELS.fin.reach;
  return [
    { model: 'fin' as const, run: fine, t: Math.min(t, end), sign: 1 as const }, { model: 'fin' as const, run: fine, t: from, sign: -1 as const },
    ...(t > end ? [{ model: 'mondial' as const, run: wide, t, sign: 1 as const }, { model: 'mondial' as const, run: wide, t: end, sign: -1 as const }] : []),
  ].filter((part) => part.t > part.run); // au début du calcul, le total vaut zéro
}
/** Millimètres d'eau. Une valeur impossible refuse la grille. */
export function checkSnow(values: Float32Array): Float32Array {
  if (values.length !== SNOW_BYTES || values.some((value) => !(value > -1 && value < 3000))) throw new Error('neige impossible');
  return values;
}
/** Une case du modèle mondial couvre plusieurs des nôtres : la moyenne des voisines efface les carrés. */
export function smooth(values: Float32Array): Float32Array {
  const { cols, rows } = SMOKE;
  const along = (from: Float32Array, step: number, place: (i: number) => number, size: number) => from.map((_, i) => {
    let [sum, count] = [0, 0];
    for (let d = -2; d <= 2; d++) if (place(i) + d >= 0 && place(i) + d < size) { const weight = 3 - Math.abs(d); sum += weight * (from[i + d * step] as number); count += weight; }
    return sum / count;
  });
  return along(along(values, 1, (i) => i % cols, cols), cols, (i) => Math.floor(i / cols), rows);
}
/** 1 mm d'eau donne environ 1 cm de neige : la règle d'usage, et la médiane du modèle. Un octet par case. */
export const packSnow = (grids: { values: Float32Array; sign: 1 | -1 }[]): Uint8Array<ArrayBuffer> => Uint8Array.from({ length: SNOW_BYTES }, (_, i) => packedSnow(grids.reduce((sum, { values, sign }) => sum + sign * (values[i] as number), 0)));

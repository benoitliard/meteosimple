// Neige à venir, en centimètres accumulés depuis maintenant. Deux modèles d'Environnement Canada se suivent :
// le HRDPS (2,5 km) pour ses 48 heures, puis le GDPS (15 km) jusqu'à 10 jours. Chacun donne le total depuis le début de son calcul.
import { SNOW_BYTES, packedSnow } from '../public/snow.js';
import { SMOKE } from '../public/smoke.js';
import type { Amount, Part } from './weather.ts';
import { gridUrl, timesUrl } from './wind.ts';

const HOUR = 3600;
export type Model = 'fin' | 'mondial';
export const MODELS: Record<Model, { layer: string; every: number; reach: number }> = {
  fin: { layer: 'HRDPS.CONTINENTAL_SN', every: 6 * HOUR, reach: 48 * HOUR },
  mondial: { layer: 'GDPS_15km_Snow-Accum', every: 12 * HOUR, reach: 240 * HOUR },
};
export const snowTimesUrl = (model: Model) => timesUrl(MODELS[model].layer);
/** Pluie des deux mêmes modèles, en millimètres. La pluie verglaçante n'en fait pas partie. */
const RAIN: Record<Model, string> = { fin: 'HRDPS.CONTINENTAL_RN', mondial: 'GDPS_15km_Rain-Accum' };
export type Fall = 'neige' | 'pluie';
export const rainTotalUrl = (model: Model, run: number, t: number) => gridUrl(RAIN[model], run, t);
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

/** Quantités de chaque jour du bulletin, d'un matin à l'autre (12 h, temps universel). Le premier jour va de `from` au matin suivant. `null` : inconnu. */
export interface Falls { from: number; ends: number[]; neige: (number | null)[]; pluie: (number | null)[] }
const DAY = 24 * HOUR;
export const endsOf = (from: number): number[] => Array.from({ length: 8 }, (_, i) => (Math.floor((from - DAY / 2) / DAY) + 1 + i) * DAY + DAY / 2);
/** Totaux depuis `from` -> total de chaque jour. */
export const daily = (totals: (number | null)[]): (number | null)[] => totals.map((end, i) => {
  const start = i ? totals[i - 1] ?? null : 0;
  return end === null || start === null ? null : Math.max(0, end - start);
});
/** Une estimation n'a pas la précision du bulletin : à l'unité, puis aux 5 unités. Moins d'une unité ne s'écrit pas. */
export const roughly = (v: number): number => (v < 1 ? 0 : v < 10 ? Math.round(v) : Math.round(v / 5) * 5);
/** 1 mm d'eau donne 1 cm de neige par temps froid, souvent moins quand elle est mouillée : une fourchette dès que le jour atteint 0°. */
export function roughSnow(v: number, high: number | null): string {
  const [low, most] = [roughly(high !== null && high >= 0 ? v * 0.6 : v), roughly(v)];
  return low && low !== most ? `${low} à ${most}` : String(most);
}
/** Estimation des modèles pour ce que le bulletin ne chiffre pas, le jour qui finit à `end`. */
const WET = /neige|pluie|averse|bruine|grésil|verglas|précipitation|orage|flocon/i;
export function guessesOf({ day, night }: { day?: Part; night?: Part }, falls: Falls | null, end: number): Amount[] {
  const said = [day, night].flatMap((part) => part?.amounts ?? []).map(({ kind }) => kind);
  // Le bulletin annonce un temps sec : un modèle seul ne met pas de neige sous « Ensoleillé ».
  const texts = [day, night].map((part) => part?.text).filter(Boolean);
  if (!said.length && texts.length && !texts.some((text) => WET.test(text as string))) return [];
  const at = falls?.ends.indexOf(end) ?? -1;
  return (['neige', 'pluie'] as const).flatMap((kind): Amount[] => {
    const v = falls?.[kind][at] ?? 0;
    return roughly(v) && !said.some((one) => one.startsWith(kind)) ? [{ kind, size: kind === 'neige' ? roughSnow(v, day?.temp ?? null) : String(roughly(v)), unit: kind === 'neige' ? 'cm' : 'mm', about: true, spread: false }] : [];
  });
}

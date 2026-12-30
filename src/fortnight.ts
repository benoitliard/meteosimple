// Graphique de 14 jours : le bulletin officiel d'abord, puis la tendance du modèle d'ensemble d'Environnement Canada (GEPS, 21 calculs, environ 39 km par case).
import { SAP_WORDS, sapOf } from '../public/sap.js';
import type { Sap } from '../public/sap.js';
import { fortnight as draw } from './chart.ts';
import type { Fallen } from './chart.ts';
import { html } from './html.ts';
import type { Html } from './html.ts';
import type { Say } from './lang.ts';
import { zoneOf } from './places.ts';
import type { Place, Point } from './places.ts';
import { guessesOf, roughly } from './snow.ts';
import type { Falls } from './snow.ts';
import { isRecent } from './weather.ts';
import type { Amount, City } from './weather.ts';
import { parseTiff, timesUrl } from './wind.ts';

const DAY = 86400;
export const DAYS = 14;
/** Tout le Québec, le Nord compris. */
const [WEST, SOUTH, EAST, NORTH, COLS, ROWS] = [-81, 44, -56, 63, 75, 57];
/** Le jour finit à 0 h UTC, soit 19 h l'hiver au Québec : le maximum tombe dans le bon jour, et le minimum dans la nuit qui le précède. */
export const LAYERS = {
  high: 'GEPS.DIAG.24_T8.ERC50', highLeast: 'GEPS.DIAG.24_T8.ERC10', highMost: 'GEPS.DIAG.24_T8.ERC90',
  low: 'GEPS.DIAG.24_T7.ERC50', lowLeast: 'GEPS.DIAG.24_T7.ERC10', lowMost: 'GEPS.DIAG.24_T7.ERC90',
  wet: 'GEPS.DIAG.24_PRMM.ERGE1', snow: 'GEPS.DIAG.24_SNMM.ERGE1', wetLeast: 'GEPS.DIAG.24_PRMM.ERC10', wetMost: 'GEPS.DIAG.24_PRMM.ERC90',
} as const;
export type Layer = keyof typeof LAYERS;
export const NAMES = Object.keys(LAYERS) as Layer[];
export const RUNS_URL = timesUrl(LAYERS.high);
/** Dernier calcul de 0 h UTC : celui de midi compte ses jours de midi à midi. */
export function parseMidnight(xml: string): number {
  const run = Date.parse(/<Dimension name="reference_time"[^>]*default="([^"]+)"/.exec(xml)?.[1] ?? '') / 1000;
  if (!Number.isFinite(run)) throw new Error('aucun calcul à 14 jours');
  return Math.floor(run / DAY) * DAY;
}
const iso = (t: number) => new Date(t * 1000).toISOString().replace('.000', '');
/** Pluie et neige : d'un matin à l'autre, comme les quantités du bulletin. La période finit 12 heures plus tard. */
const FALLS: Layer[] = ['wet', 'snow', 'wetLeast', 'wetMost'];
/** Jours à lire, à partir de 1. Le calcul s'arrête après 16 jours. */
export const daysOf = (layer: Layer) => Array.from({ length: DAYS + (FALLS.includes(layer) ? 1 : 2) }, (_, i) => i + 1);
/** `day` : 1 pour les 24 premières heures du calcul, jusqu'à 16. */
export const trendUrl = (layer: Layer, run: number, day: number) => `https://geo.weather.gc.ca/geomet?service=WCS&version=2.0.1&request=GetCoverage&coverageid=${LAYERS[layer]}`
  + `&subsettingcrs=EPSG:4326&outputcrs=EPSG:4326&subset=x(${WEST},${EAST})&subset=y(${SOUTH},${NORTH})&size=x(${COLS})&size=y(${ROWS})`
  + `&format=image/tiff&time=${iso(run + day * DAY + (FALLS.includes(layer) ? DAY / 2 : 0))}&dim_reference_time=${iso(run)}`;
const AMOUNTS: Layer[] = ['wetLeast', 'wetMost'];
/** Une valeur arrondie par lieu, entre les quatre cases voisines. */
export function readTrend(buffer: ArrayBuffer, layer: Layer, points: Point[]): number[] {
  const values = parseTiff(buffer, COLS, ROWS);
  const amount = AMOUNTS.includes(layer);
  const [least, most] = amount ? [-1, 1000] : layer === 'wet' || layer === 'snow' ? [-1, 101] : [-75, 55];
  return points.map(([lon, lat]) => {
    const x = Math.min(Math.max((lon - WEST) / (EAST - WEST) * COLS - 0.5, 0), COLS - 1.001);
    const y = Math.min(Math.max((NORTH - lat) / (NORTH - SOUTH) * ROWS - 0.5, 0), ROWS - 1.001);
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const at = (dx: number, dy: number) => values[(j + dy) * COLS + i + dx] as number;
    const v = (at(0, 0) * (1 - x + i) + at(1, 0) * (x - i)) * (1 - y + j) + (at(0, 1) * (1 - x + i) + at(1, 1) * (x - i)) * (y - j);
    if (!(v > least && v < most)) throw new Error('valeur impossible');
    return (amount ? Math.round(v * 10) / 10 : Math.round(v)) || 0;
  });
}

/** Un lieu : une valeur par jour du calcul, à partir de 1. */
export interface Trend { run: number; values: Record<Layer, (number | null)[]> }
export interface TrendDay { t: number; official: boolean; high: number | null; low: number | null; highs: [number, number] | null; lows: [number, number] | null; wet: number | null; snow: boolean; ice: boolean; amounts: Amount[]; fallen: Fallen[] }
/** Quantités d'un jour, une par sorte : le jour et la nuit s'additionnent. */
export function summed(amounts: Amount[]): Fallen[] {
  const sizes = (size: string) => { const parts = size.split(' à ').map((one) => Number(one.replace(',', '.'))); return [parts[0] as number, parts.at(-1) as number] as const; };
  return ['cm', 'mm'].flatMap((unit) => {
    const same = amounts.filter((one) => one.unit === unit);
    const [low, high] = same.map(({ size }) => sizes(size)).reduce(([a, b], [c, d]) => [a + c, b + d] as const, [0, 0] as const);
    return high ? [{ low, high, unit, snow: unit === 'cm', thin: same.some(({ about }) => about) }] : [];
  });
}
/** Le bulletin passe d'abord. La tendance prend la suite, et donne la probabilité de précipitations de chaque jour. */
export function joined(city: City | null, trend: Trend | null, now: number, zone: string, falls: Falls | null = null): TrendDay[] {
  const today = Date.parse(`${new Intl.DateTimeFormat('fr-CA', { timeZone: zone, dateStyle: 'short' }).format(now * 1000)}T00:00:00Z`) / 1000;
  const first = city && Math.floor((city.issued - 9 * 3600) / DAY) * DAY; // même règle que « Prochains jours »
  return Array.from({ length: DAYS }, (_, i): TrendDay => {
    const date = today + i * DAY;
    const said = first === null ? undefined : city?.days[(date - first) / DAY];
    const day = trend ? (date - trend.run) / DAY + 1 : -1; // le jour 1 finit 24 h après le calcul
    const of = (layer: Layer, d: number) => trend?.values[layer][d] ?? null;
    const range = (least: Layer, most: Layer, d: number): [number, number] | null => { const [a, b] = [of(least, d), of(most, d)]; return a === null || b === null ? null : [a, b]; };
    const wet = of('wet', day);
    const snow = (of('snow', day) ?? 0) * 2 >= (wet ?? 0);
    // Ni neige, ni dégel : même le calcul le plus chaud sur dix reste sous zéro. De la « pluie » à −5° tromperait.
    const ice = !snow && (of('highMost', day) ?? 1) <= 0;
    /** Bulletin : les mêmes quantités que « Prochains jours », d'un matin à l'autre. Tendance : 8 calculs sur 10, à 1 cm de neige par mm d'eau. */
    const later = (): Amount[] => {
      const [low, high] = [roughly(of('wetLeast', day) ?? 0), roughly(of('wetMost', day) ?? 0)];
      return high && (wet ?? 0) >= 10 ? [{ kind: snow ? 'neige' : ice ? 'verglas ou de grésil' : 'pluie', size: low === high ? String(high) : `${low} à ${high}`, unit: snow ? 'cm' : 'mm', about: true, spread: false }] : [];
    };
    const amounts = said ? [...(said.day?.amounts ?? []), ...(said.night?.amounts ?? []), ...guessesOf(said, falls, date + 1.5 * DAY)] : later();
    const rest = { t: date + DAY / 2, wet, snow, ice, amounts, fallen: summed(amounts) };
    // La nuit d'un jour est celle qui le suit, comme au bulletin. Le dernier jour du bulletin n'a souvent pas la sienne.
    const night = said?.night ? { low: said.night.temp, lows: null } : { low: of('low', day + 1), lows: range('lowLeast', 'lowMost', day + 1) };
    if (said) return { ...rest, ...night, official: true, high: said.day?.temp ?? null, highs: null };
    return { ...rest, ...night, official: false, high: of('high', day), highs: range('highLeast', 'highMost', day) };
  });
}

export function fortnightBlock(say: Say, place: Place, city: City | null, trend: Trend | null, now: number, falls: Falls | null = null): Html | null {
  const days = joined(city && isRecent(city, now) ? city : null, trend, now, zoneOf(place.at), falls);
  if (!trend || days.filter(({ official, high }) => !official && high !== null).length < 5) return null; // le bulletin seul est déjà plus haut
  const format = (options: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat(say.locale, { timeZone: 'UTC', ...options }); return (t: number) => f.format(t * 1000); };
  const [short, long, number] = [format({ weekday: 'short' }), format({ weekday: 'long', day: 'numeric', month: 'long' }), format({ day: 'numeric' })];
  const between = ([a, b]: [number, number]) => say('de {a} à {b}', { a: say.degrees(a), b: say.degrees(b) });
  const words = ({ t, high, low, highs, wet, snow, ice, amounts }: TrendDay) => [long(t), high !== null && say('maximum {v}', { v: say.degrees(high) }), highs && between(highs), low !== null && say('minimum {v}', { v: say.degrees(low) }),
    wet !== null && say(snow ? '{v} de probabilité de neige' : ice ? '{v} de probabilité de verglas ou de grésil' : '{v} de probabilité de pluie', { v: say.percent(wet) }), ...amounts.map(say.amount)].filter(Boolean).join(say(', '));
  return html`<div class="hours" dir="ltr" tabindex="0" role="region" aria-label="${say('Tendance sur 14 jours')}"><ul>${days.map((day) => html`<li><span class="soft" aria-hidden="true">${short(day.t)}</span><b aria-hidden="true">${number(day.t)}</b><span class="sr">${words(day)}</span></li>`)}</ul>
${draw(days, say.degrees, say.percent, say.number)}</div>
<p class="keys soft small"><span><i class="high"></i>${say('Maximum')}</span> <span><i class="low"></i>${say('Minimum')}</span> <span><i class="snow"></i>${say('Neige probable')}</span> <span><i class="rain"></i>${say(days.some(({ ice, wet }) => ice && (wet ?? 0) >= 10) ? 'Pluie, verglas ou grésil probable' : 'Pluie probable')}</span></p>
<p class="soft small">${say('Chiffres gras : bulletin officiel. Chiffres minces : tendance d’Environnement Canada, bien moins sûre. La zone pâle contient la température 8 fois sur 10. En bas : probabilité d’au moins 1 mm de pluie ou de neige fondue, d’un matin à l’autre.')} ${say('Puis la quantité, en cm de neige ou en mm de pluie : une estimation des modèles pour les jours du bulletin, puis une fourchette qui la contient 8 fois sur 10. Sans chiffre : moins de 1 cm ou de 1 mm, ou quantité inconnue.')}</p>`;
}

/** Coulée des érables : chaque jour avec la nuit qui le précède. Sans tendance, le bulletin suffit pour une semaine. */
export function sapDays(city: City | null, trend: Trend | null, now: number, zone: string): { t: number; low: number | null; high: number | null; sap: Sap | null }[] {
  const days = joined(city && isRecent(city, now) ? city : null, trend, now, zone);
  return days.map(({ t, high }, i) => {
    // La nuit d'aujourd'hui est passée : le bulletin ne la dit plus, le calcul la garde.
    const low = i ? (days[i - 1] as TrendDay).low : trend?.values.low[(t - DAY / 2 - trend.run) / DAY + 1] ?? null;
    return { t, low, high, sap: sapOf(low, high) };
  });
}
export function sapBlock(say: Say, place: Place, city: City | null, trend: Trend | null, now: number): Html | null {
  const days = sapDays(city, trend, now, zoneOf(place.at));
  const week = days.slice(0, 7).filter(({ sap }) => sap); // sans aucun gel en vue, l'été, la liste ne dirait rien
  if (week.length < 3) return null;
  const name = (t: number, month?: 'long') => (t === days[0]?.t ? say('aujourd’hui') : new Intl.DateTimeFormat(say.locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month }).format(t * 1000));
  const next = week.find(({ sap }) => sap === 'likely');
  const later = days.slice(7).filter(({ sap }) => sap === 'likely').length;
  return html`<p><strong>${!next ? say('Aucune coulée probable d’ici 7 jours.') : say('Prochaine coulée probable : {day}.', { day: name(next.t, 'long') })}</strong></p>
${week.some(({ sap }) => sap !== 'warm') && html`<ul class="facts sap">${week.map(({ t, low, high, sap }) => html`<li><span>${name(t)}</span> ${sap === 'likely' ? html`<b>${say(SAP_WORDS[sap])}</b>` : html`<span>${say(SAP_WORDS[sap as Sap])}</span>`} <span class="soft">${say('nuit {low}, jour {high}', { low: say.degrees(low), high: say.degrees(high) })}</span></li>`)}</ul>`}
${later > 0 && html`<p>${say(later > 1 ? 'La semaine suivante : {n} jours favorables, selon une tendance bien moins sûre.' : 'La semaine suivante : {n} jour favorable, selon une tendance bien moins sûre.', { n: say.number(later) })}</p>`}
<p class="soft small">${say('Notre estimation, et non une mesure : une nuit à −1 °C ou moins, puis un jour à 2 °C ou plus. La nuit est celle qui précède le jour. La neige au sol, le vent, le soleil et l’état des arbres comptent aussi.').replaceAll(' °C', '\u00a0°C')} ${say('Seuils d’après {study}.', { study: 'Skinner et al., 2010' })} ${say('Températures : Environnement Canada.')}</p>`;
}

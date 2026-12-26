// Mesures des stations d'Environnement Canada (SWOB) : visibilité, plafond, humidité, pression et extrêmes de la veille. Sans réseau.
import { distance } from './places.ts';
import type { Point } from './places.ts';
import { NEAR } from './weather.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const HOURLY = ['vis', 'vis-qa', 'avg_vis_pst10mts', 'avg_vis_pst10mts-qa', 'vert_vis', ...[1, 2, 3, 4].flatMap((i) => [`cld_amt_code_${i}`, `cld_bas_hgt_${i}`]), 'rel_hum', 'rel_hum-qa', 'mslp', 'mslp-qa'];
const DAILY = ['max_air_temp_pst24hrs', 'max_air_temp_pst24hrs-qa', 'min_air_temp_pst24hrs', 'min_air_temp_pst24hrs-qa'];
const url = (t: number, names: string[]) => `https://api.weather.gc.ca/collections/swob-realtime/items?${new URLSearchParams({
  f: 'json', limit: '2000', bbox: '-79.8,44.9,-57,62.6', datetime: new Date(t * 1000).toISOString().replace('.000', ''), properties: ['date_tm-value', ...names].join(),
})}`;
/** Relevé de l'heure pile : les stations l'envoient dans le quart d'heure. */
export const hourlyUrl = (now: number) => url(Math.floor((now - HOUR / 4) / HOUR) * HOUR, HOURLY);
/** À 6 h UTC, les extrêmes des 24 dernières heures sont ceux du jour climatique : de 1 h à 1 h, heure de l'Est. */
export const dailyUrl = (now: number) => url(Math.floor((now - 6 * HOUR - HOUR / 3) / DAY) * DAY + 6 * HOUR, DAILY);

/** Plafond en mètres ; « none » : aucun ; null : inconnu. */
export type Ceiling = number | 'none' | null;
/** `most` : la limite de l'appareil, la vue porte peut-être plus loin. */
export interface Hourly { at: Point; t: number; humidity: number | null; pressure: number | null; sight: { km: number; most: boolean } | null; ceiling: Ceiling }
export interface Daily { at: Point; t: number; high: number; low: number }
type Properties = Record<string, unknown>;
const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** Une valeur jugée mauvaise par la source (qualité 0 ou moins) ne sert pas. */
const sound = (p: Properties, name: string) => ((finite(p[`${name}-qa`]) ?? 100) > 0 ? finite(p[name]) : null);

/**
 * Plus basse couche qui, avec celles du dessous, couvre plus de la moitié du ciel. Codes vérifiés avec les bulletins d'aviation du 26 décembre 2026 :
 * 0 à 4, station automatique, couverture totale (dégagé, quelques, épars, fragmenté, couvert) ; 31 à 39, observateur, huitièmes de la couche plus 31.
 */
export function ceilingOf(p: Properties): Ceiling {
  const blind = finite(p.vert_vis);
  if (blind !== null) return blind; // ciel caché : la visibilité verticale en tient lieu
  let eighths = 0;
  for (let i = 1; i <= 4; i++) {
    const [code, height] = [finite(p[`cld_amt_code_${i}`]), finite(p[`cld_bas_hgt_${i}`])];
    if (code === null) return i === 1 || height !== null ? null : 'none';
    if (code >= 31 && code <= 39) eighths += code - 31;
    else if (code < 0 || code > 4) return null;
    if (code <= 4 ? code >= 3 : eighths > 4) return height;
  }
  return 'none';
}

function rows(body: string): { at: Point; t: number; p: Properties }[] {
  const { features } = JSON.parse(body) as { features?: { properties?: Properties; geometry?: { coordinates?: unknown } }[] };
  if (!Array.isArray(features) || !features.length) throw new Error('aucune station');
  return features.flatMap(({ properties: p, geometry }) => {
    const [lon, lat] = (Array.isArray(geometry?.coordinates) ? geometry.coordinates : []).map(finite);
    const t = finite(Date.parse(String(p?.['date_tm-value'])) / 1000);
    return p && lon != null && lat != null && t !== null ? [{ at: [Number(lon.toFixed(3)), Number(lat.toFixed(3))] as Point, t, p }] : [];
  });
}
const SENSOR = 16; // km : les stations automatiques ne voient pas plus loin
export const parseHourly = (body: string): Hourly[] => rows(body).map(({ at, t, p }) => {
  const [seen, sensed, pressure] = [sound(p, 'vis'), sound(p, 'avg_vis_pst10mts'), sound(p, 'mslp')];
  return { at, t, humidity: sound(p, 'rel_hum'), pressure: pressure === null ? null : pressure / 10, sight: seen !== null ? { km: seen, most: false } : sensed !== null ? { km: sensed, most: sensed >= SENSOR } : null, ceiling: ceilingOf(p) };
}).filter(({ humidity, pressure, sight, ceiling }) => humidity !== null || pressure !== null || sight || ceiling !== null);
export const parseDaily = (body: string): Daily[] => rows(body).flatMap(({ at, t, p }) => {
  const [high, low] = [sound(p, 'max_air_temp_pst24hrs'), sound(p, 'min_air_temp_pst24hrs')];
  return high !== null && low !== null && high >= low ? [{ at, t, high, low }] : [];
});

/** Station la plus proche qui a cette mesure. */
function nearest<T extends { at: Point }>(list: T[], at: Point, has: (one: T) => boolean): (T & { away: number }) | null {
  return list.filter(has).map((one) => ({ ...one, away: distance(at, one.at) })).filter(({ away }) => away <= NEAR).sort((a, b) => a.away - b.away)[0] ?? null;
}
export interface Observed { humidity: { value: number; away: number } | null; pressure: { value: number; away: number } | null; sight: { km: number; most: boolean; away: number } | null; ceiling: { value: number | 'none'; away: number } | null; yesterday: { high: number; low: number; away: number } | null }
/** `zone` : fuseau du lieu. Entre minuit et 1 h, le dernier jour climatique n'est pas encore « hier » : rien n'est montré. */
export function observedAt(hourly: Hourly[] | null, daily: Daily[] | null, at: Point, zone: string, now: number): Observed {
  const fresh = (hourly ?? []).filter(({ t }) => now - t < 2.5 * HOUR);
  const day = (t: number) => new Date(t * 1000).toLocaleDateString('en-CA', { timeZone: zone });
  const [humid, pressed, seen, covered] = [nearest(fresh, at, (one) => one.humidity !== null), nearest(fresh, at, (one) => one.pressure !== null), nearest(fresh, at, (one) => one.sight !== null), nearest(fresh, at, (one) => one.ceiling !== null)];
  const last = nearest((daily ?? []).filter(({ t }) => day(t - DAY / 2) === day(now - DAY)), at, () => true);
  return {
    humidity: humid && { value: humid.humidity as number, away: humid.away }, pressure: pressed && { value: pressed.pressure as number, away: pressed.away },
    sight: seen?.sight ? { ...seen.sight, away: seen.away } : null, ceiling: covered && { value: covered.ceiling as number | 'none', away: covered.away },
    yesterday: last && { high: last.high, low: last.low, away: last.away },
  };
}

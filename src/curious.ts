// Pour les curieux : records du jour, neige au sol et comparaison des modèles. Calcul des aurores pour night.ts. Lu après la page, quand la section approche de l'écran.
import { AURORA, DARK, sunAltitude } from '../public/aurora.js';
import { mixAt } from '../public/smoke.js';
export { sunAltitude };
import { factRow, html, icon, missing } from './html.ts';
import type { Html } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { distance, placeOf, slugs, zoneOf } from './places.ts';
import type { Place, Point } from './places.ts';
import { gridUrl, timesUrl } from './wind.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
type Properties = Record<string, unknown>;
interface Feature { properties?: Properties; geometry?: { coordinates?: unknown } }
const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const featuresOf = (body: string): { at: Point; p: Properties }[] => {
  const { features } = JSON.parse(body) as { features?: Feature[] };
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  return features.flatMap(({ properties: p, geometry }) => {
    const [lon, lat] = (Array.isArray(geometry?.coordinates) ? geometry.coordinates : []).map(finite);
    return p && lon != null && lat != null ? [{ at: [lon, lat] as Point, p }] : [];
  });
};
export const closest = <T extends { at: Point }>(list: T[], at: Point, most: number): (T & { away: number }) | null => list.map((one) => ({ ...one, away: distance(at, one.at) }))
  .filter(({ away }) => away <= most).sort((a, b) => a.away - b.away)[0] ?? null;

/* Records quotidiens d'Environnement Canada : des stations « virtuelles », qui mettent bout à bout les stations d'une même ville. */
/** `day` : « 12-26 ». */
export const recordsUrl = (kind: 'temperature' | 'snowfall', day: string) => `https://api.weather.gc.ca/collections/ltce-${kind}/items?${new URLSearchParams({
  f: 'json', limit: '1000', PROVINCE_CODE: 'QC', LOCAL_MONTH: String(Number(day.slice(0, 2))), LOCAL_DAY: String(Number(day.slice(3))),
})}`;
export interface Mark { value: number; year: number }
export interface DayRecord { at: Point; name: string; since: number | null; high: Mark | null; low: Mark | null }
export interface SnowRecord { at: Point; most: Mark }
const mark = (p: Properties, name: string): Mark | null => {
  const [value, year] = [finite(p[name]), finite(p[`${name}_YR`])];
  return value !== null && year !== null ? { value, year } : null;
};
const SMALL = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'sur', 'sous', 'aux', 'à', 'en', 'et']);
/** « BAIE-SAINT-PAUL » -> « Baie-Saint-Paul ». */
export const titled = (text: string) => text.toLocaleLowerCase('fr').replace(/[\p{L}\d]+/gu, (word, i: number) => (i > 0 && SMALL.has(word) ? word : word.charAt(0).toLocaleUpperCase('fr') + word.slice(1)));
export const parseRecords = (body: string): DayRecord[] => featuresOf(body).map(({ at, p }) => {
  const since = [p.MAX_TEMP_RECORD_BEGIN, p.MIN_TEMP_RECORD_BEGIN].map((text) => Number.parseInt(String(text), 10)).filter(Number.isFinite);
  return { at, name: titled(String(p.VIRTUAL_STATION_NAME_F ?? '')), since: since.length ? Math.max(...since) : null, high: mark(p, 'RECORD_HIGH_MAX_TEMP'), low: mark(p, 'RECORD_LOW_MIN_TEMP') };
}).filter(({ name, high, low }) => name && (high || low));
export const parseSnowRecords = (body: string): SnowRecord[] => featuresOf(body).flatMap(({ at, p }) => { const most = mark(p, 'RECORD_SNOWFALL'); return most && most.value > 0 ? [{ at, most }] : []; });

/* Neige au sol : relevé automatique des stations, comparé à la même heure hier. */
export const groundUrl = (t: number) => `https://api.weather.gc.ca/collections/swob-realtime/items?${new URLSearchParams({
  f: 'json', limit: '2000', bbox: '-79.8,44.9,-57,62.6', datetime: new Date(t * 1000).toISOString().replace('.000', ''),
  properties: ['avg_snw_dpth_pst5mts', 'avg_snw_dpth_pst5mts-qa', 'snw_dpth', 'snw_dpth-qa'].join(),
})}`;
/** Heure pile que les stations ont eu le temps d'envoyer. */
export const groundTime = (now: number) => Math.floor((now - HOUR / 3) / HOUR) * HOUR;
export interface Ground { at: Point; cm: number; change: number | null }
function depths(body: string): Map<string, { at: Point; cm: number }> {
  const list = new Map<string, { at: Point; cm: number }>();
  for (const { at, p } of featuresOf(body)) {
    // Une valeur jugée mauvaise par la source (qualité 0 ou moins) ne sert pas.
    const cm = ['avg_snw_dpth_pst5mts', 'snw_dpth'].map((name) => ((finite(p[`${name}-qa`]) ?? 100) > 0 ? finite(p[name]) : null)).find((value) => value !== null) ?? null;
    if (cm !== null && cm > -3 && cm < 600) list.set(at.map((v) => v.toFixed(2)).join(), { at, cm: Math.max(0, cm) });
  }
  return list;
}
export function parseGround(today: string, yesterday: string): Ground[] {
  const before = depths(yesterday);
  const list = [...depths(today)].map(([key, { at, cm }]) => ({ at, cm, change: before.has(key) ? cm - (before.get(key) as { cm: number }).cm : null }));
  if (!list.length) throw new Error('aucune hauteur de neige');
  return list;
}

/* Aurores boréales : indice Kp prévu par la NOAA (domaine public), par tranches de trois heures. */
export const KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';
export interface Kp { t: number; kp: number }
export function parseKp(body: string): Kp[] {
  const rows = JSON.parse(body) as { time_tag?: string; kp?: unknown }[];
  if (!Array.isArray(rows)) throw new Error('réponse inattendue');
  const list = rows.flatMap(({ time_tag: time, kp }) => { const t = Date.parse(`${time}Z`) / 1000; const value = finite(kp); return Number.isFinite(t) && value !== null && value >= 0 && value <= 9 ? [{ t, kp: value }] : []; });
  if (!list.length) throw new Error('aucun indice Kp');
  return list;
}
/** Chances de voir une aurore dans l'heure qui vient, en % : grille mondiale d'un degré, coupée autour du Québec. */
export const AURORA_URL = 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json';
export interface Aurora { t: number; grid: number[] }
export function parseAurora(body: string): Aurora {
  const { 'Forecast Time': time, coordinates } = JSON.parse(body) as { 'Forecast Time'?: string; coordinates?: [number, number, number][] };
  const t = Date.parse(time ?? '') / 1000;
  if (!Number.isFinite(t) || !Array.isArray(coordinates)) throw new Error('réponse inattendue');
  const grid = new Array<number>(AURORA.cols * AURORA.rows).fill(-1);
  for (const [lon, lat, value] of coordinates) {
    const [x, y] = [lon - 360 - AURORA.west, AURORA.north - lat];
    if (x >= 0 && x < AURORA.cols && y >= 0 && y < AURORA.rows) grid[y * AURORA.cols + x] = value;
  }
  if (!grid.every((value) => value >= 0 && value <= 100)) throw new Error('grille des aurores incomplète');
  return { t, grid };
}
const rad = (degrees: number) => degrees * Math.PI / 180;
/** Latitude comptée depuis le pôle magnétique (dipôle de 2025) : les aurores suivent celle-là, pas la latitude des cartes. */
export const magneticLatitude = ([lon, lat]: Point) => Math.asin(Math.sin(rad(lat)) * Math.sin(rad(80.8)) + Math.cos(rad(lat)) * Math.cos(rad(80.8)) * Math.cos(rad(lon + 72.8))) * 180 / Math.PI;
/** Bord sud de l'ovale selon la NOAA : 66,5 degrés à Kp 0, environ 2 degrés plus bas par point. Au nord, une aurore se voit encore à quelques degrés de là. */
const edge = (kp: number) => 66.5 - 2.05 * kp;
const SEEN_FROM = 3; // prudent : une aurore faible ne se voit pas de plus loin
export const kpNeeded = (at: Point) => Math.max(0, Math.ceil((66.5 - SEEN_FROM - magneticLatitude(at)) / 2.05));
export type Chance = 'peu probables' | 'possibles, bas vers le nord' | 'possibles, haut dans le ciel';
export const chanceAt = (at: Point, kp: number): Chance => {
  const lat = magneticLatitude(at);
  return lat >= edge(kp) ? 'possibles, haut dans le ciel' : lat >= edge(kp) - SEEN_FROM ? 'possibles, bas vers le nord' : 'peu probables';
};
export interface Night { t: number; kp: number; chance: Chance }
/** Le meilleur moment de chacune des trois prochaines nuits. `t` : milieu de la tranche, ou l'heure noire la plus proche. */
export function nightsOf(list: Kp[], at: Point, now: number): Night[] {
  const nights = new Map<string, Night>();
  const zone = zoneOf(at);
  const evening = new Intl.DateTimeFormat('en-CA', { timeZone: zone });
  for (const { t, kp } of list) {
    const dark = [1.5, 0.5, 2.5].map((h) => t + h * HOUR).find((hour) => hour > now - HOUR && sunAltitude(hour, at) < DARK);
    if (dark === undefined) continue;
    const night = evening.format((dark - DAY / 2) * 1000); // la nuit porte le nom du soir
    if ((nights.get(night)?.kp ?? -1) < kp) nights.set(night, { t: dark, kp, chance: chanceAt(at, kp) });
  }
  return [...nights.values()].sort((a, b) => a.t - b.t).slice(0, 3);
}

/* Modèles d'Environnement Canada : la même heure, quatre calculs. */
export const RIVALS = {
  hrdps: { layer: 'HRDPS.CONTINENTAL_TT', rain: 'HRDPS.CONTINENTAL_PR', reach: 48 * HOUR, name: 'HRDPS', about: 'fin, 2 jours', page: 'nwp_hrdps/readme_hrdps' },
  rdps: { layer: 'RDPS_10km_AirTemp_2m', rain: 'RDPS_10km_Precip-Accum', reach: 84 * HOUR, name: 'RDPS', about: 'régional, 3 jours', page: 'nwp_rdps/readme_rdps' },
  gdps: { layer: 'GDPS_15km_AirTemp_2m', rain: 'GDPS_15km_Precip-Accum', reach: 240 * HOUR, name: 'GDPS', about: 'mondial, 10 jours', page: 'nwp_gdps/readme_gdps' },
  geml: { layer: 'GDPS-GEML_25km_AirTemp_2m', rain: null, // GEML ne publie pas de précipitations
    reach: 240 * HOUR, name: 'GEML', about: 'intelligence artificielle, 10 jours', page: 'nwp_gdps/readme_gdps-geml-datamart' },
} as const;
export type Rival = keyof typeof RIVALS;
export const rivalTimesUrl = (rival: Rival) => timesUrl(RIVALS[rival].layer);
export const rivalUrl = (rival: Rival, run: number, t: number) => gridUrl(RIVALS[rival].layer, run, t);
/** 18 h, temps universel : le début de l'après-midi au Québec. Tous les modèles calculent cette heure. */
export function afternoons(now: number): number[] {
  const first = Math.ceil((now - 18 * HOUR) / DAY) * DAY + 18 * HOUR;
  return Array.from({ length: 5 }, (_, i) => first + i * DAY);
}
/** Total de pluie et de neige fondue depuis le début du calcul, en millimètres. */
export const rainUrl = (layer: string, run: number, t: number) => gridUrl(layer, run, t);
/** Bornes des jours de précipitations : 12 h, temps universel (7 h l'hiver). Le premier jour commence avant chaque calcul ou avec lui : les modèles couvrent la même période. */
export const mornings = (days: number[]) => [...days, (days.at(-1) ?? 0) + DAY].map((t) => t - 6 * HOUR);
/** Totaux aux bornes -> total de chaque jour. */
export const perDay = (totals: (number | null)[]) => totals.slice(1).map((end, i) => { const start = totals[i] ?? null; return end === null || start === null ? null : Math.max(0, Math.round((end - start) * 10) / 10); });
/** Une valeur par lieu : une seule lecture sert à tout le Québec. */
export function sample(values: Float32Array, points: Point[], [least, most]: [number, number] = [-80, 60]): number[] {
  return points.map(([lon, lat]) => {
    if (lat > 62.9 || lon < -80.9 || lon > -56.1) return Number.NaN;
    const value = mixAt(values, lon, lat, (degrees: number) => degrees);
    if (!(value > least && value < most)) throw new Error('valeur impossible');
    return Math.round(value * 10) / 10;
  });
}
export interface Compared { rival: Rival; run: number; temps: (number | null)[]; rains: (number | null)[] | null }

export interface Curious {
  records: DayRecord[] | null; snowRecords: SnowRecord[] | null; high: number | null;
  ground: Ground[] | null; days: number[]; models: Compared[];
}
/** Où la neige au sol a le plus monté depuis hier : le bilan d'une tempête, par municipalité. */
export function risen(list: Ground[]): { name: string; change: number }[] {
  const places = slugs().map(placeOf).filter((place) => place !== null);
  const found = new Map<string, number>();
  for (const { at, change } of list.filter((one) => (one.change ?? 0) >= 3 && (one.change ?? 0) < 100).sort((a, b) => (b.change as number) - (a.change as number))) {
    const near = places.reduce((best, one) => (distance(at, one.at) < distance(at, best.at) ? one : best));
    if (distance(at, near.at) < 25 && !found.has(near.name)) found.set(near.name, change as number); // plus loin, le nom tromperait
  }
  return [...found].slice(0, 5).map(([name, change]) => ({ name, change }));
}
const NEAR_RECORD = 60; // km
const NEAR_GROUND = 40;
export const recordsAt = (known: Curious, at: Point) => {
  const record = closest(known.records ?? [], at, NEAR_RECORD);
  return record && { ...record, snow: known.snowRecords?.find((one) => one.at.join() === record.at.join())?.most ?? null };
};
export const groundAt = (known: Curious, at: Point) => closest(known.ground ?? [], at, NEAR_GROUND);

/** Fragment lu par public/app.js. Une source muette se dit ; elle ne cache pas les autres. */
export function curiousBlock(say: Say, place: Place, known: Curious, now: number): Html {
  const zone = zoneOf(place.at);
  const time = clock(say, zone, now);
  const date = new Intl.DateTimeFormat(say.locale, { timeZone: zone, day: 'numeric', month: 'long' });
  const degrees = (v: number) => say('{v} °C', { v: say.number(v, 1) });
  const record = recordsAt(known, place.at);
  const marked = (name: string, one: Mark | null, unit: (v: number) => string) => one && factRow(name, unit(one.value), say('en {year}', { year: String(one.year) }));
  const today = known.high !== null && record?.high ? known.high - record.high.value : null;
  const records = html`<section><h3>${say('Records du {date}', { date: date.format(now * 1000) })}</h3>${!known.records ? missing(say('Les records sont indisponibles pour le moment.')) : !record ? missing(say('Aucune station à moins de {km} km n’a de records.', { km: say.number(NEAR_RECORD) }))
    : html`<ul class="facts">${marked(say('Le plus chaud'), record.high, degrees)}${marked(say('Le plus froid'), record.low, degrees)}${marked(say('Le plus de neige'), record.snow, (v) => say('{v} cm', { v: say.number(v, v % 1 ? 1 : 0) }))}</ul>
${today !== null && today >= -1 && html`<p class="ahead">${say(today >= 0 ? 'Prévu aujourd’hui : {v}. Le record de chaleur peut tomber.' : 'Prévu aujourd’hui : {v}. C’est tout près du record de chaleur.', { v: degrees(known.high as number) })}</p>`}
<p class="soft">${say(record.since ? 'Stations de {name}, à {km} km, depuis {year}.' : 'Stations de {name}, à {km} km.', { name: record.name, km: say.number(record.away), year: String(record.since) })}</p>`}</section>`;

  const here = groundAt(known, place.at);
  const moved = (change: number | null) => (change === null ? null : Math.abs(change) < 1 ? say('comme hier') : say(change > 0 ? '{v} cm de plus qu’hier' : '{v} cm de moins qu’hier', { v: say.number(Math.abs(change)) }));
  const snowy = Boolean(known.ground?.some(({ cm }) => cm >= 1));
  const top = risen(known.ground ?? []);
  const ground = known.ground && !snowy ? null : html`<section><h3>${say('Neige au sol')}</h3>${!known.ground ? missing(say('La hauteur de neige est indisponible pour le moment.')) : !here ? missing(say('Aucune station à moins de {km} km ne mesure la neige au sol.', { km: say.number(NEAR_GROUND) }))
    : html`<ul class="facts">${factRow(say('Station à {km} km', { km: say.number(here.away) }), say('{v} cm', { v: say.number(here.cm) }), moved(here.change))}</ul>
<p class="soft">${say('Mesure automatique. Le vent et le tassement la changent aussi : ce n’est pas la neige tombée.')}</p>`}
${top.length > 0 && html`<p><strong>${say('Où elle a le plus monté au Québec depuis hier')}</strong></p><ul class="facts">${top.map(({ name, change }) => factRow(name, say('+{v} cm', { v: say.number(change) })))}</ul>`}</section>`;

  const shown = known.models.filter(({ temps }) => temps.some((v) => v !== null));
  const short = new Intl.DateTimeFormat(say.locale, { timeZone: zone, weekday: 'short' });
  const wet = known.models.flatMap((one) => (one.rains?.some((v) => v !== null) ? [{ ...one, rains: one.rains }] : []));
  const rows = (label: string, list: { rival: Rival; values: (number | null)[] }[], digits: number, full: boolean) => {
    const gap = (i: number) => { const column = list.map(({ values }) => values[i] ?? null).filter((v) => v !== null); return column.length < 2 ? '–' : say.number(Math.max(...column) - Math.min(...column), digits); };
    return html`<div class="scroll" tabindex="0" role="region" aria-label="${label}"><table><thead><tr><th scope="col"><span class="sr">${say('Modèle')}</span></th>${known.days.map((t) => html`<th scope="col">${short.format(t * 1000)}</th>`)}</tr></thead>
<tbody>${list.map(({ rival, values }) => html`<tr><th scope="row">${full ? html`<a class="out" href="https://eccc-msc.github.io/open-data/${say.official}/msc-data/${RIVALS[rival].page}/" rel="noopener">${RIVALS[rival].name}${icon('out')}</a> <span class="soft">${say(RIVALS[rival].about)}</span>` : RIVALS[rival].name}</th>${known.days.map((_, i) => html`<td>${values[i] == null ? '–' : say.number(values[i])}</td>`)}</tr>`)}
<tr class="gap"><th scope="row">${say('Écart')}</th>${known.days.map((_, i) => html`<td>${gap(i)}</td>`)}</tr></tbody></table></div>`;
  };
  const models = html`<section class="wide"><h3>${say('Les modèles sont-ils d’accord ?')}</h3>${shown.length < 2 ? missing(say('La comparaison des modèles est indisponible pour le moment.'))
    : html`<p class="soft">${say('Température prévue vers {hour}, en °C.', { hour: time.hour(known.days[0] as number) })}</p>
${rows(say('Comparaison des modèles'), shown.map(({ rival, temps }) => ({ rival, values: temps })), 1, true)}
${wet.length > 1 && html`<p class="soft">${say('Pluie et neige fondue, en mm, de {hour} à la même heure le lendemain. Pour la neige, 1 mm donne environ 1 cm. GEML n’en donne pas.', { hour: time.hour((known.days[0] as number) - 6 * HOUR) })}</p>
${rows(say('Comparaison des précipitations'), wet.map(({ rival, rains }) => ({ rival, values: rains })), 0, false)}`}
<p class="soft">${say('Quatre calculs d’Environnement Canada pour la même heure. Un petit écart : la prévision est solide. Un grand écart : elle peut encore changer.')}</p>`}</section>`;
  return html`${records}${ground}${models}`;
}

// Historique des stations d'Environnement Canada dans D1 : relevé chaque heure, lu par le serveur MCP et la section « Derniers jours ».
import { titled } from './curious.ts';
import { html, icon, missing as unknown } from './html.ts';
import type { Html } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { distance, zoneOf } from './places.ts';
import type { Place, Point } from './places.ts';
import { message } from './source.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const BACK = 28 * DAY; // la source garde 30 jours : les heures manquées sont reprises
const PER_RUN = 4; // heures lues à la fois, pour ménager la source et le forfait
const KEPT = 366 * DAY; // mesures à l'heure ; les bilans par jour restent
const FEW = 100; // stations : en dessous, l'heure est incomplète
const REACH = 40; // km

const NAMES = {
  temp: ['air_temp'], high: ['max_air_temp_pst1hr'], low: ['min_air_temp_pst1hr'], humidity: ['rel_hum'], wind: ['avg_wnd_spd_10m_pst10mts'],
  gust: ['max_wnd_spd_10m_pst1hr', 'max_pk_wnd_spd_10m_pst1hr'], pressure: ['mslp'], rain: ['pcpn_amt_pst1hr', 'rnfl_amt_pst1hr'], snow: ['avg_snw_dpth_pst5mts', 'snw_dpth'],
} as const;
type Name = keyof typeof NAMES;
const FIELDS = Object.keys(NAMES) as Name[];
/** Une valeur hors de ces bornes est une panne d'appareil. */
const BOUNDS: Record<Name, [number, number]> = { temp: [-60, 50], high: [-60, 50], low: [-60, 50], humidity: [0, 100], wind: [0, 250], gust: [0, 300], pressure: [900, 1080], rain: [0, 150], snow: [0, 600] };
export const readingsUrl = (t: number) => `https://api.weather.gc.ca/collections/swob-realtime/items?${new URLSearchParams({
  f: 'json', limit: '2000', bbox: '-79.8,44.9,-57,62.6', datetime: new Date(t * 1000).toISOString().replace('.000', ''),
  properties: ['msc_id-value', 'stn_nam-value', ...FIELDS.flatMap((name) => NAMES[name].flatMap((source) => [source, `${source}-qa`]))].join(),
})}`;

export interface Reading { id: string; name: string; at: Point; values: Record<Name, number | null> }
/** Une station peut envoyer deux relevés pour la même heure (automatique et observateur) : ils se complètent. */
export function parseReadings(body: string): Reading[] {
  const { features } = JSON.parse(body) as { features?: { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown[] } }[] };
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  const found = new Map<string, Reading>();
  for (const { properties: p, geometry } of features) {
    const [lon, lat] = geometry?.coordinates ?? [];
    const id = p?.['msc_id-value'];
    if (!p || typeof id !== 'string' || !id || typeof lon !== 'number' || typeof lat !== 'number') continue;
    const one = found.get(id) ?? { id, name: String(p['stn_nam-value'] ?? ''), at: [Number(lon.toFixed(3)), Number(lat.toFixed(3))] as Point, values: Object.fromEntries(FIELDS.map((name) => [name, null])) as Reading['values'] };
    for (const name of FIELDS) {
      const [least, most] = BOUNDS[name];
      one.values[name] ??= NAMES[name].map((source) => {
        const [value, quality] = [p[source], p[`${source}-qa`]];
        return typeof value === 'number' && value >= least && value <= most && !(typeof quality === 'number' && quality <= 0) ? value : null;
      }).find((value) => value !== null) ?? null;
    }
    found.set(id, one);
  }
  return [...found.values()].filter(({ values }) => values.temp !== null);
}

/** Jour climatique d'une heure : 6 h UTC ferme la journée de la veille. */
export const dayOf = (t: number) => new Date((t - 6 * HOUR - 1) * 1000).toISOString().slice(0, 10);
const startOf = (day: string) => Date.parse(`${day}T06:00:00Z`) / 1000;
/** Heures à lire : la dernière, puis les manquantes, de la plus récente à la plus vieille. */
export function missing(known: Set<number>, now: number): number[] {
  const last = Math.floor((now - HOUR / 3) / HOUR) * HOUR; // les stations envoient dans le quart d'heure
  return Array.from({ length: BACK / HOUR }, (_, i) => last - i * HOUR).filter((t) => !known.has(t)).slice(0, PER_RUN);
}

/** Relevé de l'heure. Une lecture ratée n'est pas notée : la suivante la reprend. */
export async function collect(db: D1Database, now: number, read: (url: string) => Promise<string>): Promise<void> {
  const { results } = await db.prepare('SELECT t FROM reads WHERE t > ?').bind(now - BACK - DAY).all<{ t: number }>();
  const days = new Set<string>();
  for (const t of missing(new Set(results.map((row) => row.t)), now)) {
    try {
      const list = parseReadings(await read(readingsUrl(t)));
      if (list.length < FEW && now - t < DAY) throw new Error(`seulement ${list.length} stations`); // plus tard, la source ne se complétera plus
      await db.batch([
        db.prepare(`INSERT INTO stations SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3 FROM json_each(?) WHERE true
          ON CONFLICT (id) DO UPDATE SET name = excluded.name, lon = excluded.lon, lat = excluded.lat WHERE name <> excluded.name OR lon <> excluded.lon OR lat <> excluded.lat`).bind(JSON.stringify(list.map(({ id, name, at }) => [id, name, ...at]))),
        db.prepare(`INSERT OR IGNORE INTO hours SELECT value ->> 0, ?, ${FIELDS.map((_, i) => `value ->> ${i + 1}`).join()} FROM json_each(?)`).bind(t, JSON.stringify(list.map(({ id, values }) => [id, ...FIELDS.map((name) => values[name])]))),
        db.prepare('INSERT OR REPLACE INTO reads VALUES (?, ?)').bind(t, list.length),
      ]);
      days.add(dayOf(t));
    } catch (error) {
      console.error(JSON.stringify({ message: 'relevé manqué', heure: new Date(t * 1000).toISOString(), error: message(error) }));
    }
  }
  const over = [...days].filter((day) => startOf(day) + DAY <= now);
  await db.batch([
    // CROSS JOIN : une recherche par station, au lieu de lire toute la table.
    ...over.map((day) => db.prepare(`INSERT OR REPLACE INTO days
      SELECT h.station, ?1, MAX(COALESCE(h.high, h.temp)), MIN(COALESCE(h.low, h.temp)), MAX(h.gust), CASE WHEN COUNT(h.rain) >= 22 THEN ROUND(SUM(h.rain), 1) END, MAX(CASE WHEN h.t = ?3 THEN h.snow END), COUNT(*)
      FROM stations s CROSS JOIN hours h ON h.station = s.id AND h.t > ?2 AND h.t <= ?3 GROUP BY h.station HAVING COUNT(*) >= 20`).bind(day, startOf(day), startOf(day) + DAY)),
    db.prepare('DELETE FROM hours WHERE station IN (SELECT id FROM stations) AND t < ?').bind(now - KEPT),
    db.prepare('DELETE FROM reads WHERE t < ?').bind(now - KEPT),
  ]);
}

export interface PastHour { t: number; temp: number; humidity: number | null; wind: number | null; gust: number | null; pressure: number | null; rain: number | null; snow: number | null }
export interface PastDay { day: string; high: number; low: number; gust: number | null; rain: number | null; snow: number | null; hours: number }
export interface Past { since: number | null; station: { name: string; away: number } | null; days: PastDay[]; hours: PastHour[] }
/** `from` et `to` : jours compris. La station la plus proche qui a des mesures dans la période. */
export async function pastOf(db: D1Database, at: Point, from: string, to: string, hourly: boolean): Promise<Past> {
  const [stations, first] = await db.batch<Record<string, unknown>>([db.prepare('SELECT id, name, lon, lat FROM stations'), db.prepare('SELECT MIN(t) AS t FROM reads')]) as [D1Result, D1Result];
  const near = (stations.results as { id: string; name: string; lon: number; lat: number }[]).map((one) => ({ ...one, away: distance(at, [one.lon, one.lat]) })).filter(({ away }) => away <= REACH).sort((a, b) => a.away - b.away).slice(0, 4);
  const since = (first.results[0] as { t: number | null } | undefined)?.t ?? null;
  for (const { id, name, away } of near) {
    const { results } = await (hourly
      ? db.prepare('SELECT t, temp, humidity, wind, gust, pressure, rain, snow FROM hours WHERE station = ? AND t > ? AND t <= ? ORDER BY t').bind(id, startOf(from), startOf(to) + DAY)
      : db.prepare('SELECT day, high, low, gust, rain, snow, hours FROM days WHERE station = ? AND day BETWEEN ? AND ? ORDER BY day').bind(id, from, to)).all();
    if (results.length) return { since, station: { name, away }, days: hourly ? [] : results as unknown as PastDay[], hours: hourly ? results as unknown as PastHour[] : [] };
  }
  return { since, station: null, days: [], hours: [] };
}

const SHOWN = 7; // jours
export interface Week { id: string; name: string; at: Point; days: PastDay[] }
/** Les derniers jours complets de toutes les stations. Une seule lecture sert à tous les lieux : le coût ne suit pas le nombre de visiteurs. */
export async function weekOf(db: D1Database, now: number): Promise<Week[]> {
  const today = startOf(dayOf(now)); // fin de la dernière journée complète
  // Le rattrapage remonte le temps : la plus vieille journée peut être lue à moitié. Son maximum serait faux.
  const first = (await db.prepare('SELECT MIN(t) AS t FROM reads').all<{ t: number | null }>()).results[0]?.t ?? now;
  const whole = dayOf(first + DAY - HOUR);
  const from = dayOf(today - (SHOWN - 1) * DAY);
  const { results } = await db.prepare(`SELECT s.id, s.name, s.lon, s.lat, d.day, d.high, d.low, d.gust, d.rain, d.snow, d.hours
    FROM stations s CROSS JOIN days d ON d.station = s.id AND d.day BETWEEN ? AND ? ORDER BY s.id, d.day DESC`).bind(from > whole ? from : whole, dayOf(today)).all<{ id: string; name: string; lon: number; lat: number } & PastDay>();
  const found = new Map<string, Week>();
  for (const { id, name, lon, lat, ...day } of results) {
    const one = found.get(id) ?? { id, name, at: [lon, lat] as Point, days: [] };
    one.days.push(day);
    found.set(id, one);
  }
  return [...found.values()];
}

const PRESSED = 48; // heures
export interface Pressed { name: string; at: Point; points: [t: number, kpa: number][] }
/** Pression des 48 dernières heures, toutes les stations : une seule lecture sert à tous les lieux. */
export async function pressuresOf(db: D1Database, now: number): Promise<Pressed[]> {
  const { results } = await db.prepare(`SELECT s.name, s.lon, s.lat, json_group_array(json_array(h.t, h.pressure)) AS points
    FROM stations s CROSS JOIN hours h ON h.station = s.id AND h.t > ? AND h.pressure IS NOT NULL GROUP BY s.id`).bind(now - PRESSED * HOUR).all<{ name: string; lon: number; lat: number; points: string }>();
  return results.map(({ name, lon, lat, points }) => ({ name, at: [lon, lat], points: (JSON.parse(points) as [number, number][]).sort((a, b) => a[0] - b[0]).map(([t, hpa]) => [t, hpa / 10]) }));
}
const STEADY = 0.1; // kPa en 3 h : en dessous, la pression est stable
/** Courbe de la pression, sous « Derniers jours ». Rien, plutôt qu'une courbe trouée ou ancienne. */
export function pressureBlock(say: Say, place: Place, list: Pressed[] | null, now: number): Html {
  const near = (list ?? []).filter(({ points }) => points.length >= PRESSED / 2 && now - (points.at(-1)?.[0] ?? 0) < 3 * HOUR)
    .map((one) => ({ ...one, away: distance(place.at, one.at) })).filter(({ away }) => away <= REACH).sort((a, b) => a.away - b.away)[0];
  if (!near) return html``;
  const { points } = near;
  const [last, value] = points.at(-1) as [number, number];
  const before = points.find(([t]) => t === last - 3 * HOUR)?.[1];
  const change = before === undefined ? null : Math.round((value - before) * 10) / 10;
  const kpa = (v: number) => say('{v} kPa', { v: say.number(v, 1) });
  const said = [say('{v} à {hour}.', { v: kpa(value), hour: clock(say, zoneOf(place.at), now).hour(last) }), change !== null && (Math.abs(change) < STEADY ? say('Stable depuis 3 h.') : say(change > 0 ? 'Elle monte : {v} de plus en 3 h.' : 'Elle descend : {v} de moins en 3 h.', { v: kpa(Math.abs(change)) }))].filter(Boolean).join(' ');
  const all = points.map(([, v]) => v);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const range = Math.max(high - low, 0.5); // une petite variation ne doit pas ressembler à une falaise
  const start = now - PRESSED * HOUR;
  const at = (n: number) => Math.round(n * 10) / 10;
  const path = points.map(([t, v], i) => `${i && t - (points[i - 1]?.[0] ?? 0) <= 3 * HOUR ? 'L' : 'M'}${at((t - start) / (PRESSED * HOUR) * 480)} ${at(94 - (v - low) / range * 88)}`).join('');
  return html`<div><h3>${say('Pression')}</h3><p class="trend-now">${change !== null && icon(Math.abs(change) < STEADY ? 'level' : change > 0 ? 'up' : 'down')}${said}</p>
<div class="pressure" dir="ltr" aria-hidden="true"><span>${kpa(high)}</span><svg viewBox="0 0 480 100" preserveAspectRatio="none"><path class="middle" d="M240 0V100"/><path d="${path}"/></svg><span>${kpa(low)}</span>
<div class="ends">${[48, 24].map((n) => html`<span>${say('il y a {n} h', { n })}</span>`)}<span>${say('maintenant')}</span></div></div>
<p class="soft">${say('Une baisse annonce souvent du mauvais temps, et une hausse, du beau temps.')} ${say('Ramenée au niveau de la mer. Station {name}, à {km} km.', { name: titled(near.name.replace(/\s*\(.*\)$/, '')), km: say.number(near.away) })}</p></div>`;
}

/** Fragment lu par public/app.js. Une seule station par tableau : mêler deux endroits tromperait. */
export function weekBlock(say: Say, place: Place, list: Week[], now: number): Html {
  const zone = zoneOf(place.at);
  const [near] = list.map((one) => ({ ...one, away: distance(place.at, one.at) })).filter(({ away }) => away <= REACH).sort((a, b) => a.away - b.away);
  if (!near) return unknown(say('Aucune station à moins de {km} km n’a de mesures pour les derniers jours.', { km: say.number(REACH) }));
  const { days } = near;
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: zone, dateStyle: 'short' }).format((now - DAY) * 1000);
  const date = new Intl.DateTimeFormat(say.locale, { timeZone: 'UTC', weekday: 'short', day: 'numeric' });
  const dayOf = (t: number) => (say.draft ? `${say.label(new Intl.DateTimeFormat('fr-CA', { timeZone: 'UTC', weekday: 'long' }).format(t))} ${new Date(t).getUTCDate()}` : date.format(t));
  const columns = ([['Max.', '°C', 'high'], ['Min.', '°C', 'low'], ['Pluie', 'mm', 'rain'], ['Rafale', 'km/h', 'gust'], ['Neige au sol', 'cm', 'snow']] as const)
    .filter(([, , key]) => days.some((day) => day[key] !== null) && (key !== 'snow' || days.some(({ snow }) => (snow ?? 0) >= 1)));
  const wet = columns.some(([, , key]) => key === 'rain');
  return html`<div class="scroll past" tabindex="0" role="region" aria-label="${say('Derniers jours')}"><table><thead><tr><th scope="col"><span class="sr">${say('Jour')}</span></th>${columns.map(([name, unit]) => html`<th scope="col">${say(name)} <span class="soft">${unit}</span></th>`)}</tr></thead>
<tbody>${days.map((day) => html`<tr><th scope="row">${day.day === yesterday ? say('Hier') : dayOf(Date.parse(`${day.day}T12:00:00Z`))}</th>${columns.map(([, , key]) => { const value = day[key]; return html`<td>${value === null ? '–' : say.number(value, key === 'rain' && value % 1 ? 1 : 0)}</td>`; })}</tr>`)}</tbody></table></div>
<p class="soft">${say('Station {name}, à {km} km. Une journée va de {hour} à la même heure le lendemain.', { name: titled(near.name.replace(/\s*\(.*\)$/, '')), km: say.number(near.away), hour: clock(say, zone, now).hour(startOf((days[0] as PastDay).day)) })}${wet && html` ${say('La pluie comprend la neige fondue.')}`}</p>`;
}

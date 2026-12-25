// Lecture des données d'Environnement Canada. Sans réseau : les tests rejouent de vraies réponses.
import { distance } from './places.ts';
import type { Point } from './places.ts';

const API = 'https://api.weather.gc.ca/collections';
export const cityUrl = (station: string) => `${API}/citypageweather-realtime/items/${station}?f=json`;
export const ALERTS_URL = `${API}/weather-alerts/items?f=json&limit=1000&province=QC`;
const HOUR = 3600;

export interface Now { t: number; temp: number; feels: number | null; sky: string | null; condition: string | null; wind: number | null; gust: number | null; direction: string | null; humidity: number | null; pressure: number | null; tendency: string | null; station: string; at: Point | null }
export interface Hour { t: number; temp: number; sky: string | null; condition: string | null; chance: number | null; wind: number | null; gust: number | null; feels: number | null; direction: string | null }
export interface Part { name: string; amounts: string[]; uv: string | null; temp: number | null; sky: string | null; short: string | null; text: string }
export interface City { issued: number; now: Now | null; hours: Hour[]; days: { day?: Part; night?: Part }[]; sunrise: number | null; sunset: number | null; normals: { high: number; low: number } | null }
export interface Air { station: string; t: number; value: number }
export interface Alert { name: string; text: string | null; color: string | null; colorName: string | null; area: string | null; issued: number | null; expires: number | null; shape: Point[][][] }

/* La source est lue sans confiance : chaque champ peut manquer. */
type Raw = { [key: string]: Raw } | undefined;
const fr = (value: unknown): unknown => (value as { fr?: unknown } | null | undefined)?.fr ?? null;
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const finite = (value: unknown): number | null => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const seconds = (value: unknown): number | null => finite(Date.parse(String(value)) / 1000);
const array = (value: unknown): NonNullable<Raw>[] => (Array.isArray(value) ? value.filter(Boolean) : []);

const SKY = Object.entries({
  sunny: [0, 1], partly: [2, 3, 4, 5, 22], cloudy: [10], rain: [6, 11, 12, 13, 28, 36], mix: [7, 15, 37],
  snow: [8, 14, 16, 17, 18, 25, 26, 27, 38, 40], storm: [9, 19, 39, 41, 42, 46, 47, 48], fog: [23, 24, 44, 45],
  night: [30, 31], partlyNight: [32, 33, 34, 35], windy: [43],
});
const skyOf = (code: unknown): string | null => SKY.find(([, codes]) => codes.includes(Number(code)) && code != null)?.[0] ?? null;

/** « 46.79N » -> 46.79 ; « 71.39O » -> -71.39 */
function degrees(value: unknown): number | null {
  const [, size, side] = /^([\d.]+)([NSEOW])$/.exec(String(value)) ?? [];
  return size ? Number(size) * (/[SOW]/.test(side ?? '') ? -1 : 1) : null;
}

const AMOUNT = /^(?:Hauteur|Accumulation)(?: de (pluie|neige))?(?: prévue)? de (\d+(?:,\d+)?(?: à \d+(?:,\d+)?)? (mm|cm))( par endroits)?\.$/;
/**
 * Quantités du bulletin. La phrase officielle passe d'abord : elle donne la fourchette.
 * Une phrase plus nuancée (« sauf 40 mm sur le secteur sud ») n'est pas résumée : le texte complet la montre.
 */
export function amountsOf(full: string, accumulation: Raw): string[] {
  const sentences = full.split(/(?<=\.)\s+/).filter((sentence) => /\d (?:mm|cm)\b/.test(sentence));
  const matches = sentences.map((sentence) => AMOUNT.exec(sentence));
  if (matches.includes(null)) return [];
  const amounts = matches.flatMap((match) => (match ? [{ kind: match[1] ?? (match[3] === 'mm' ? 'pluie' : 'neige'), text: match[2], where: match[4] ?? '' }] : []));
  const [kind, value, unit] = [text(fr(accumulation?.name)), finite(fr(accumulation?.amount?.value)), text(fr(accumulation?.amount?.units))];
  if (kind && value && unit && !amounts.some((amount) => amount.kind === kind)) amounts.unshift({ kind, text: `environ ${value} ${unit}`, where: '' });
  return amounts.map((amount) => `${amount.text} de ${amount.kind}${amount.where}`);
}

export function parseCity(body: string): City {
  const p = (JSON.parse(body) as Raw)?.properties;
  const group = p?.forecastGroup;
  const issued = seconds(fr(group?.timestamp));
  if (issued === null) throw new Error("heure d'émission absente");
  const days: City['days'] = [];
  for (const forecast of array(group?.forecasts)) {
    const name = text(fr(forecast.period?.textForecastName));
    const full = text(fr(forecast.textSummary));
    if (!name || !full) continue;
    const part: Part = {
      name, text: full, amounts: amountsOf(full, forecast.precipitation?.accumulation),
      uv: text(fr(forecast.uv?.index)) && [text(fr(forecast.uv?.index)), text(fr(forecast.uv?.category))].filter(Boolean).join(', '),
      temp: finite(fr(array(forecast.temperatures?.temperature)[0]?.value)),
      sky: skyOf(forecast.abbreviatedForecast?.icon?.value),
      short: text(fr(forecast.abbreviatedForecast?.textSummary)),
    };
    const last = days.at(-1);
    // La nuit complète le jour qui la précède ; en soirée, le bulletin commence par une nuit seule.
    if (!/soir|nuit/i.test(name)) days.push({ day: part });
    else if (last && !last.night) last.night = part;
    else days.push({ night: part });
  }
  if (!days.length) throw new Error('aucune prévision');
  const hours = array(p?.hourlyForecastGroup?.hourlyForecasts).flatMap((hour): Hour[] => {
    const t = seconds(hour.timestamp);
    const temp = finite(fr(hour.temperature?.value));
    if (t === null || temp === null) return [];
    return [{
      t, temp, sky: skyOf(hour.iconCode?.value), condition: text(fr(hour.condition)), chance: finite(fr(hour.lop?.value)),
      wind: finite(fr(hour.wind?.speed?.value)), gust: finite(fr(hour.wind?.gust?.value)),
      feels: finite(fr(hour.windChill?.value)) ?? finite(fr(hour.humidex?.value)), direction: text(fr(hour.wind?.direction?.value)),
    }];
  });
  const normal = (kind: string) => finite(fr(array(group?.regionalNormals?.temperature).find((entry) => fr(entry.class) === kind)?.value));
  const [high, low] = [normal('high'), normal('low')];
  return {
    normals: high === null || low === null ? null : { high, low },
    issued, days, hours, now: parseNow(p?.currentConditions),
    sunrise: seconds(fr(p?.riseSet?.sunrise)), sunset: seconds(fr(p?.riseSet?.sunset)),
  };
}

function parseNow(c: Raw): Now | null {
  const t = seconds(fr(c?.timestamp));
  const temp = finite(fr(c?.temperature?.value));
  const station = text(fr(c?.station?.value));
  if (!c || t === null || temp === null || !station) return null;
  const [lat, lon] = [degrees(fr(c.station?.lat)), degrees(fr(c.station?.lon))];
  return {
    t, temp, station, at: lat === null || lon === null ? null : [lon, lat],
    feels: finite(fr(c.windChill?.value)) ?? finite(fr(c.humidex?.value)),
    sky: skyOf(c.iconCode?.value), condition: text(fr(c.condition)),
    wind: finite(fr(c.wind?.speed?.value)), gust: finite(fr(c.wind?.gust?.value)), direction: text(fr(c.wind?.direction?.value)),
    humidity: finite(fr(c.relativeHumidity?.value)), pressure: finite(fr(c.pressure?.value)), tendency: text(fr(c.pressure?.tendency)),
  };
}

/** Avis en vigueur. Le texte officiel est gardé tel quel. Un avis incomplet reste montré : le taire ferait croire qu'il n'y en a pas. */
export function parseAlerts(body: string): Alert[] {
  const { features, numberMatched } = JSON.parse(body) as { features?: unknown; numberMatched?: number };
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  if ((numberMatched ?? 0) > 1000) throw new Error('liste d’avis incomplète');
  return array(features).filter((feature) => (feature.properties as Record<string, unknown> | undefined)?.status_en !== 'ended').map((feature) => {
    const p = (feature.properties ?? {}) as Record<string, unknown>;
    const { type, coordinates } = (feature.geometry ?? {}) as { type?: string; coordinates?: unknown };
    return {
      name: text(p.alert_name_fr) ?? text(p.alert_short_name_fr) ?? 'avis officiel',
      text: text(p.alert_text_fr), color: text(p.risk_colour_en), colorName: text(p.risk_colour_fr), area: text(p.feature_name_fr),
      issued: seconds(p.publication_datetime), expires: seconds(p.expiration_datetime),
      shape: (type === 'Polygon' ? [coordinates] : type === 'MultiPolygon' ? coordinates : []) as Point[][][],
    };
  });
}

function inside([x, y]: Point, rings: Point[][]): boolean {
  let within = false;
  for (const ring of rings) {
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring.at(i - 1) as Point;
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
    });
  }
  return within;
}

const SEVERITY = ['yellow', 'orange', 'red'];
const rank = ({ color }: Alert) => SEVERITY.indexOf(color ?? '');
/** Avis qui touchent ce point, du plus grave au moins grave. */
export const alertsAt = (alerts: Alert[], at: Point, now: number): Alert[] => alerts
  .filter(({ expires, shape }) => (expires === null || expires > now) && shape.some((rings) => inside(at, rings)))
  .sort((a, b) => rank(b) - rank(a));

/** Un vieux bulletin dirait « aujourd'hui » pour un autre jour : il n'est plus montré. */
export const isRecent = (city: City, now: number): boolean => now - city.issued < 18 * HOUR;

export const NEAR = 25; // km
/**
 * Le temps qu'il fait : la mesure si elle est récente et proche, sinon la prévision de l'heure.
 * Une station à 60 km peut être à 10 degrés de la réalité.
 */
export function currentAt(city: City, at: Point, now: number): { measured: true; away: number; now: Now } | { measured: false; hour: Hour } | null {
  const away = city.now?.at ? distance(at, city.now.at) : Infinity;
  if (city.now && now - city.now.t < 2 * HOUR && away <= NEAR) return { measured: true, away, now: city.now };
  if (!isRecent(city, now)) return null;
  const hour = city.hours.toSorted((a, b) => Math.abs(a.t - now) - Math.abs(b.t - now))[0];
  return hour && Math.abs(hour.t - now) <= HOUR ? { measured: false, hour } : null;
}

/* Cote air santé : au Québec, Environnement Canada la prévoit pour ces trois villes seulement. */
const AIR: { id: string; at: Point }[] = [{ id: 'EHHUN', at: [-73.65, 45.517] }, { id: 'EHTWR', at: [-71.217, 46.817] }, { id: 'EGLTT', at: [-75.65, 45.483] }];
const AIR_NEAR = 40; // km
export const airStation = (at: Point): string | null => AIR.find((station) => distance(at, station.at) <= AIR_NEAR)?.id ?? null;
export const airUrl = (id: string) => `${API}/aqhi-forecasts-realtime/items?f=json&location_id=${id}&limit=1000`;

/** Prévisions horaires de la publication la plus récente. */
export function parseAir(body: string): Air[] {
  const rows = array((JSON.parse(body) as { features?: unknown }).features).flatMap(({ properties: p }) => {
    const [t, issued, value, station] = [seconds(p?.forecast_datetime), seconds(p?.publication_datetime), finite(p?.aqhi), text(p?.location_name_fr)];
    return t !== null && issued !== null && value !== null && station ? [{ t, issued, value, station }] : [];
  });
  if (!rows.length) throw new Error('aucune cote air santé');
  const latest = rows.reduce((most, { issued }) => Math.max(most, issued), 0);
  return rows.filter(({ issued }) => issued === latest).map(({ t, value, station }) => ({ t, value, station }));
}
export const airAt = (air: Air[], now: number): Air | null => air.find(({ t }) => Math.abs(t - now) <= HOUR / 2) ?? null;
export const airRisk = (value: number): string => (value <= 3 ? 'faible' : value <= 6 ? 'modéré' : value <= 10 ? 'élevé' : 'très élevé');

const LIKELY = 60; // % : à partir de là, la prévision parle de précipitations plutôt que d'une possibilité
function kindOf({ condition }: Hour): string {
  const name = (condition ?? '').split(/\. Risque/)[0] ?? ''; // un risque n'est pas la prévision principale
  if (/verglaç/i.test(name)) return 'pluie verglaçante';
  if (/grésil/i.test(name)) return 'grésil';
  if (/orage/i.test(name)) return 'orages';
  const [snow, rain] = [/neige|poudrerie|blizzard/i.test(name), /pluie|bruine|averses(?! de neige)/i.test(name)];
  return snow && rain ? 'pluie et neige' : snow ? 'neige' : rain ? 'pluie' : 'précipitations';
}
export type Outlook = { wet: false; until: number } | { wet: true; kind: string; from: number | null; then: string | null; change: number | null };
/** Ce qui change dans les prochaines heures : début, fin, ou passage de la pluie à la neige. */
export function outlook(hours: Hour[]): Outlook | null {
  const last = hours.at(-1);
  if (!last || hours.some(({ chance }) => chance === null)) return null;
  const wet = (hour: Hour) => (hour.chance as number) >= LIKELY;
  const start = hours.findIndex(wet);
  const first = hours[start];
  if (!first) return { wet: false, until: last.t };
  const kind = kindOf(first);
  const next = hours.slice(start).find((hour) => !wet(hour) || kindOf(hour) !== kind);
  return { wet: true, kind, from: start ? first.t : null, then: next && wet(next) ? kindOf(next) : null, change: next?.t ?? null };
}

// Lecture des données d'Environnement Canada. Sans réseau : les tests rejouent de vraies réponses.
import { distance } from './places.ts';
import type { Point } from './places.ts';

/** Les sources publient en français et en anglais seulement. */
export type Official = 'fr' | 'en';

const API = 'https://api.weather.gc.ca/collections';
export const cityUrl = (station: string) => `${API}/citypageweather-realtime/items/${station}?f=json`;
export const ALERTS_URL = `${API}/weather-alerts/items?f=json&limit=1000&province=QC`;
const HOUR = 3600;

export interface Now { t: number; temp: number; feels: number | null; sky: string | null; condition: string | null; wind: number | null; gust: number | null; direction: string | null; humidity: number | null; pressure: number | null; tendency: string | null; station: string; at: Point | null }
/** `kind` : précipitation, lue dans la version française. */
export interface Hour { kind: string; t: number; temp: number; sky: string | null; condition: string | null; chance: number | null; wind: number | null; gust: number | null; feels: number | null; direction: string | null; hazard?: string | null }
/** `size` : « 10 à 20 ». `about` : quantité calculée. `spread` : par endroits. */
export interface Amount { kind: string; size: string; unit: string; about: boolean; spread: boolean }
export interface Part { name: string; amounts: Amount[]; uv: string | null; temp: number | null; sky: string | null; short: string | null; text: string }
export interface City { issued: number; now: Now | null; hours: Hour[]; days: { day?: Part; night?: Part }[]; sunrise: number | null; sunset: number | null; normals: { high: number; low: number } | null }
export interface Air { station: string; t: number; value: number }
export interface Alert { name: string | null; text: string | null; color: string | null; colorName: string | null; area: string | null; issued: number | null; expires: number | null; shape: Point[][][] }

/* La source est lue sans confiance : chaque champ peut manquer. */
type Raw = { [key: string]: Raw } | undefined;
const fr = (value: unknown): unknown => (value as { fr?: unknown } | null | undefined)?.fr ?? null;
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
/** Texte dans la langue demandée ; s'il manque, le français. */
const saidIn = (official: Official) => (value: unknown): string | null => text((value as { en?: unknown } | null | undefined)?.[official as 'en']) ?? text(fr(value));
const finite = (value: unknown): number | null => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const seconds = (value: unknown): number | null => finite(Date.parse(String(value)) / 1000);
const array = (value: unknown): NonNullable<Raw>[] => (Array.isArray(value) ? value.filter(Boolean) : []);

const SKY = Object.entries({
  sunny: [0, 1], partly: [2, 3, 4, 5, 22], cloudy: [10], rain: [6, 11, 12, 13, 36], mix: [7, 15, 37],
  snow: [8, 16, 17, 18, 25, 26, 38, 40], freezing: [14], pellets: [27], storm: [9, 19, 39, 46, 47], tornado: [41, 42, 48], drizzle: [28], fog: [23, 24, 44, 45],
  night: [30, 31], partlyNight: [32, 33, 34, 35], windy: [43],
});
/** Ce que l'icône ne dit pas seule, du plus au moins dangereux : le premier trouvé est écrit. `true` : un simple risque est écrit aussi, avec « ? ». */
const HAZARDS: [string, RegExp, boolean?][] = [
  ['Tornade', /tornade/i], ['Trombe', /trombe|entonnoir/i], ['Blizzard', /^(?!quasi).*blizzard/i], ['Verglas', /(?:pluie|bruine) verglaç/i, true],
  ['Grêle', /grêle/i, true], ['Orage', /orage/i, true], ['Poudrerie', /poudrerie|quasi.blizzard/i], ['Grésil', /grésil/i, true],
  ['Brouillard', /brouillard/i], ['Fumée', /fumée/i], ['Poussière', /poussière|sable/i], ['Brume', /brume(?! sèche)/i],
  ['Cristaux', /cristaux/i], ['Fondante', /fondante/i], ['Bruine', /^(?:possibilité de |faible |forte )*bruine/i],
];
const MILD = ['Fondante', 'Bruine']; // un genre de neige ou de pluie, pas un danger : la probabilité suffit
/** Icônes que le code officiel confond avec une autre. Le reste suit le code. */
const DRAWN: [string, RegExp][] = [
  ['tornado', /tornade|trombe|entonnoir/i], ['storm', /orage/i], ['freezing', /(?:pluie|bruine) verglaç/i], ['snowPellets', /neige.*grésil/i], ['pellets', /grésil|grêle/i],
  ['blowing', /poudrerie|blizzard/i], ['snow', /neige en grains/i],
];
/** Icône et mot d'une heure, lus dans le texte français du bulletin. « ? » : possible, sans être la prévision principale. */
export function hazardOf(condition: string | null): { icon: string | null; word: string | null } {
  const [main = '', ...others] = (condition ?? '').split('. ');
  const maybe = /^(?:possibilité|risque)/i.test(main);
  const [first = '', ...choices] = main.split(' ou '); // « neige ou grésil » : le second n'est pas sûr
  const wordOf = ([word, kind, risky]: [string, RegExp, boolean?]) => {
    if (kind.test(first) && (!maybe || MILD.includes(word))) return word === 'Grésil' && /mêlée?s? de grésil/i.test(first) ? '+ grésil' : word;
    if (word === 'Fondante' && kind.test(main)) return word;
    return risky && [first, ...choices, ...others].some((text) => kind.test(text)) ? `${word} ?` : null;
  };
  return { icon: DRAWN.find(([, kind]) => kind.test(main))?.[0] ?? null, word: HAZARDS.map(wordOf).find(Boolean) ?? null };
}
/** L'icône du bulletin ; le texte précise ce que le code confond. */
const skyOf = (code: unknown, said: unknown = null): string | null => hazardOf(text(fr(said))).icon ?? SKY.find(([, codes]) => codes.includes(Number(code)) && code != null)?.[0] ?? null;

/** « 46.79N » -> 46.79 ; « 71.39O » -> -71.39 */
function degrees(value: unknown): number | null {
  const [, size, side] = /^([\d.]+)([NSEOW])$/.exec(String(value)) ?? [];
  return size ? Number(size) * (/[SOW]/.test(side ?? '') ? -1 : 1) : null;
}

const AMOUNT = /^(?:Hauteur|Accumulation)(?: de (pluie|neige(?: et de grésil)?))?(?: prévue)? de (\d+(?:,\d+)?(?: à \d+(?:,\d+)?)?) (mm|cm)( par endroits)?\.$/;
/**
 * Quantités du bulletin. La phrase officielle passe d'abord : elle donne la fourchette.
 * Une phrase plus nuancée (« sauf 40 mm sur le secteur sud ») n'est pas résumée : le texte complet la montre.
 */
export function amountsOf(full: string, accumulation: Raw): Amount[] {
  const sentences = full.split(/(?<=\.)\s+/).filter((sentence) => /\d (?:mm|cm)\b/.test(sentence));
  const matches = sentences.map((sentence) => AMOUNT.exec(sentence));
  if (matches.includes(null)) return [];
  const amounts = matches.flatMap((match): Amount[] => (match ? [{ kind: match[1] ?? (match[3] === 'mm' ? 'pluie' : 'neige'), size: match[2] as string, unit: match[3] as string, about: false, spread: Boolean(match[4]) }] : []));
  const [kind, value, unit] = [text(fr(accumulation?.name)), finite(fr(accumulation?.amount?.value)), text(fr(accumulation?.amount?.units))];
  if (kind && value && unit && !amounts.some((amount) => amount.kind.startsWith(kind))) amounts.unshift({ kind, size: String(value).replace('.', ','), unit, about: true, spread: false });
  return amounts;
}

export function parseCity(body: string, official: Official = 'fr'): City {
  const said = saidIn(official);
  const p = (JSON.parse(body) as Raw)?.properties;
  const group = p?.forecastGroup;
  const issued = seconds(fr(group?.timestamp));
  if (issued === null) throw new Error("heure d'émission absente");
  const days: City['days'] = [];
  for (const forecast of array(group?.forecasts)) {
    const name = said(forecast.period?.textForecastName);
    const full = said(forecast.textSummary);
    if (!name || !full) continue;
    const part: Part = {
      name, text: full, amounts: amountsOf(text(fr(forecast.textSummary)) ?? '', forecast.precipitation?.accumulation),
      uv: text(fr(forecast.uv?.index)) && [text(fr(forecast.uv?.index)), said(forecast.uv?.category)].filter(Boolean).join(', '),
      temp: finite(fr(array(forecast.temperatures?.temperature)[0]?.value)),
      sky: skyOf(forecast.abbreviatedForecast?.icon?.value, forecast.abbreviatedForecast?.textSummary),
      short: said(forecast.abbreviatedForecast?.textSummary),
    };
    const last = days.at(-1);
    // La nuit complète le jour qui la précède ; en soirée, le bulletin commence par une nuit seule.
    if (!/soir|nuit/i.test(text(fr(forecast.period?.textForecastName)) ?? '')) days.push({ day: part });
    else if (last && !last.night) last.night = part;
    else days.push({ night: part });
  }
  if (!days.length) throw new Error('aucune prévision');
  const hours = array(p?.hourlyForecastGroup?.hourlyForecasts).flatMap((hour): Hour[] => {
    const t = seconds(hour.timestamp);
    const temp = finite(fr(hour.temperature?.value));
    if (t === null || temp === null) return [];
    return [{
      t, temp, sky: skyOf(hour.iconCode?.value, hour.condition), condition: said(hour.condition), hazard: hazardOf(text(fr(hour.condition))).word, kind: kindOf(text(fr(hour.condition))), chance: finite(fr(hour.lop?.value)),
      wind: fr(hour.wind?.speed?.value) === 'Calme' ? 0 : finite(fr(hour.wind?.speed?.value)), gust: finite(fr(hour.wind?.gust?.value)),
      feels: finite(fr(hour.windChill?.value)) ?? finite(fr(hour.humidex?.value)) ?? feltAt(temp, finite(fr(hour.wind?.speed?.value)), null), direction: said(hour.wind?.direction?.value),
    }];
  });
  const normal = (kind: string) => finite(fr(array(group?.regionalNormals?.temperature).find((entry) => fr(entry.class) === kind)?.value));
  const [high, low] = [normal('high'), normal('low')];
  return {
    normals: high === null || low === null ? null : { high, low },
    issued, days, hours, now: parseNow(p?.currentConditions, said),
    sunrise: seconds(fr(p?.riseSet?.sunrise)), sunset: seconds(fr(p?.riseSet?.sunset)),
  };
}

/**
 * Température ressentie, quand Environnement Canada ne la donne pas : il se tait souvent près de 0 °C.
 * Mêmes formules que lui : refroidissement éolien jusqu'à 10 °C avec un vent d'au moins 5 km/h, humidex à partir de 20 °C. Rien si l'écart est de moins d'un degré.
 */
export function feltAt(temp: number, wind: number | null, humidity: number | null): number | null {
  let felt = temp;
  if (temp <= 10 && wind !== null && wind >= 5) felt = 13.12 + 0.6215 * temp + (0.3965 * temp - 11.37) * wind ** 0.16;
  else if (temp >= 20 && humidity !== null && humidity > 0) {
    const vapour = humidity / 100 * 6.112 * Math.exp(17.67 * temp / (temp + 243.5)); // hPa
    felt = Math.max(temp, temp + 5 / 9 * (vapour - 10));
  }
  return Math.abs(felt - temp) < 1 ? null : Math.round(felt);
}

function parseNow(c: Raw, said: ReturnType<typeof saidIn>): Now | null {
  const t = seconds(fr(c?.timestamp));
  const temp = finite(fr(c?.temperature?.value));
  const station = said(c?.station?.value);
  if (!c || t === null || temp === null || !station) return null;
  const [lat, lon] = [degrees(fr(c.station?.lat)), degrees(fr(c.station?.lon))];
  return {
    t, temp, station, at: lat === null || lon === null ? null : [lon, lat],
    feels: finite(fr(c.windChill?.value)) ?? finite(fr(c.humidex?.value)) ?? feltAt(temp, finite(fr(c.wind?.speed?.value)), finite(fr(c.relativeHumidity?.value))),
    sky: skyOf(c.iconCode?.value, c.condition), condition: said(c.condition),
    wind: finite(fr(c.wind?.speed?.value)), gust: finite(fr(c.wind?.gust?.value)), direction: said(c.wind?.direction?.value),
    humidity: finite(fr(c.relativeHumidity?.value)), pressure: finite(fr(c.pressure?.value)), tendency: steady(finite(fr(c.pressure?.change))) ? 'stable' : said(c.pressure?.tendency),
  };
}

/** Avis en vigueur. Le texte officiel est gardé tel quel. Un avis incomplet reste montré : le taire ferait croire qu'il n'y en a pas. */
export function parseAlerts(body: string, official: Official = 'fr'): Alert[] {
  const { features, numberMatched } = JSON.parse(body) as { features?: unknown; numberMatched?: number };
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  if ((numberMatched ?? 0) > 1000) throw new Error('liste d’avis incomplète');
  return array(features).filter((feature) => (feature.properties as Record<string, unknown> | undefined)?.status_en !== 'ended').map((feature) => {
    const p = (feature.properties ?? {}) as Record<string, unknown>;
    const { type, coordinates } = (feature.geometry ?? {}) as { type?: string; coordinates?: unknown };
    return {
      name: text(p[`alert_name_${official}`]) ?? text(p[`alert_short_name_${official}`]),
      text: text(p[`alert_text_${official}`]), color: text(p.risk_colour_en), colorName: text(p[`risk_colour_${official}`]), area: text(p[`feature_name_${official}`]),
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
export function parseAir(body: string, official: Official = 'fr'): Air[] {
  const rows = array((JSON.parse(body) as { features?: unknown }).features).flatMap(({ properties: p }) => {
    const [t, issued, value, station] = [seconds(p?.forecast_datetime), seconds(p?.publication_datetime), finite(p?.aqhi), text(p?.[`location_name_${official}`])];
    return t !== null && issued !== null && value !== null && station ? [{ t, issued, value, station }] : [];
  });
  if (!rows.length) throw new Error('aucune cote air santé');
  const latest = rows.reduce((most, { issued }) => Math.max(most, issued), 0);
  return rows.filter(({ issued }) => issued === latest).map(({ t, value, station }) => ({ t, value, station }));
}
export const airAt = (air: Air[], now: number): Air | null => air.find(({ t }) => Math.abs(t - now) <= HOUR / 2) ?? null;
export const airRisk = (value: number): string => (value <= 3 ? 'faible' : value <= 6 ? 'modéré' : value <= 10 ? 'élevé' : 'très élevé');

/* Indice de la qualité de l'air (IQA) du Québec : mesuré chaque heure à une quarantaine de stations, hors de l'île de Montréal. */
export const IQA_URL = 'https://services3.arcgis.com/0lL78GhXbg1Po7WO/arcgis/rest/services/IQA_resultat_REST/FeatureServer/0/query?where=1%3D1&outFields=NOM_STATION,LATITUDE,LONGITUDE,DATE_HEURE,IQA&returnGeometry=false&f=json';
const IQA_LATE = 3 * HOUR;
export interface Iqa { station: string; at: Point; t: number; value: number }
export function parseIqa(body: string): Iqa[] {
  const rows = array((JSON.parse(body) as { features?: unknown }).features).flatMap(({ attributes: p }) => {
    const [station, lon, lat, t, value] = [text(p?.NOM_STATION), finite(p?.LONGITUDE), finite(p?.LATITUDE), finite(p?.DATE_HEURE), finite(p?.IQA)];
    // Une valeur négative (-99) veut dire « non mesuré ».
    return station && lon !== null && lat !== null && t !== null && value !== null && value >= 0 && value < 2000 ? [{ station, at: [lon, lat] as Point, t: t / 1000, value }] : [];
  });
  if (!rows.length) throw new Error('aucun indice de la qualité de l’air');
  return rows;
}
/** `none` : aucune station à moins de 40 km. `late` : la station proche ne répond plus. */
export type Quality = { kind: 'forecast'; station: string; value: number } | { kind: 'measured'; station: string; value: number; away: number; t: number } | { kind: 'none' } | { kind: 'late' };
export function iqaAt(rows: Iqa[], at: Point, now: number): Quality {
  const near = rows.map((row) => ({ ...row, away: distance(at, row.at) })).filter(({ away }) => away <= AIR_NEAR).sort((a, b) => a.away - b.away);
  const fresh = near.find(({ t }) => now - t <= IQA_LATE && t - now <= HOUR);
  return fresh ? { kind: 'measured', station: fresh.station, value: fresh.value, away: fresh.away, t: fresh.t } : { kind: near.length ? 'late' : 'none' };
}
/** Catégories du ministère : bon jusqu'à 25, acceptable jusqu'à 50, mauvais au-delà. */
export const iqaLevel = (value: number): string => (value <= 25 ? 'Bonne' : value <= 50 ? 'Acceptable' : 'Mauvaise');

/** Moins de 0,1 kPa (1 hPa) en 3 h : la source dit déjà « à la hausse », mais la pression est stable. */
export const steady = (change: number | null) => change !== null && Math.abs(change) < 0.0999;
const LIKELY = 60; // % : à partir de là, la prévision parle de précipitations plutôt que d'une possibilité
export function kindOf(condition: string | null): string {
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
  const { kind } = first;
  const next = hours.slice(start).find((hour) => !wet(hour) || hour.kind !== kind);
  return { wet: true, kind, from: start ? first.t : null, then: next && wet(next) ? next.kind : null, change: next?.t ?? null };
}

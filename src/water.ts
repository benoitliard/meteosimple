// Eau : niveaux des cours d'eau, météo maritime et marées estimées. Sans réseau : les tests rejouent de vraies réponses.
// Les marées officielles du Service hydrographique du Canada ne servent pas ici : leur licence interdit l'usage commercial.
import { distance } from './places.ts';
import type { Point } from './places.ts';
import type { Official } from './weather.ts';
import { GRID } from './wind.ts';

const HOUR = 3600;
type Properties = Record<string, unknown>;
const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const seconds = (value: unknown) => { const t = Date.parse(String(value)) / 1000; return Number.isFinite(t) ? t : null; };

/* Stations de Vigilance, ministère de la Sécurité publique du Québec, CC-BY 4.0. */
export const STATIONS_URL = 'https://geoegl.msp.gouv.qc.ca/apis/wss/vigilance.fcgi?service=wfs&version=1.1.0&request=getfeature&typename=stations_igo2_public&outputformat=geojson&srsName=epsg:4326';
export const NEAR_WATER = 25; // km
const OLD = 24 * HOUR; // s : au-delà, une mesure ne dit plus l'état du cours d'eau
const STATES: Record<string, string> = {
  'État normal': 'normal', 'En surveillance': 'watch', 'Inondation mineure': 'minor', 'Inondation moyenne': 'medium', 'Inondation majeure': 'major',
};
export interface Station { id: string; name: string; where: string; state: string; label: string; level: number | null; flow: number | null; t: number; url: string | null; by: string; at: Point }

export function parseStations(body: string): Station[] {
  const { features } = JSON.parse(body) as { features?: { properties?: Properties; geometry?: { coordinates?: unknown } }[] };
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  return features.flatMap(({ properties: p, geometry }) => {
    const [x, y] = Array.isArray(geometry?.coordinates) ? geometry.coordinates as unknown[] : [];
    const t = seconds(`${text(p?.dern_date_prise_valeur_utc).replaceAll('/', '-').replace(' ', 'T')}Z`);
    const [level, flow] = [p?.dern_valeur_niv, p?.dern_valeur_deb].map((value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)) as [number | null, number | null];
    const label = text(p?.etat);
    if (!p || typeof x !== 'number' || typeof y !== 'number' || t === null || label === 'Désactivée' || (level === null && flow === null)) return [];
    const url = text(p.url_vigilance);
    return [{
      id: text(p.station), name: text(p.plan_deau), where: text(p.description), state: STATES[label] ?? 'unknown', label: STATES[label] ? label : 'État inconnu',
      level, flow, t, url: url.startsWith('https://vigilance.geo.') ? url : null, by: text(p.fournisseur_nom), at: [Number(x.toFixed(4)), Number(y.toFixed(4))] as Point,
    }];
  });
}
export const isFresh = ({ t }: Station, now: number) => now - t < OLD;
const GRAVITY = ['major', 'medium', 'minor', 'watch'];
/** Une par cours d'eau, la plus grave d'abord, puis la plus proche : une station normale ne cache jamais une alerte. */
export function stationsNear(stations: Station[], at: Point, now: number, most = 4): (Station & { away: number })[] {
  const rank = ({ state }: Station) => (GRAVITY.indexOf(state) + 1) || GRAVITY.length + 1;
  const near = stations.filter((station) => isFresh(station, now)).map((station) => ({ ...station, away: distance(at, station.at) })).filter(({ away }) => away <= NEAR_WATER).sort((a, b) => rank(a) - rank(b) || a.away - b.away);
  return near.filter(({ name }, i) => !name || near.findIndex((other) => other.name === name) === i).slice(0, most);
}

/* Prévisions maritimes d'Environnement Canada. */
export const MARINE_URL = 'https://api.weather.gc.ca/collections/marineweather-realtime/items?f=json&limit=300&bbox=-80,44.9,-56,63';
const BESIDE = 12; // km du rivage : plus loin, le bulletin n'intéresse presque personne
const LIFE = 24 * HOUR;
export interface Zone { id: string; name: string; issued: number | null; period: string; wind: string; weather: string; air: string; next: { name: string; text: string }[]; warnings: string[] | null; rings: Point[][] }

const fr = (value: unknown) => text((value as { fr?: unknown } | null | undefined)?.fr);
/** Texte dans la langue demandée ; s'il manque, le français. */
const saidIn = (official: Official) => (value: unknown) => text((value as { en?: unknown } | null | undefined)?.[official as 'en']) || fr(value);
const list = (value: unknown): Record<string, any>[] => (Array.isArray(value) ? value.filter(Boolean) : []);
export function parseMarine(body: string, official: Official = 'fr'): Zone[] {
  const said = saidIn(official);
  const { features } = JSON.parse(body) as { features?: { id?: unknown; properties?: Record<string, any>; geometry?: { type?: string; coordinates?: any } }[] };
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  return features.flatMap(({ id, properties: p, geometry }) => {
    const now = p?.regularForecast?.locations?.[0]?.weatherCondition;
    if (!p || !now || !geometry) return []; // hors saison, le bulletin est vide
    const rings = (geometry.type === 'MultiPolygon' ? geometry.coordinates.flat() : geometry.type === 'Polygon' ? geometry.coordinates : []) as Point[][];
    const locations = p.warnings?.locations;
    return [{
      id: text(id), name: said(p.area?.value), issued: seconds(p.regularForecast.issuedDatetimeUTC) ?? seconds(p.lastUpdated),
      period: said(now.periodOfCoverage), wind: said(now.wind), weather: said(now.weatherVisibility), air: said(now.airTemperature),
      next: list(p.extendedForecast?.locations?.[0]?.weatherCondition?.forecastPeriods).map((one) => ({ name: said(one.name), text: said(one.value) })).filter((one) => one.name && one.text),
      // Liste absente (null) : on ne sait pas. Un avertissement terminé n'est plus actif.
      warnings: Array.isArray(locations) ? [...new Set(list(locations).flatMap((one) => list(one.events)).filter(({ status }) => !/termin|annul/i.test(fr(status))).map(({ name }) => said(name)).filter(Boolean))] : null,
      rings: rings.map((ring) => ring.map(([x, y]) => [Number(x.toFixed(3)), Number(y.toFixed(3))] as Point)),
    }];
  });
}

/** Zones de la page du fleuve, d'amont en aval. Puis les autres eaux du sud du Québec. */
export const RIVER = ['49', '77', '75', '168', '91', '110', '199', '198', '141', '150', '13', '17', '18', '2', '5'].map((n) => `m${n.padStart(7, '0')}`);
export const INLAND = ['88', '56', '73', '101'].map((n) => `m${n.padStart(7, '0')}`);
/** Bulletins récents seulement, dans l'ordre demandé. */
export const zonesOf = (zones: Zone[], ids: string[], now: number) => ids.flatMap((id) => zones.filter((zone) => zone.id === id && zone.issued !== null && now - zone.issued < LIFE));

/** Distance du lieu au bord de la zone ; 0 à l'intérieur. */
function away(at: Point, rings: Point[][]): number {
  const [px, py] = at;
  const narrow = Math.cos(py * Math.PI / 180);
  let inside = false;
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [[ax, ay], [bx, by]] = [ring[i - 1] as Point, ring[i] as Point];
      if ((ay > py) !== (by > py) && px < (bx - ax) * (py - ay) / (by - ay) + ax) inside = !inside;
      const [ux, uy, vx, vy] = [(bx - ax) * narrow, by - ay, (px - ax) * narrow, py - ay];
      const share = Math.max(0, Math.min(1, (ux * vx + uy * vy) / (ux * ux + uy * uy || 1)));
      best = Math.min(best, Math.hypot(vx - share * ux, vy - share * uy) * 111.2);
    }
  }
  return inside ? 0 : best;
}
export function zoneNear(zones: Zone[], at: Point, now: number): Zone | null {
  const near = zones.filter(({ issued }) => issued !== null && now - issued < LIFE).map((zone) => ({ zone, km: away(at, zone.rings) })).filter(({ km }) => km <= BESIDE).sort((a, b) => a.km - b.km);
  return near[0]?.zone ?? null;
}

/* Marées estimées et état de la mer : modèles CIOPS-East et RDWPS d'Environnement Canada, une valeur par heure. */
/** Endroits où l'heure estimée reste à environ 30 min de la table officielle, sur 42 h comparées le 26 décembre 2026. Le point est dans l'eau du modèle. */
export const PORTS: Record<string, [name: string, lon: number, lat: number]> = {
  portneuf: ['Portneuf', -71.877, 46.681], neuville: ['Neuville', -71.573, 46.697], quebec: ['Québec', -71.202, 46.811],
  chicoutimi: ['Chicoutimi', -71.055, 48.431], 'la-baie': ['La Baie', -70.869, 48.334], 'anse-saint-jean': ['L’Anse-Saint-Jean', -70.18, 48.245], tadoussac: ['Tadoussac', -69.7, 48.11],
  'saint-francois': ['Saint-François, île d’Orléans', -70.808, 46.996], 'saint-jean-port-joli': ['Saint-Jean-Port-Joli', -70.275, 47.216],
  'saint-joseph': ['Saint-Joseph-de-la-Rive', -70.365, 47.449], 'pointe-au-pic': ['Pointe-au-Pic', -70.141, 47.622], 'saint-simeon': ['Saint-Siméon', -69.873, 47.841],
  'riviere-du-loup': ['Rivière-du-Loup', -69.572, 47.847], escoumins: ['Les Escoumins', -69.389, 48.346], 'trois-pistoles': ['Trois-Pistoles', -69.187, 48.135],
  forestville: ['Forestville', -69.052, 48.738], rimouski: ['Rimouski', -68.514, 48.478], 'baie-comeau': ['Baie-Comeau', -68.131, 49.231], godbout: ['Godbout', -67.593, 49.322],
  matane: ['Matane', -67.533, 48.853], 'cap-chat': ['Cap-Chat', -66.681, 49.098], 'sainte-anne-des-monts': ['Sainte-Anne-des-Monts', -66.486, 49.134], 'mont-louis': ['Mont-Louis', -65.737, 49.235],
  'port-cartier': ['Port-Cartier', -66.787, 50.032], 'sept-iles': ['Sept-Îles', -66.385, 50.2], 'havre-saint-pierre': ['Havre-Saint-Pierre', -63.609, 50.237],
  'riviere-au-renard': ['Rivière-au-Renard', -64.38, 48.997], 'sainte-therese': ['Sainte-Thérèse-de-Gaspé', -64.395, 48.415], chandler: ['Chandler', -64.657, 48.342],
  paspebiac: ['Paspébiac', -65.257, 48.019], bonaventure: ['Bonaventure', -65.481, 48.038], carleton: ['Carleton', -66.131, 48.1], harrington: ['Harrington Harbour', -59.476, 50.496],
  'cap-aux-meules': ['Cap-aux-Meules', -61.78, 47.38], 'grosse-ile': ['Grosse-Île', -61.38, 47.6],
};
/** Aux Îles, la marée est faible et le modèle se trompe jusqu'à 66 min (table officielle, 27 décembre 2026) : seuls l'état de la mer et l'onde de tempête servent. */
export const NO_TIDE = new Set(['cap-aux-meules', 'grosse-ile']);
/**
 * Le modèle s'arrête à l'île d'Orléans et à l'entrée du Saguenay. Plus haut, la marée arrive plus tard, avec un retard stable : minutes pour la pleine
 * et la basse mer, et rapport des hauteurs. Mesuré sur 30 jours à partir du 26 décembre 2026 : le retard varie d'au plus 21 min autour de ces valeurs.
 */
export const DELAYS: Record<string, { from: string; high: number; low: number; scale: number }> = {
  quebec: { from: 'saint-francois', high: 40, low: 50, scale: 1.14 }, neuville: { from: 'saint-francois', high: 114, low: 125, scale: 1 }, portneuf: { from: 'saint-francois', high: 150, low: 188, scale: 0.95 },
  tadoussac: { from: 'tadoussac', high: 29, low: 32, scale: 1 }, 'anse-saint-jean': { from: 'tadoussac', high: 49, low: 53, scale: 1.08 },
  'la-baie': { from: 'tadoussac', high: 42, low: 46, scale: 1.18 }, chicoutimi: { from: 'tadoussac', high: 61, low: 123, scale: 1.08 },
};
export interface Tide { from: number; turns: Turn[] } // `from` : première heure connue
/** Marée du port, ou null si une pleine ou basse mer récente peut manquer : la suivante passerait pour la prochaine. */
export function tideAt(port: string, { from, turns }: Tide, now: number): Turn[] | null {
  const delay = DELAYS[port];
  if (!delay) return turns;
  if (from > now - HOUR - Math.max(delay.high, delay.low) * 60) return null;
  return turns.map(({ t, high, height }) => ({ t: t + (high ? delay.high : delay.low) * 60, high, height: height * delay.scale }));
}
const REACH = 30; // km
const NARROW = 15; // km : le long du fleuve étroit et du Saguenay, l'arrière-pays est vite loin de l'eau
export function portNear(at: Point): string | null {
  const [best] = Object.entries(PORTS).map(([id, [, lon, lat]]) => ({ id, km: distance(at, [lon, lat]) })).sort((a, b) => a.km - b.km);
  return best && best.km <= (DELAYS[best.id] ? NARROW : REACH) ? best.id : null;
}

const LAYERS = { tide: 'CIOPS-East_2km_SeaSfcHeight', water: 'CIOPS-East_2km_SeaWaterPotentialTemp_0.5m', ice: 'CIOPS-East_2km_SeaIceAreaFraction', waves: 'RDWPS_2.5km_SignificantWaveHeight' };
export function seaUrl(kind: keyof typeof LAYERS, id: string, t: number): string {
  const [, lon, lat] = PORTS[id] as [string, number, number];
  return `https://geo.weather.gc.ca/geomet?${new URLSearchParams({
    service: 'WMS', version: '1.3.0', request: 'GetFeatureInfo', layers: LAYERS[kind], query_layers: LAYERS[kind], crs: 'EPSG:4326',
    bbox: [lat - 0.02, lon - 0.02, lat + 0.02, lon + 0.02].join(), width: '3', height: '3', i: '1', j: '1', info_format: 'application/json',
    time: new Date(t * 1000).toISOString().replace('.000', ''),
  })}`;
}
/** Valeur du modèle au point, ou une erreur : une case sans eau n'a pas de valeur, ou vaut 1e20. */
export function parseSea(body: string): number {
  const value = (JSON.parse(body) as { features?: { properties?: { value?: unknown } }[] }).features?.[0]?.properties?.value;
  if (typeof value !== 'number' || !(Math.abs(value) < 1000)) throw new Error('aucune valeur');
  return value;
}

export interface Turn { t: number; high: boolean; height: number }
/** Pleines et basses mers entre des hauteurs horaires : le sommet de la parabole qui passe par trois heures voisines. */
export function turnsOf(points: [t: number, height: number][]): Turn[] {
  return points.slice(1, -1).flatMap(([t, b], i) => {
    const [a, c] = [points[i]?.[1] as number, points[i + 2]?.[1] as number];
    const high = b >= a && b > c;
    if (!high && !(b <= a && b < c)) return [];
    const share = (a - c) / (2 * (a - 2 * b + c));
    return [{ t: Math.round(t + share * HOUR), high, height: b - (a - c) * share / 4 }];
  });
}

/** Onde de tempête : ce que le vent et la pression ajoutent à la marée, en mètres. Une même grille sert à tous les ports. */
export const SURGE = 'GDSPS_15km_StormSurge';
export const SURGE_HIGH = 0.4; // m : en dessous, rien ne s'affiche
const [SURGE_STEP, SURGE_REACH, SURGE_NEAR] = [3 * HOUR, 72 * HOUR, 15]; // le dernier en km
export const surgeTimes = (now: number) => { const from = Math.floor(now / SURGE_STEP) * SURGE_STEP; return Array.from({ length: SURGE_REACH / SURGE_STEP + 1 }, (_, i) => from + i * SURGE_STEP); };
/** Case d'eau la plus proche de chaque port. La terre vaut 0 dans la grille. Null : aucune eau du modèle assez près. */
export function surgesIn(grid: Float32Array): Record<string, number | null> {
  const [west, south, east, north] = GRID.box;
  if (!grid.some((v) => v !== 0 && Math.abs(v) < 20)) throw new Error('grille vide');
  return Object.fromEntries(Object.entries(PORTS).map(([id, [, lon, lat]]) => {
    const [col, row] = [Math.floor((lon - west) / (east - west) * GRID.cols), Math.floor((north - lat) / (north - south) * GRID.rows)];
    let [best, km]: [number | null, number] = [null, SURGE_NEAR];
    for (let y = row - 3; y <= row + 3; y++) for (let x = col - 3; x <= col + 3; x++) {
      const value = grid[y * GRID.cols + x] as number;
      if (!value || !(Math.abs(value) < 20)) continue;
      const away = distance([lon, lat], [west + (x + 0.5) * (east - west) / GRID.cols, north - (y + 0.5) * (north - south) / GRID.rows]);
      if (away < km) [best, km] = [value, away];
    }
    return [id, best];
  }));
}
export interface Surge { name: string; peak: { t: number; height: number } | null }
/** Plus forte hausse à venir. Un port sans point prend celui dont il suit la marée. Null : le modèle ne dit rien ici. */
export function surgeAt(port: string, list: { t: number; heights: Record<string, number | null> }[], now: number): Surge | null {
  const source = DELAYS[port]?.from ?? port;
  const coming = list.flatMap(({ t, heights }) => { const height = heights[source] ?? null; return t < now - HOUR || height === null ? [] : [{ t, height }]; });
  if (!coming.length) return null;
  const peak = coming.reduce((a, b) => (b.height > a.height ? b : a));
  return { name: (PORTS[source] as [string, number, number])[0], peak: peak.height >= SURGE_HIGH ? peak : null };
}

// Fumée prévue et foyers d'incendie vus par satellite (Environnement Canada), et interdictions liées aux feux de forêt (Sécurité publique du Québec, CC-BY 4.0, tracés simplifiés).
import { SMOKE, SMOKE_BYTES, packed } from '../public/smoke.js';
import { distance } from './places.ts';
import type { Point } from './places.ts';

const GEOMET = 'https://geo.weather.gc.ca/geomet';
const HOUR = 3600;
const iso = (t: number) => new Date(t * 1000).toISOString().replace('.000', '');
const [WEST, SOUTH, EAST, NORTH] = SMOKE.box;

/** Part des incendies dans les particules fines près du sol. Un calcul toutes les 12 heures. */
const LAYER = 'RAQDPS.Sfc_PM2.5-WildfireSmokePlume';
export const SMOKE_EVERY = 12 * HOUR;
export const SMOKE_TIMES_URL = `${GEOMET}?service=WMS&version=1.3.0&request=GetCapabilities&layer=${LAYER}`;
export const smokeUrl = (run: number, t: number) => `${GEOMET}?service=WCS&version=2.0.1&request=GetCoverage&coverageid=${LAYER}`
  + `&subsettingcrs=EPSG:4326&outputcrs=EPSG:4326&subset=x(${WEST},${EAST})&subset=y(${SOUTH},${NORTH})&size=x(${SMOKE.cols})&size=y(${SMOKE.rows})`
  + `&format=image/tiff&time=${iso(t)}&dim_reference_time=${iso(run)}`;
/** kg/m³ -> un octet par case. */
export function packSmoke(values: Float32Array): Uint8Array<ArrayBuffer> {
  if (values.length !== SMOKE_BYTES || values.some((value) => !(value > -1e-9 && value < 1e-3))) throw new Error('fumée impossible');
  return Uint8Array.from(values, (value) => packed(value * 1e9));
}

/* Foyers : points chauds des deux derniers jours. */
const HOTSPOTS = `${GEOMET}?service=WFS&version=2.0.0&request=GetFeature&typenames=WildfireHotspots&outputformat=geojson&propertyname=rep_date`;
export const FIRES_URL = `${HOTSPOTS}&bbox=${SOUTH},${WEST},${NORTH},${EAST},urn:ogc:def:crs:EPSG::4326`;
/** Le plus vieux point du continent : il dit si la liste est tenue à jour, même quand le Québec n'a aucun foyer. */
export const OLDEST_URL = `${HOTSPOTS}&count=1`;
const FRESH = 4 * 24 * HOUR;
const SEEN = 60 * HOUR;
const GROUP = 4; // km : les points d'un même feu font un seul repère

interface Collection { features?: { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }[] }
/** Sans aucun point, la source répond par un texte vide. */
const featuresOf = (body: string) => {
  if (!body.trim()) return [];
  const { features } = JSON.parse(body) as Collection;
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  return features;
};
/** `t` : dernière détection. `count` : nombre de détections. */
export interface Fire { at: Point; t: number; count: number }
const pointsOf = (body: string) => featuresOf(body).flatMap(({ properties, geometry }) => {
  const t = Date.parse(`${String(properties?.rep_date).replace(' ', 'T')}Z`) / 1000;
  const [lon, lat] = (geometry?.coordinates ?? []) as number[];
  return Number.isFinite(t) && Number.isFinite(lon) && Number.isFinite(lat) ? [{ at: [lon, lat] as Point, t }] : [];
});
export function parseFires(body: string, oldest: string, now: number): Fire[] {
  const [first] = pointsOf(oldest);
  if (!first || now - first.t > FRESH) throw new Error('foyers trop vieux');
  const fires: Fire[] = [];
  // Une case de la grille garde ses foyers : un gros feu donne des milliers de points.
  const cells = new Map<string, Fire[]>();
  for (const { at, t } of pointsOf(body).filter((point) => now - point.t < SEEN)) {
    const [column, row] = [Math.floor(at[0] / 0.1), Math.floor(at[1] / 0.1)];
    const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cells.get(`${column + i}/${row + j}`) ?? []));
    const same = near.find((fire) => distance(fire.at, at) < GROUP);
    if (same) { same.count += 1; same.t = Math.max(same.t, t); continue; }
    const fire = { at: [Number(at[0].toFixed(3)), Number(at[1].toFixed(3))] as Point, t, count: 1 };
    fires.push(fire);
    cells.set(`${column}/${row}`, [...(cells.get(`${column}/${row}`) ?? []), fire]);
  }
  return fires;
}

/* Interdictions. Sans mesure en place, la source publie un minuscule triangle nommé « AUCUNE ». */
export type BanKind = 'open' | 'access';
const BANS: Record<BanKind, string> = { open: 'msp_interdiction_feu_ciel_ouvert_ifco', access: 'msp_interdiction_circuler_foret_icaf' };
export const banUrl = (kind: BanKind) => `https://geoegl.msp.gouv.qc.ca/apis/wss/complet.fcgi?service=wfs&version=1.1.0&request=getfeature&typename=${BANS[kind]}&outputformat=geojson&srsName=epsg:4326`;
export interface Ban { kind: BanKind; area: Point[][][] }
const FINE = 0.5; // km entre deux points gardés d'un contour
export function parseBans(body: string, kind: BanKind): Ban[] {
  const features = featuresOf(body);
  // Une liste vide n'est pas la réponse habituelle : elle ne prouve pas qu'aucune mesure n'est en place.
  if (!features.length) throw new Error('aucune mesure lisible');
  return features.flatMap(({ properties, geometry }) => {
    if (/^\s*aucune\b/i.test(String(properties?.mes_prev ?? ''))) return [];
    const polygons = (geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []) as number[][][][];
    const area = polygons.map((rings) => rings.map((ring) => {
      const kept: Point[] = [];
      ring.forEach(([x, y], i) => {
        const point: Point = [Number((x as number).toFixed(3)), Number((y as number).toFixed(3))];
        const last = kept.at(-1);
        if (!last || i === ring.length - 1 || distance(last, point) >= FINE) kept.push(point);
      });
      return kept;
    }).filter((ring) => ring.length > 3)).filter((rings) => rings.length);
    if (!area.length) throw new Error('contour illisible');
    return [{ kind, area }];
  });
}

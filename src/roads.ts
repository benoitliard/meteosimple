// État des routes, travaux, avertissements et caméras de Québec 511.
// Données ouvertes du ministère des Transports et de la Mobilité durable (CC-BY 4.0), simplifiées ici. Codes et règles repris du projet acurite.
import { distance } from './places.ts';
import type { Point } from './places.ts';
import type { Copy } from './source.ts';
import type { Official } from './weather.ts';

export const NEAR = 25; // km autour du lieu
const LIFE = 2 * 3600; // s : lu il y a plus longtemps, un état est inconnu
const STEP = 2; // km entre deux points gardés d'un tracé : il sert seulement à mesurer une distance
const FINE = 0.3; // km : tracé dessiné sur la carte

type Layer = 'conditions_routieres' | 'evenements' | 'chantiers_mtmdet' | 'infos_cameras';
export const roadsUrl = (layer: Layer) => `https://ws.mapserver.transports.gouv.qc.ca/swtq?${new URLSearchParams({
  service: 'wfs', version: '2.0.0', request: 'getfeature', typename: `ms:${layer}`, srsname: 'EPSG:4326', outputformat: 'geojson',
})}`;

/** `lines` : seulement pour la carte. */
interface Traced { path: Point[]; lines?: Point[][] }
export interface Segment extends Traced { route: string; from: string; to: string; region: string; code: string; surface: string; sightCode: string; sight: string; drifts: boolean; since: number | null }
export interface RoadEvent extends Traced { route: string; region: string; what: string; closed: boolean; where: string; cause: string; detour: string; since: number | null }
export interface Work extends Traced { route: string; text: string; from: number | null; to: number | null }
export interface Camera extends Traced { id: string; name: string }

type Properties = Record<string, unknown>;
const clean = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim() : '');
const inline = (value: unknown) => clean(value).replace(/([.,;:]?)\n/g, (_, end: string) => `${end || ','} `);

const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
/** « 2026-12-25T04:46:41 » ou « 2026/12/28 08:00:00 », heure du Québec -> secondes, ou null */
export function quebecTime(value: unknown): number | null {
  const p = /^(\d{4})[-/](\d\d)[-/](\d\d)[T ](\d\d):(\d\d)/.exec(clean(value))?.slice(1).map(Number) as [number, number, number, number, number] | undefined;
  if (!p) return null;
  const wanted = Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4]);
  let guess = wanted;
  for (let i = 0; i < 2; i++) guess += wanted - Date.parse(`${clock.format(guess).replace(', ', 'T')}Z`);
  return guess / 1000;
}

function linesOf(geometry: unknown, step: number, decimals: number): Point[][] {
  const { type, coordinates } = (geometry ?? {}) as { type?: string; coordinates?: unknown };
  const lines = (type === 'Point' ? [[coordinates]] : type === 'LineString' ? [coordinates] : type === 'MultiLineString' ? coordinates : []) as number[][][];
  const round = (value: number) => Number(value.toFixed(decimals));
  return lines.map((line) => {
    const kept: Point[] = [];
    line.forEach(([x, y], i) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const point: Point = [round(x as number), round(y as number)];
      const last = kept.at(-1);
      if (last && i < line.length - 1 && distance(last, point) < step) return;
      kept.push(point);
    });
    return kept;
  }).filter((line) => line.length);
}

const reader = <T extends Traced>(read: (p: Properties, path: Point[]) => T | null) => (body: string, drawn = false): T[] => {
  const { features } = JSON.parse(body) as { features?: { properties?: Properties; geometry?: unknown }[] };
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  return features.flatMap(({ properties, geometry }) => {
    const path = linesOf(geometry, STEP, 3).flat();
    const item = properties && path.length ? read(properties, path) : null;
    return item ? [drawn ? { ...item, lines: linesOf(geometry, FINE, 4) } : item] : [];
  });
};

/** Champ dans la langue demandée ; s'il manque, le français. */
const said = (p: Properties, french: string, english: string, official: Official) => (official === 'en' && clean(p[english])) || clean(p[french]);
export const parseSegments = (body: string, drawn = false, official: Official = 'fr') => reader<Segment>((p, path) => ({
  route: clean(p.NumeroRoute), from: said(p, 'LocalisationDebutFR', 'LocalisationDebutEN', official), to: said(p, 'LocalisationFinFR', 'LocalisationFinEN', official), region: clean(p.NomRegion),
  code: clean(p.CodeEtatChaussee), surface: said(p, 'DescriptionEtatChausseeFR', 'DescriptionEtatChausseeEN', official), sightCode: clean(p.CodeVisibilite), sight: said(p, 'DescriptionVisibiliteFR', 'DescriptionVisibiliteEN', official),
  drifts: p.IndicateurPresenceLamesNeige === 'O', since: quebecTime(p.EnVigueurDepuis), path,
}))(body, drawn);
/** Québec 511 publie les fermetures et les avertissements en français seulement. */
export const parseEvents = reader<RoadEvent>((p, path) => {
  const [what, where] = [inline(p.entrave), [inline(p.localisation), inline(p.municipalite)].filter(Boolean).join(', ')];
  // Parfois, seul le texte dit que la route ou le pont est fermé.
  const closed = what ? /^fermeture$/i.test(what) : /(^|[^\p{L}])fermée?s?([^\p{L}]|$)/u.test(where);
  return what || where ? { route: clean(p.numeroRoute), region: clean(p.regions), what: what || (closed ? 'Fermeture' : ''), closed, where, cause: inline(p.cause), detour: inline(p.detour), since: quebecTime(p.enVigueurDepuis), path } : null;
});
export const parseWorks = (body: string, drawn = false, official: Official = 'fr') => reader<Work>((p, path) => ({ route: clean(p.routeAutoroute), text: said(p, 'descriptionFrancais', 'descriptionAnglais', official), from: quebecTime(p.debut), to: quebecTime(p.fin), path }))(body, drawn);
export const parseCameras = (body: string, drawn = false, official: Official = 'fr') => reader<Camera>((p, path) => {
  const id = /^\d{1,8}$/.exec(clean(p.IDEcamera))?.[0]; // il entre dans un lien
  return id ? { id, name: said(p, 'DescriptionLocalisationFr', 'DescriptionLocalisationEn', official), path } : null;
})(body, drawn);

/** Rien à signaler : seulement si tout est connu. Un code nouveau n'est jamais une route dégagée. */
export const isGood = ({ code, sightCode, drifts }: Segment) => (code === 'Ds' || code === 'Dm') && sightCode === 'B' && !drifts;

const SURFACES: Record<string, string> = { Ds: 'clear', Dm: 'clear', PE: 'partly', PG: 'partly', PCND: 'partly', E: 'covered', G: 'covered', CND: 'covered' };
/** Couleur du tronçon sur la carte. Un code nouveau reste « unknown ». */
export const surfaceOf = ({ code }: Segment) => SURFACES[code] ?? 'unknown';
export const poorSight = ({ sightCode }: Segment) => sightCode === 'R' || sightCode === 'N';

const far = (at: Point, { path }: Traced) => Math.min(...path.map((point) => distance(at, point)));
const around = <T extends Traced>(at: Point, items: T[]): T[] => items.map((item) => [far(at, item), item] as const).filter(([km]) => km <= NEAR).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
const isSouth = (region: string) => /Bas-Saint-Laurent|Chaudière/.test(region);

export type Reading<T> = Copy<T[]> | null;
export interface Sources { segments: Reading<Segment>; events: Reading<RoadEvent>; works: Reading<Work>; cameras: Reading<Camera> }
export interface Roads { at: number | null; season: boolean; segments: Segment[] | null; events: RoadEvent[] | null; works: Work[] | null; cameras: Camera[]; sure: boolean }

/** Une lecture trop vieille ne dit plus rien. */
export const alive = <T>(copy: Reading<T>, now: number): T[] | null => (copy && now - copy.at < LIFE ? copy.data : null);

/** Ce qui est vrai maintenant près du lieu, du plus proche au plus loin. `null` : inconnu. */
export function roadsAt({ segments, events, works, cameras }: Sources, at: Point, now: number): Roads {
  const known = <T extends Traced>(copy: Reading<T>) => { const data = alive(copy, now); return data && around(at, data); };
  const [near, notes] = [known(segments), known(events)];
  // En aval de l'île d'Orléans, aucun pont : l'autre rive est proche à vol d'oiseau, pas par la route.
  const south = near?.[0] && at[0] > -70.85 ? isSouth(near[0].region) : null;
  const reachable = ({ region }: { region: string }) => south === null || isSouth(region) === south;
  return {
    at: near && segments ? segments.at : null, season: Boolean(segments?.data.length),
    segments: near?.filter(reachable) ?? null, events: notes?.filter(reachable) ?? null,
    works: known(works)?.filter(({ to }) => to === null || to > now) ?? null,
    cameras: around(at, cameras?.data ?? []), // une caméra ne bouge pas
    sure: Boolean(notes && known(works)) && !events?.failing && !works?.failing, // faux : une fermeture peut manquer
  };
}

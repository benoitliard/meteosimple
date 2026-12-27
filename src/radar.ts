// Radar : une grille fixe de tuiles, la même pour tous. Le nombre de lectures ne dépend donc pas du nombre de villes.
const GEOMET = 'https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0';
const LAYER = 'Radar_1km_SfcPrecipType';
const NEXT_LAYER = 'Radar_1km_RainPrecipRate-Extrapolation'; // échos du radar déplacés, environ 70 min d'avance
export const NEXT_URL = `${GEOMET}&request=GetCapabilities&layer=${NEXT_LAYER}`;
export const TIMES_URL = `${GEOMET}&request=GetCapabilities&layer=${LAYER}`;
/** Mètres EPSG:3857. Mêmes valeurs dans public/map.js. */
export const GRID = { west: -9_000_000, north: 7_100_000, size: 700_000, columns: 4, rows: 3 };
/** Zone que les radars voient. Hors d'elle, une image vide ne veut pas dire un temps sec. */
export const coverUrl = ([lon, lat]: [number, number]) => `${GEOMET}&request=GetFeatureInfo&layers=RADAR_COVERAGE_RRAI&query_layers=RADAR_COVERAGE_RRAI&crs=EPSG:4326`
  + `&bbox=${lat - 0.02},${lon - 0.02},${lat + 0.02},${lon + 0.02}&width=3&height=3&i=1&j=1&info_format=application/json`;
export function parseCover(body: string): boolean {
  const { features } = JSON.parse(body) as { features?: unknown[] };
  if (!Array.isArray(features)) throw new Error('réponse inattendue');
  return features.length > 0;
}
const FRAMES = 16; // une heure et demie, par pas de 6 min : la page montre la dernière heure, et une page ouverte garde ses images
const PACE = 360; // s

const iso = (t: number) => new Date(t * 1000).toISOString().replace('.000', '');

/** Heures offertes par le radar, la plus récente à la fin. */
export function parseTimes(xml: string): number[] {
  const [, from, to, step] = /<Dimension name="time"[^>]*>\s*([^<\s/]+)\/([^<\s/]+)\/PT(\d+)M\s*</.exec(xml) ?? [];
  const [first, last, pace] = [Date.parse(from ?? '') / 1000, Date.parse(to ?? '') / 1000, Number(step) * 60];
  if (!(first <= last && pace > 0)) throw new Error('aucune heure de radar');
  const times: number[] = [];
  for (let t = last; t >= first && times.length < FRAMES; t -= pace) times.unshift(t);
  return times;
}

/* Satellite GOES-Est et foudre : la même image de tout le Québec pour tous. La foudre remonte à trois heures. */
const SKY_LAYER = 'GOES-East_1km_VisibleIRSandwich-NightMicrophysicsIR';
const FLASHES = 'Lightning_2.5km_Density';
const HALF = 1800; // s
export const SATELLITE_URL = `${GEOMET}&request=GetCapabilities&layer=${SKY_LAYER}`;
export const FLASHES_URL = `${GEOMET}&request=GetCapabilities&layer=${FLASHES}`;
export const lastTime = (xml: string): number => parseTimes(xml).at(-1) as number;
/** Une image par demi-heure, plus la dernière. `latest` : la plus récente que les deux sources ont. */
export function satelliteTimes(latest: number): number[] {
  const whole = Math.floor(latest / HALF) * HALF;
  return [...Array.from({ length: 5 }, (_, i) => whole - (4 - i) * HALF), ...(latest > whole ? [latest] : [])];
}
/** Une page ouverte peut encore lire les images d'il y a trois heures. */
export const isSeen = (latest: number, t: number): boolean => t % 600 === 0 && t <= latest && latest - t <= 3 * 3600;
/** Image du Nunavik, plus au nord et plus haute. Mêmes valeurs dans public/map.js. */
export const NORTH = { north: 9_200_000, rows: 4 };
export const satelliteUrl = (kind: 'nuages' | 'foudre', t: number, up = false, { north, rows } = up ? NORTH : GRID) => `${GEOMET}&request=GetMap&layers=${kind === 'nuages' ? SKY_LAYER : FLASHES}&styles=&crs=EPSG:3857`
  + `&bbox=${GRID.west},${north - rows * GRID.size},${GRID.west + GRID.columns * GRID.size},${north}&width=1120&height=${rows * 280}`
  + `&format=${kind === 'nuages' ? 'image/jpeg' : 'image/png&transparent=true'}&time=${iso(t)}`;

/** Heure du calcul le plus récent. */
export function parseRun(xml: string): number {
  const run = Date.parse(/<Dimension name="reference_time"[^>]*\bdefault="([^"]+)"/.exec(xml)?.[1] ?? '') / 1000;
  if (!Number.isFinite(run)) throw new Error('aucune extrapolation');
  return run;
}
/** Une heure de prévision, par pas de 12 min. */
export const nextTimes = (run: number): number[] => Array.from({ length: 6 }, (_, i) => run + (i + 1) * 2 * PACE);
/** Une page ouverte il y a moins de 30 min peut encore lire son calcul. Toute autre adresse est refusée. */
export const isOffered = (latest: number, run: number, t: number): boolean => run <= latest && latest - run <= 1800 && (latest - run) % PACE === 0 && nextTimes(run).includes(t);

/** `spot` : colonne et rangée d'une tuile, ou `null` pour tout le Québec en une image, à 2,5 km par pixel. */
export function tileUrl(t: number, spot: [column: number, row: number] | null, run: number | null = null): string {
  const [column, row] = spot ?? [0, 0];
  const west = GRID.west + column * GRID.size;
  const north = GRID.north - row * GRID.size;
  const [wide, high] = spot ? [1, 1] : [GRID.columns, GRID.rows];
  const pixels = spot ? 700 : 280; // par tuile
  return `${GEOMET}&request=GetMap&layers=${run ? NEXT_LAYER : LAYER}&styles=${run ? 'Radar-Rain_Dis-14colors_Fr' : 'SfcPrecipType_Dis_Fr'}&crs=EPSG:3857`
    + `&bbox=${west},${north - high * GRID.size},${west + wide * GRID.size},${north}&width=${wide * pixels}&height=${high * pixels}&format=image/png&transparent=true`
    + `&time=${iso(t)}${run ? `&dim_reference_time=${iso(run)}` : ''}`;
}

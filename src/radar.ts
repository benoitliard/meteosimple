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

export function tileUrl(t: number, column: number, row: number, run: number | null = null): string {
  const west = GRID.west + column * GRID.size;
  const north = GRID.north - row * GRID.size;
  return `${GEOMET}&request=GetMap&layers=${run ? NEXT_LAYER : LAYER}&styles=${run ? 'Radar-Rain_Dis-14colors_Fr' : 'SfcPrecipType_Dis_Fr'}&crs=EPSG:3857`
    + `&bbox=${west},${north - GRID.size},${west + GRID.size},${north}&width=700&height=700&format=image/png&transparent=true`
    + `&time=${iso(t)}${run ? `&dim_reference_time=${iso(run)}` : ''}`;
}

// Vent prévu à 10 m, modèle HRDPS-WEonG d'Environnement Canada : une grille par heure, environ 6 km par case. Repris du projet acurite.
const [WEST, SOUTH, EAST, NORTH] = [-81, 41.5, -56, 63]; // mêmes valeurs dans public/wind.js
const COLS = 300;
const ROWS = 374;
const CELLS = COLS * ROWS;
export const GRID = { box: [WEST, SOUTH, EAST, NORTH] as [number, number, number, number], cols: COLS, rows: ROWS };
const GEOMET = 'https://geo.weather.gc.ca/geomet';
const LAYER = 'HRDPS-WEonG_2.5km_Wind';
const HOUR = 3600;
const iso = (t: number) => new Date(t * 1000).toISOString().replace('.000', '');

export interface Winds { run: number; times: number[] }
export const timesUrl = (layer: string) => `${GEOMET}?service=WMS&version=1.3.0&request=GetCapabilities&layer=${layer}`;
export const gridUrl = (layer: string, run: number, t: number) => `${GEOMET}?service=WCS&version=2.0.1&request=GetCoverage&coverageid=${layer}`
  + `&subsettingcrs=EPSG:4326&outputcrs=EPSG:4326&subset=x(${WEST},${EAST})&subset=y(${SOUTH},${NORTH})&size=x(${COLS})&size=y(${ROWS})`
  + `&format=image/tiff&time=${iso(t)}&dim_reference_time=${iso(run)}`;
export const WINDS_URL = timesUrl(`${LAYER}Speed`);
/** « Speed » en m/s ; « Dir » en degrés, d'où vient le vent. */
export const windUrl = (kind: 'Speed' | 'Dir', run: number, t: number) => gridUrl(`${LAYER}${kind}`, run, t);

export function parseWinds(xml: string): Winds {
  const range = /<Dimension name="time"[^>]*>\s*([^<\s/]+)\/([^<\s/]+)\/PT1H\s*</.exec(xml);
  const reference = /<Dimension name="reference_time"[^>]*default="([^"]+)"/.exec(xml);
  const [from, to, run] = [range?.[1], range?.[2], reference?.[1]].map((text) => Date.parse(text ?? '') / 1000) as [number, number, number];
  if (![from, to, run].every(Number.isFinite) || to < from || to - from > 100 * HOUR) throw new Error('aucune heure de vent');
  return { run, times: Array.from({ length: (to - from) / HOUR + 1 }, (_, i) => from + i * HOUR) };
}
/** Une page ouverte peut encore lire le calcul précédent. Toute autre adresse est refusée. */
export const isBlowing = ({ run: latest, times }: Winds, run: number, t: number, every = 6 * HOUR): boolean => (run === latest || run === latest - every) && t % HOUR === 0 && t >= run && t <= run + 48 * HOUR && t <= (times.at(-1) ?? 0);

/** Lit le seul format rendu par la source : TIFF petit-boutiste, une bande de nombres de 32 bits, sans compression. */
export function parseTiff(buffer: ArrayBuffer, cols = COLS, height = ROWS): Float32Array {
  const view = new DataView(buffer);
  if (view.byteLength < 8 || view.getUint32(0, true) !== 0x002a4949) throw new Error('grille illisible');
  const at = view.getUint32(4, true);
  const tags = new Map<number, (n: number) => number>();
  for (let i = 0; i < view.getUint16(at, true); i++) {
    const entry = at + 2 + i * 12;
    const size = view.getUint16(entry + 2, true) === 3 ? 2 : 4;
    const from = size * view.getUint32(entry + 4, true) <= 4 ? entry + 8 : view.getUint32(entry + 8, true);
    tags.set(view.getUint16(entry, true), (n) => (size === 2 ? view.getUint16(from + n * 2, true) : view.getUint32(from + n * 4, true)));
  }
  const tag = (id: number) => tags.get(id)?.(0);
  const [strips, rows] = [tags.get(273), tag(278)];
  if (tag(256) !== cols || tag(257) !== height || tag(258) !== 32 || tag(259) !== 1 || tag(277) !== 1 || tag(339) !== 3 || !strips || !rows) throw new Error('grille inattendue');
  const values = new Float32Array(cols * height);
  const strip = rows * cols;
  for (let i = 0; i < values.length; i++) values[i] = view.getFloat32(strips(Math.floor(i / strip)) + (i % strip) * 4, true);
  return values;
}

/** Deux octets par case : vers l'est, puis vers le nord, en km/h, du nord-ouest au sud-est. La vitesse plafonne à 127 km/h. */
export function packWind(speeds: Float32Array, directions: Float32Array): Int8Array<ArrayBuffer> {
  const grid = new Int8Array(CELLS * 2);
  for (let i = 0; i < CELLS; i++) {
    const [speed, from] = [speeds[i] as number, directions[i] as number];
    // Hors du modèle, la source met un nombre impossible. Un arrondi donne parfois 360,0002 degrés.
    if (!(speed >= 0 && speed < 150 && from > -1 && from < 361)) throw new Error('vent impossible');
    const kmh = Math.min(speed * 3.6, 127);
    const angle = from * Math.PI / 180;
    grid[i * 2] = Math.round(-kmh * Math.sin(angle));
    grid[i * 2 + 1] = Math.round(-kmh * Math.cos(angle));
  }
  return grid;
}

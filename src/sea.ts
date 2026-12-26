// Fleuve et golfe : vagues, courants, glaces et température de l'eau prévus (Environnement Canada), et bouées de l'Observatoire global du Saint-Laurent.
import { CURRENT_UNIT, KINDS, NONE, SEA } from '../public/sea.js';
import type { SeaKind } from '../public/sea.js';
import type { Point } from './places.ts';

const GEOMET = 'https://geo.weather.gc.ca/geomet';
const iso = (t: number) => new Date(t * 1000).toISOString().replace('.000', '');
const WATER = 'CIOPS-East_2km_SeaWaterPotentialTemp_0.5m'; // en kelvins ; nulle sur la terre : elle dit où est l'eau
const LAYERS: Record<SeaKind, string[]> = {
  vagues: ['RDWPS_2.5km_SignificantWaveHeight'], glaces: ['CIOPS-East_2km_SeaIceAreaFraction', WATER], eau: [WATER],
  courants: ['CIOPS-East_2km_SeaWaterVelocityX_0.5m', 'CIOPS-East_2km_SeaWaterVelocityY_0.5m', WATER],
};
export const isSea = (kind: string): kind is SeaKind => Object.hasOwn(LAYERS, kind);
export const seaTimesUrl = (kind: SeaKind) => `${GEOMET}?service=WMS&version=1.3.0&request=GetCapabilities&layer=${LAYERS[kind][0]}`;
const [WEST, SOUTH, EAST, NORTH] = SEA.box;
export const seaUrls = (kind: SeaKind, run: number, t: number) => LAYERS[kind].map((layer) => `${GEOMET}?service=WCS&version=2.0.1&request=GetCoverage&coverageid=${layer}`
  + `&subsettingcrs=EPSG:4326&outputcrs=EPSG:4326&subset=x(${WEST},${EAST})&subset=y(${SOUTH},${NORTH})&size=x(${SEA.cols})&size=y(${SEA.rows})`
  + `&format=image/tiff&time=${iso(t)}&dim_reference_time=${iso(run)}`);

const REACH = 3; // cases : la rive du modèle est grossière, le vrai rivage découpe ensuite la couche
/** Près de la rive, une case vide (NaN) prend la moyenne de ses voisines. */
function spread(start: Float32Array, reach: number): Float32Array {
  let grid = start;
  for (let pass = 0; pass < reach; pass++) {
    const before = grid;
    grid = before.map((value, i) => {
      if (!Number.isNaN(value)) return value;
      const [column, row] = [i % SEA.cols, Math.floor(i / SEA.cols)];
      let [sum, count] = [0, 0];
      for (let y = Math.max(0, row - 1); y <= Math.min(SEA.rows - 1, row + 1); y++) for (let x = Math.max(0, column - 1); x <= Math.min(SEA.cols - 1, column + 1); x++) {
        const near = before[y * SEA.cols + x] as number;
        if (!Number.isNaN(near)) { sum += near; count += 1; }
      }
      return count ? sum / count : NaN;
    });
  }
  return grid;
}
/** Une grille par couche lue -> octets pour le navigateur. Une grille sans aucune donnée est refusée. */
export function packSea(kind: SeaKind, grids: Float32Array[]): Uint8Array<ArrayBuffer> | Int8Array<ArrayBuffer> {
  const water = kind === 'vagues' ? null : grids.at(-1) as Float32Array;
  // Vagues : le modèle écrit 0 sur la terre comme sous la glace. Zéro ne veut donc pas dire mer calme.
  const known = (i: number, value: number) => (water ? (water[i] as number) > 200 && (water[i] as number) < 330 : value > 0 && value < 30);
  const read = (grid: Float32Array, change: (value: number) => number) => {
    const kept = grid.map((value, i) => (known(i, value) ? change(value) : NaN));
    if (kept.every(Number.isNaN)) throw new Error('grille vide');
    return spread(kept, kind === 'courants' ? 1 : REACH); // les traces du courant passent par-dessus la terre : elles débordent moins
  };
  if (kind === 'courants') {
    const [east, north] = grids.slice(0, 2).map((grid) => read(grid, (v) => {
      if (Math.abs(v) > 10) throw new Error('courant impossible');
      return v * 3.6 / CURRENT_UNIT;
    })) as [Float32Array, Float32Array];
    const packed = new Int8Array(east.length * 2);
    // Eau immobile : 1 au lieu de 0, car deux zéros veulent dire « aucune donnée ».
    for (let i = 0; i < east.length; i++) {
      if (Number.isNaN(east[i])) continue;
      const [x, y] = [east[i], north[i]].map((v) => Math.max(-127, Math.min(127, Math.round(v as number)))) as [number, number];
      packed.set([x || y ? x : 1, y], i * 2);
    }
    return packed;
  }
  const { from, step } = KINDS[kind];
  const change = { vagues: (v: number) => v, glaces: (v: number) => v * 100, eau: (v: number) => v - 273.15 }[kind];
  return Uint8Array.from(read(grids[0] as Float32Array, change), (v) => (Number.isNaN(v) ? NONE : Math.max(0, Math.min(NONE - 1, Math.round((v - from) / step)))));
}

/* Bouées Viking du ministère des Pêches et des Océans, diffusées par l'Observatoire. Mesures provisoires, sans contrôle de qualité. */
const COLUMNS = ['station_id', 'time', 'longitude', 'latitude', 'WSPD_01', 'GSPD_01', 'WDIR_01', 'DRYT_01', 'TE90_01', 'VTDH_01', 'VMXL_01'];
export const BUOYS_PAGE = 'https://catalogue.ogsl.ca/fr/dataset/ca-cioos_06f7045a-51a5-474b-9c27-7670b737e4f1';
/** Dernière mesure de chaque bouée depuis un an : elles sont retirées chaque hiver. */
export const buoysUrl = (now: number) => `https://erddap.ogsl.ca/erddap/tabledap/mpoPmzaVikingBuoysTimeseries.json?${COLUMNS.join()}&time%3E=${iso(Math.floor(now / 86400 - 365) * 86400)}&orderByMax(%22station_id,time%22)`;
export const BUOY_FRESH = 6 * 3600; // s : au-delà, la mesure ne dit plus l'état de la mer
/** Vent en km/h, `from` en degrés, températures en °C, vagues en m. */
export interface Buoy { id: string; t: number; at: Point; wind: number | null; gust: number | null; from: number | null; air: number | null; water: number | null; waves: number | null; highest: number | null }
export function parseBuoys(body: string): Buoy[] {
  const { table } = JSON.parse(body) as { table?: { columnNames?: unknown[]; rows?: unknown[][] } };
  if (!Array.isArray(table?.rows) || table.columnNames?.join() !== COLUMNS.join()) throw new Error('réponse inattendue');
  return table.rows.flatMap(([id, time, lon, lat, ...values]) => {
    const t = Date.parse(String(time)) / 1000;
    if (typeof id !== 'string' || !Number.isFinite(t) || typeof lon !== 'number' || typeof lat !== 'number') return [];
    // Aucun contrôle de qualité à la source : une valeur impossible est écartée.
    const within = (i: number, low: number, high: number, times = 1) => { const v = values[i]; return typeof v === 'number' && v >= low && v <= high ? v * times : null; };
    return [{ id, t, at: [lon, lat] as Point, wind: within(0, 0, 60, 3.6), gust: within(1, 0, 80, 3.6), from: within(2, 0, 360), air: within(3, -40, 45), water: within(4, -2.5, 30), waves: within(5, 0, 20), highest: within(6, 0, 35) }];
  }).sort((a, b) => a.at[0] - b.at[0]);
}

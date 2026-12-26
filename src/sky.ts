// Température à 2 m et couverture nuageuse prévues, modèle HRDPS d'Environnement Canada : une grille par heure, environ 6 km par case.
import { SKY, SKY_BYTES } from '../public/sky.js';
import type { SkyKind } from '../public/sky.js';
import { gridUrl, timesUrl } from './wind.ts';

const LAYERS: Record<SkyKind, string> = { temperature: 'HRDPS.CONTINENTAL_TT', nuages: 'HRDPS.CONTINENTAL_NT' };
const LIMITS: Record<SkyKind, [number, number]> = { temperature: [-60, 55], nuages: [-1, 101] };
export const isSky = (kind: string): kind is SkyKind => Object.hasOwn(LAYERS, kind);
export const skyTimesUrl = (kind: SkyKind) => timesUrl(LAYERS[kind]);
export const skyUrl = (kind: SkyKind, run: number, t: number) => gridUrl(LAYERS[kind], run, t);
/** °C ou % -> un octet par case. Une valeur impossible refuse la grille. */
export function packSky(kind: SkyKind, values: Float32Array): Uint8Array<ArrayBuffer> {
  const [low, high] = LIMITS[kind];
  if (values.length !== SKY_BYTES || values.some((value) => !(value >= low && value <= high))) throw new Error(`${kind} : valeur impossible`);
  const { from, step } = SKY[kind];
  return Uint8Array.from(values, (value) => Math.max(0, Math.min(255, Math.round((value - from) / step))));
}

export type SkyKind = 'temperature' | 'nuages';
export const SKY_BYTES: number;
export const SKY: Record<SkyKind, { from: number; step: number; scale: [number, number[]][] }>;
export const CLOUD_LEVELS: [number, string][];
export function skyAt(kind: SkyKind, grid: ArrayLike<number>, lon: number, lat: number): number;
export function skyColors(kind: SkyKind, grid: ArrayLike<number>, width: number, height: number): Uint8ClampedArray;

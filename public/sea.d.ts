export type SeaKind = 'vagues' | 'glaces' | 'eau' | 'courants';
export const SEA: { box: [number, number, number, number]; cols: number; rows: number };
export const NONE: number;
export const CURRENT_UNIT: number;
export const KINDS: Record<'vagues' | 'glaces' | 'eau', { from: number; step: number; scale: [number, number[]][] }> & { courants: { scale: [number, number[]][] } };
export function bytesOf(kind: SeaKind): number;
export function seaAt(kind: SeaKind, grid: ArrayLike<number>, lon: number, lat: number, least?: number): number | number[] | null;
export function shadeOf(scale: [number, number[]][], value: number): number[];
export function seaColors(kind: SeaKind, grid: ArrayLike<number>, width: number, height: number): Uint8ClampedArray;

export const AURORA: { west: number; north: number; cols: number; rows: number };
export const AURORA_SCALE: [number, number[]][];
export const DARK: number;
export function auroraAt(grid: ArrayLike<number>, lon: number, lat: number): number;
export function auroraColors(grid: ArrayLike<number>, width: number, height: number): Uint8ClampedArray;
export function sunAltitude(t: number, at: readonly [number, number]): number;

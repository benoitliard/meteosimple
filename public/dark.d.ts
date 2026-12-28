export const YEAR: number;
export const DARK_GRID: { box: [number, number, number, number]; cols: number; rows: number };
export const DARK_LEVELS: [number, string, [number, number, number]][];
export function levelOf(value: number): [number, string, [number, number, number]];
export function parseDark(data: unknown): Uint8Array;
export function darkAt(grid: ArrayLike<number>, lon: number, lat: number): number;
export function darkColors(grid: ArrayLike<number>, width: number, height: number): Uint8ClampedArray;

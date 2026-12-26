export const SNOW_BYTES: number;
export function packedSnow(cm: number): number;
export const SOME: number;
export const SNOW: { scale: [number, number[]][] };
export function snowAt(grid: ArrayLike<number>, lon: number, lat: number): number;
export function snowColors(grid: ArrayLike<number>, width: number, height: number): Uint8ClampedArray;

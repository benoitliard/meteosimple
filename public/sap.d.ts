import type { Point } from '../src/places.ts';
export type Sap = 'likely' | 'maybe' | 'cold' | 'warm';
export function isSapSeason(date: Date): boolean;
export function hasMaples(at: Point): boolean;
export function sapOf(low: number | null, high: number | null): Sap | null;
export const SAP_WORDS: Record<Sap, string>;

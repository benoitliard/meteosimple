export type Draft = 'atj' | 'iu';
export const DRAFTS: Record<Draft, { name: string; french: string; hello: string | null; from: string; words: Record<string, string>; more: Record<string, string> }>;
export function momentWords(draft: Draft, now: { day: string; condition: string | null; wind: number | null; temp: number | null }): [string, string][];
export function drafted(draft: Draft | null, text: string): string;

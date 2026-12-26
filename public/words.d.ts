export type Lang = 'fr' | 'en' | 'es' | 'ar';
export type Table = Record<string, readonly [en: string, es: string, ar: string]>;
export const LANGS: Lang[];
export const LOCALES: Record<Lang, string>;
export function arabize(text: string): string;
export function phrase(table: Table, lang: Lang, text: string): string;
export function translate(table: Table, lang: Lang, text: string, values?: Record<string, unknown>): string;

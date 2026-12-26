// Langue de la page, lue dans <html lang>. Le français n'a pas de dictionnaire à charger.
import { LANGS, LOCALES, arabize, translate } from './words.js';

export { LANGS };
export const lang = LANGS.find((name) => document.documentElement.lang.startsWith(name)) ?? 'fr';
/** Début des adresses : « » en français, « /en » en anglais. */
export const base = lang === 'fr' ? '' : `/${lang}`;
export const locale = LOCALES[lang];
const { TEXTS } = lang === 'fr' ? { TEXTS: {} } : await import('./texts.js');
export const tr = (text, values) => translate(TEXTS, lang, text, values);
export const shown = (text) => (lang === 'ar' ? arabize(text) : text);

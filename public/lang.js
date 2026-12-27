// Langue de la page, lue dans <html lang>. Le français n'a pas de dictionnaire à charger.
import { DRAFTS, drafted } from './drafts.js';
import { LANGS, LOCALES, arabize, translate } from './words.js';

export { LANGS };
export const lang = LANGS.find((name) => document.documentElement.lang.startsWith(name)) ?? 'fr';
/** Essai dans une langue autochtone : quelques mots, sur une page restée en français. */
const draft = Object.keys(DRAFTS).find((name) => name === document.documentElement.dataset.draft) ?? null;
/** Langue choisie dans le menu, essais compris. */
export const chosen = draft ?? lang;
export const CHOICES = [...LANGS, ...Object.keys(DRAFTS)];
/** Début des adresses : « » en français, « /en » en anglais. */
export const base = chosen === 'fr' ? '' : `/${chosen}`;
export const locale = LOCALES[lang];
const { TEXTS } = lang === 'fr' ? { TEXTS: {} } : await import('./texts.js');
export const tr = (text, values) => translate(TEXTS, lang, drafted(draft, text), values);
/** Nom d'un jour, dans la langue de l'essai s'il y en a un. */
export const dayName = (text) => drafted(draft, text);
export const shown = (text) => (lang === 'ar' ? arabize(text) : text);

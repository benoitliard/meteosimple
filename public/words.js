// Langues du site, partagées par la page et par le Worker. Le texte français sert de clé.
export const LANGS = ['fr', 'en', 'es', 'ar'];
/** Arabe : chiffres 0 à 9, comme au Canada. */
export const LOCALES = { fr: 'fr-CA', en: 'en-CA', es: 'es', ar: 'ar-u-nu-latn' };

// Unités écrites en arabe : un mot latin à côté d'un nombre inverserait leur ordre de droite à gauche.
const UNITS = { 'km/h': 'كم/س', 'm³/s': 'م³/ث', km: 'كم', mm: 'مم', cm: 'سم', m: 'م', kPa: 'كيلوباسكال', h: 'س', min: 'د' };
/** Unités, virgules et signes d'un texte arabe. Sans effet sur un texte déjà adapté. Repris du projet acurite. */
export function arabize(/** @type {string} */ text) {
  const adapted = text.replace(/(\d) (km\/h|m³\/s|km|mm|cm|kPa|min|m|h)(?![\p{L}/])/gu, (all, digit, unit) => `${digit} ${UNITS[unit]}`)
    // Jamais de « (?<! » dans ces fichiers : Safari d'avant iOS 16.4 refuserait alors toute la page.
    .replace(/\u200e?([+−~<] ?)(?=\d)/g, '\u200e$1') // garde le signe à gauche du nombre
    .replace(/([\u200e.,+−~<] ?|\d )?(\d[\d.,]*°)/g, (all, before) => (before ? all : `\u200e${all}`)) // et le degré à droite
    .replace(/\u200e?°C/g, '\u200e°C');
  return /\p{Script=Arabic}/u.test(adapted) ? adapted.replaceAll(', ', '، ') : adapted;
}

const COLUMN = { en: 0, es: 1, ar: 2 };
/** Phrase traduite, avec ses trous `{nom}` encore vides. Une traduction absente laisse le texte français. */
export const phrase = (table, lang, text) => (Object.hasOwn(table, text) ? table[text][COLUMN[lang]] : undefined) ?? text;
export function translate(table, lang, text, values = {}) {
  const adapt = lang === 'ar' ? arabize : (part) => part;
  return adapt(phrase(table, lang, text).replace(/\{(\w+)\}/g, (all, name) => (name in values ? adapt(String(values[name])) : all)));
}

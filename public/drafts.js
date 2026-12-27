// Essais en langues autochtones : quelques mots seulement, le reste de la page demeure en français. À faire corriger par des personnes qui parlent la langue.
// Un mot entre ici seulement s'il est attesté dans une source libre. Jamais de mot deviné, ni pris à une langue voisine. Les avis officiels ne changent pas.
// Atikamekw : Wiktionnaire (CC BY-SA 4.0) et Wikidata (CC0). Inuktitut : M.-A. Mahieu, 2021, https://hal.science/hal-03937818v1 (CC BY-NC 4.0), pour les jours et le temps, forme de la baie d'Hudson ; Wiktionnaire et Wikidata pour le reste.

/** `name` : la langue dans son propre nom. `words` : texte français du site -> mot. `more` : mots montrés dans la liste seulement, avec leur sens. */
export const DRAFTS = {
  atj: {
    name: 'Atikamekw nehiromowin', french: 'Atikamekw', hello: 'Kwei', from: 'Wiktionnaire (CC BY-SA 4.0) et Wikidata (CC0)',
    words: {
      lundi: 'ockorkananiwon', mardi: 'nicw kicikaw', mercredi: 'nicto kicikaw', jeudi: 'new kicikaw', vendredi: 'tcipaiatikw kicikaw', samedi: 'mari kicikaw', dimanche: 'manactakaniwon',
      demain: 'wapake', Vent: 'rotin', Neige: 'sokipon', Pluie: 'kimiwon', Printemps: 'miroskamin', Eau: 'nipi',
    },
    more: { 'aujourd’hui': 'ke kicikak', hier: 'otakocik', 'il fait froid': 'kisinaw', nuage: 'osko', soleil: 'pisimw', nord: 'kiwetinok', sud: 'cawonok', est: 'wapanok', ouest: 'nakapehonok', 'été': 'nipin', hiver: 'pipon', lac: 'sakihikan', merci: 'mikwetc' },
  },
  iu: {
    name: 'ᐃᓄᒃᑎᑐᑦ', french: 'Inuktitut', hello: null, from: 'M.-A. Mahieu, 2021 (CC BY-NC 4.0), Wiktionnaire (CC BY-SA 4.0) et Wikidata (CC0)',
    words: {
      lundi: 'ᐊᓪᓕᕇᕐᑐᑦ', mardi: 'ᐁᑉᐱᑐᑦ', mercredi: 'ᐱᖓᑦᓯᑐᑦ', jeudi: 'ᓯᑕᒻᒥᑐᑦ', vendredi: 'ᓂᕿᑦᓯᑐᑦ', samedi: 'ᐊᓪᓕᖏᓱᖓᕐᑐᑦ', dimanche: 'ᐊᓪᓕᑐᑦ',
      demain: 'ᖃᐅᑉᐸᑦ', 'En ce moment': 'ᒫᓐᓇ', Vent: 'ᐊᓄᕆ', Neige: 'ᖃᓐᓂᖅ', Eau: 'ᐃᒪᖅ',
    },
    more: { 'aujourd’hui': 'ᐅᓪᓗᒥ', hier: 'ᐃᑉᐸᓴᖅ', nuage: 'ᓄᕗᔭᖅ', soleil: 'ᓯᕿᓂᖅ', 'rivière': 'ᑰᒃ', lac: 'ᑕᓯᖅ' },
  },
};
/** Texte à écrire : le mot de l'essai, sinon le français. */
export const drafted = (draft, text) => (draft && Object.hasOwn(DRAFTS[draft].words, text) ? DRAFTS[draft].words[text] : text);

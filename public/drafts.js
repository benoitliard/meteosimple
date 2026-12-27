// Essais en langues autochtones : quelques mots seulement, le reste de la page demeure en français. À faire corriger par des personnes qui parlent la langue.
// Un mot entre ici seulement s'il est attesté dans une source libre. Jamais de mot deviné, ni pris à une langue voisine. Les avis officiels ne changent pas.
// Atikamekw : Wiktionnaire (CC BY-SA 4.0) et Wikidata (CC0). Inuktitut : M.-A. Mahieu, 2021, https://hal.science/hal-03937818v1 (CC BY-NC 4.0), pour les jours et le temps, forme de la baie d'Hudson ; Wiktionnaire et Wikidata pour le reste.

/** `name` : la langue dans son propre nom. `words` : texte français du site -> mot. `more` : mots montrés dans la liste seulement, avec leur sens. */
export const DRAFTS = {
  atj: {
    name: 'Atikamekw nehiromowin', french: 'Atikamekw', hello: 'Kwei', from: 'Wiktionnaire (CC BY-SA 4.0) et Wikidata (CC0)',
    words: {
      lundi: 'ockorkananiwon', mardi: 'nicw kicikaw', mercredi: 'nicto kicikaw', jeudi: 'new kicikaw', vendredi: 'tcipaiatikw kicikaw', samedi: 'mari kicikaw', dimanche: 'manactakaniwon',
      'Aujourd\'hui': 'ke kicikak', demain: 'wapake', Hier: 'otakocik', nuit: 'e tipiskak', Brouillard: 'pikiskan', 'Aurores boréales': 'wawacte', Aurores: 'wawacte', Vent: 'rotin', Neige: 'sokipon', Pluie: 'kimiwon', Printemps: 'miroskamin', Eau: 'nipi',
    },
    more: { 'il fait froid': 'kisinaw', nuage: 'osko', brume: 'kickonoc', glace: 'maskomi', feu: 'ickote', oiseau: 'pirecic', jour: 'kicikaw', 'après-demain': 'awoswapake', automne: 'takwakin', soleil: 'pisimw', nord: 'kiwetinok', sud: 'cawonok', est: 'wapanok', ouest: 'nakapehonok', 'été': 'nipin', hiver: 'pipon', lac: 'sakihikan', merci: 'mikwetc' },
  },
  iu: {
    name: 'ᐃᓄᒃᑎᑐᑦ', french: 'Inuktitut', hello: null, from: 'M.-A. Mahieu, 2021 (CC BY-NC 4.0), Wiktionnaire (CC BY-SA 4.0) et Wikidata (CC0)',
    words: {
      lundi: 'ᐊᓪᓕᕇᕐᑐᑦ', mardi: 'ᐁᑉᐱᑐᑦ', mercredi: 'ᐱᖓᑦᓯᑐᑦ', jeudi: 'ᓯᑕᒻᒥᑐᑦ', vendredi: 'ᓂᕿᑦᓯᑐᑦ', samedi: 'ᐊᓪᓕᖏᓱᖓᕐᑐᑦ', dimanche: 'ᐊᓪᓕᑐᑦ',
      'Aujourd\'hui': 'ᐅᓪᓗᒥ', demain: 'ᖃᐅᑉᐸᑦ', Hier: 'ᐃᑉᐸᓴᖅ', nuit: 'ᐅᓐᓄᐊᖅ', Brouillard: 'ᑕᒃᑐᒃ', Bruine: 'ᒥᓂᔪᖅ', Pluie: 'ᒪᖁᒃᑐᖅ', Printemps: 'ᐅᐱᕐᖔᖅ', 'Aurores boréales': 'ᐊᖅᓴᕐᓂᖅ', Aurores: 'ᐊᖅᓴᕐᓂᖅ', 'En ce moment': 'ᒫᓐᓇ', Vent: 'ᐊᓄᕆ', Neige: 'ᖃᓐᓂᖅ', Eau: 'ᐃᒪᖅ',
    },
    more: { nuage: 'ᓄᕗᔭᖅ', tonnerre: 'ᑲᓪᓕᖅ', foudre: 'ᑲᓪᓕᑕᖅ', 'arc-en-ciel': 'ᑲᑕᐅᔭᖅ', glace: 'ᓯᑯ', 'neige au sol': 'ᐊᐳᑦ', jour: 'ᐅᓪᓗᖅ', matin: 'ᐅᓪᓛᖅ', soir: 'ᐅᓐᓄᒃ', 'été': 'ᐊᐅᔭᖅ', automne: 'ᐅᑭᐊᖅ', hiver: 'ᐅᑭᐅᖅ', mer: 'ᑕᕆᐅᖅ', 'étoile': 'ᐅᓪᓗᕆᐊᖅ', oiseau: 'ᑎᖕᒥᐊᖅ', soleil: 'ᓯᕿᓂᖅ', 'rivière': 'ᑰᒃ', lac: 'ᑕᓯᖅ' },
  },
};
/** Texte à écrire : le mot de l'essai, sinon le français. */
export const drafted = (draft, text) => (draft && Object.hasOwn(DRAFTS[draft].words, text) ? DRAFTS[draft].words[text] : text);
/** Le temps qu'il fait, un mot à la fois : [mot, sens]. Pas de phrase, car la grammaire n'est pas la nôtre. Seulement ce qui est observé ou prévu pour cette heure, jamais un « possible ». */
export function momentWords(draft, { day, condition, wind, temp }) {
  const { words, more } = DRAFTS[draft];
  const is = (pattern) => pattern.test(condition ?? '') && !/possib|probab|risque/i.test(condition);
  return [[day, true], ['Neige', is(/neige/i)], ['Pluie', is(/pluie/i)], ['Bruine', is(/bruine/i)], ['Brouillard', is(/brouillard/i)], ['nuage', is(/nuage|couvert/i)], ['soleil', is(/ensoleill|soleil/i)], ['Vent', (wind ?? 0) >= 20], ['il fait froid', temp !== null && temp <= -10]]
    .filter(([text, now]) => now && (words[text] ?? more[text])).map(([text]) => [words[text] ?? more[text], text.toLowerCase()]);
}

// Signes du printemps : où et quand chaque espèce est notée, en moyenne sur six ans. Sans DOM : partagé avec les tests et scripts/birds.js.
// Observations iNaturalist publiées par GBIF (CC BY-NC 4.0). Mêmes cases et même écriture que les oiseaux : environ 55 km, donc aucun lieu précis.
import { CELLS, daysOf, oneIn as rounded, shareAt } from './birds.js';

/** [clé, nom, nom pour GBIF] : des fleurs notées presque seulement en fleur, et des animaux qui sortent de l'hiver. */
export const SIGNS = [
  ['tussilage', 'Tussilage', 'Tussilago farfara'], ['hepatique', 'Hépatique à lobes aigus', 'Hepatica acutiloba'], ['sanguinaire', 'Sanguinaire du Canada', 'Sanguinaria canadensis'],
  ['erythrone', 'Érythrone d’Amérique', 'Erythronium americanum'], ['claytonie', 'Claytonie de Caroline', 'Claytonia caroliniana'], ['trillerouge', 'Trille rouge', 'Trillium erectum'],
  ['trilleblanc', 'Trille blanc', 'Trillium grandiflorum'], ['populage', 'Populage des marais', 'Caltha palustris'], ['fraisier', 'Fraisier des champs', 'Fragaria virginiana'],
  ['rainette', 'Rainette crucifère', 'Pseudacris crucifer'], ['grenouille', 'Grenouille des bois', 'Lithobates sylvaticus'], ['salamandre', 'Salamandre maculée', 'Ambystoma maculatum'], ['morio', 'Papillon morio', 'Nymphalis antiopa'],
];
/** Demi-mois gardés, du 1er mars au 30 juin : rangs dans l'année. */
export const WEEKS = [4, 5, 6, 7, 8, 9, 10, 11];
/** L'onglet et la section ont leur saison : du 15 mars au 30 juin. */
export const isSpring = (date) => { const day = (date.getMonth() + 1) * 100 + date.getDate(); return day >= 315 && day <= 630; };

/** « 1 observation sur n », ou null. Toute la nature compte ici, pas seulement une classe d'animaux : la limite est plus basse que pour les oiseaux. */
export const oneIn = (share) => rounded(share, 1 / 5000);

export function parseSpring(data) {
  for (const [key] of SIGNS) {
    const sign = data?.birds?.[key];
    if (!(sign?.peak > 0 && sign.peak < 1) || sign.grids?.length !== WEEKS.length || !sign.grids.every((grid) => grid.length === CELLS.cols * CELLS.rows && /^[ #-[]+$/.test(grid))) throw new Error(`printemps : ${key} illisible`);
  }
  return data.birds;
}
/** Part des observations de la nature qui notent ce signe, ou null si trop peu de gens observent ici. */
export const signAt = (sign, period, lon, lat) => shareAt(sign, WEEKS.indexOf(period), lon, lat);
/** Premier et dernier jour où le signe est noté au moins à moitié de son maximum ici, ou null. */
export function bestDays(sign, lon, lat) {
  const shares = WEEKS.map((period) => signAt(sign, period, lon, lat) ?? 0);
  const most = Math.max(...shares);
  if (oneIn(most) === null) return null;
  const good = WEEKS.filter((period, i) => shares[i] >= most / 2);
  return [daysOf(good[0])[0], daysOf(good.at(-1))[1]];
}
/** Clés des signes ici : `now`, près de leur meilleur moment ; `soon`, dont le meilleur moment commence dans le mois ; `rest`, les autres signes notés ici ; `none`, presque jamais notés. */
export function signsAt(signs, period, lon, lat) {
  const groups = { now: [], soon: [], rest: [], none: [] };
  for (const [key] of SIGNS) {
    const shares = WEEKS.map((one) => signAt(signs[key], one, lon, lat) ?? 0);
    const most = Math.max(...shares);
    const good = shares.map((share) => share >= most / 2);
    const i = WEEKS.indexOf(period);
    groups[oneIn(most) === null ? 'none' : good[i] ? 'now' : good[i + 1] || good[i + 2] ? 'soon' : 'rest'].push(key);
  }
  return groups;
}

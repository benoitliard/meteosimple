// Coulée des érables : une estimation d'après le gel de la nuit et le dégel du jour. Sans DOM : partagé avec le serveur et les tests.
// Seuils : Skinner, Chabot et DeGaetano 2010 (nuit sous −1,1 °C, jour au-dessus de 2,2 °C) ; Rapp et autres 2019, plus larges (nuit à 1,5 °C ou moins, jour à 1 °C ou plus).
/** L'érable à sucre pousse au sud du 49e parallèle, et pas aux Îles-de-la-Madeleine. */
export const hasMaples = ([lon, lat]) => lat < 49 && lon < -64;
/** `low` : la nuit qui précède le jour. Rend « likely », « maybe », « cold », « warm », ou null si une température manque. */
export function sapOf(low, high) {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
  if (low <= -1 && high >= 2) return 'likely';
  if (high < 1) return 'cold';
  return low <= 1 ? 'maybe' : 'warm';
}
/** Trop froid tous les jours du bulletin, environ une semaine : la section se cache. Un seul jour à 1 °C ou plus la ramène. Un bulletin trop court ne dit rien. */
export function tooCold(days) {
  const highs = days.map(({ day }) => day?.temp).filter(Number.isFinite);
  return highs.length >= 5 && highs.every((high) => high < 1);
}
export const SAP_WORDS = { likely: 'coulée probable', maybe: 'faible coulée possible', cold: 'trop froid le jour', warm: 'pas de gel la nuit' };

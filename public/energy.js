// Essence et bornes : lignes courtes du serveur -> repères de la carte. Sans DOM.
import { kmBetween } from './smoke.js';

export const AROUND = 20; // km
/** Rend { gas, sites } avec des noms, plus faciles à lire que des rangs. */
export const readEnergy = ({ gas, sites }) => ({
  gas: gas?.map(([lon, lat, brand, address, regular, premium, diesel]) => ({ at: [lon, lat], brand, address, regular, premium, diesel })) ?? null,
  sites: sites?.map(([lon, lat, name, address, fast, slow, power]) => ({ at: [lon, lat], name, address, fast, slow, power })) ?? null,
});
const near = (list, at, most) => list.map((one) => ({ ...one, away: kmBetween(at, one.at) })).filter(({ away }) => away <= most);
/** Le prix ordinaire le plus bas près d'ici ; à prix égal, la station la plus proche. */
export const cheapest = (gas, at) => near(gas.filter(({ regular }) => regular !== null), at, AROUND).sort((a, b) => a.regular - b.regular || a.away - b.away)[0] ?? null;
export const nearestFast = (sites, at) => near(sites.filter(({ fast }) => fast > 0), at, 300).sort((a, b) => a.away - b.away)[0] ?? null;

/** `words` : { price(v), gas(one), site(one) } rend les textes dans la langue de la page. */
export function energyMarks({ gas, sites }, words) {
  const point = (at, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: at } });
  return { type: 'FeatureCollection', features: [
    ...(gas ?? []).map((one, i) => point(one.at, { kind: 'gas', key: `e${i}`, lon: one.at[0], lat: one.at[1], order: one.regular ?? 999, price: words.price(one.regular), ...words.gas(one) })),
    ...(sites ?? []).map((one, i) => point(one.at, { kind: 'charger', key: `b${i}`, lon: one.at[0], lat: one.at[1], fast: one.fast > 0, order: -one.power, ...words.site(one) })),
  ] };
}

/** Itinéraire vers un point : Plans chez Apple, Google Maps ailleurs. Sur un téléphone, le lien ouvre l'application. */
export function routeTo([lon, lat], agent = navigator.userAgent) {
  const to = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  return /iPhone|iPad|iPod|Macintosh/.test(agent) ? `https://maps.apple.com/?daddr=${to}` : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}`;
}

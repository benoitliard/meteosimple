// Séismes et dynamitages : Séismes Canada (Ressources naturelles Canada), licence du gouvernement ouvert – Canada. Sans DOM.
// La source refuse notre serveur, mais permet la lecture par un navigateur : la liste se lit seulement à l'ouverture de l'onglet.
// Format « text » : https://www.fdsn.org/webservices/
import { kmBetween } from './smoke.js';

const DAY = 86400;
export const NEAR = 100; // km
/** Un an : assez pour trouver le dernier séisme ressenti et les dynamitages, qui sont rares. */
export const quakesUrl = (now) => `https://www.earthquakescanada.nrcan.gc.ca/fdsnws/event/1/query?${new URLSearchParams({
  format: 'text', minlatitude: '44', maxlatitude: '63', minlongitude: '-80', maxlongitude: '-56', starttime: new Date((now - 365 * DAY) * 1000).toISOString().slice(0, 10),
})}`;

export const HUMAN = [[/suspected blast/i, 'dynamitage soupçonné'], [/blast|explosion/i, 'dynamitage'], [/mining/i, 'événement minier'], [/suspected|industry|triggered|induced/i, 'événement lié à une activité humaine']];
/** { at, t, magnitude, depth, town, km, felt, human }, du plus récent au plus ancien. `town`, `km` : repère de la source. `human` : null pour un vrai séisme. */
export function parseQuakes(text) {
  const rows = text.trim().split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('|'));
  const list = rows.flatMap((row) => {
    const [, time, lat, lon, depth, , magnitude, where = ''] = row;
    const [t, x, y, size] = [Date.parse(time) / 1000, Number(lon), Number(lat), Number(magnitude || NaN)];
    const said = (where.split('/')[1] ?? where).trim(); // « 11 km OSO de Saint-Pascal, QC, ressenti »
    if (row.length < 8 || !Number.isFinite(t) || !(x > -81 && x < -55) || !(y > 43 && y < 64) || !(size > -4 && size < 10) || !said) return [];
    const [, km, town] = /(\d+) km [A-Z]+ (?:de la |de |du |d’|d')?(.+?), [A-Z]{2}\b/.exec(said) ?? [];
    const kind = /^\d/.test(where) ? '' : where.split(',')[0];
    const at = [Number(x.toFixed(3)), Number(y.toFixed(3))];
    return [{ at, t, magnitude: size, depth: depth ? Number(depth) : null, town: town ?? said.split(', ')[1] ?? said, km: km ? Number(km) : null, felt: /, felt(\/|$)/.test(where), human: HUMAN.find(([words]) => words.test(kind))?.[1] ?? null }];
  });
  // Un an sans séisme n'existe pas ici : une liste vide ou presque illisible veut dire que le format a changé.
  if (!list.length || list.length < rows.length * 0.9) throw new Error('séismes illisibles');
  return list.sort((a, b) => b.t - a.t);
}
/** Les 30 derniers jours. */
export const lately = (list, now) => list.filter(({ t }) => now - t < 30 * DAY);
/** Autour d'un lieu : { recent, strongest, felt, blasts }. `blasts` et `felt` : sur un an. */
export function quakesNear(list, at, now) {
  const near = list.map((one) => ({ ...one, away: Math.max(1, Math.round(kmBetween(at, one.at))) })).filter(({ away }) => away <= NEAR);
  const quakes = near.filter(({ human }) => !human);
  const recent = lately(quakes, now);
  return { recent, strongest: recent.reduce((best, one) => (best && best.magnitude >= one.magnitude ? best : one), null), felt: quakes.find((one) => one.felt) ?? null, blasts: near.filter(({ human }) => human) };
}

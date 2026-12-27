// Séismes au Québec et autour : Séismes Canada (Ressources naturelles Canada), licence du gouvernement ouvert – Canada.
// Format : https://www.fdsn.org/webservices/ (« text »). La source publie aussi les dynamitages et les événements miniers.
import { factRow, html, icon, missing } from './html.ts';
import type { Html } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { distance, zoneOf } from './places.ts';
import type { Place, Point } from './places.ts';

const DAY = 86400;
const MONTH = 30 * DAY;
export const QUAKE_SITE = (say: Say) => (say.official === 'fr' ? 'https://www.seismescanada.rncan.gc.ca/index-fr.php' : 'https://www.earthquakescanada.nrcan.gc.ca/index-en.php');
/** Un an : assez pour trouver le dernier séisme ressenti. L'adresse change une fois par jour. */
export const quakesUrl = (now: number) => `https://www.earthquakescanada.nrcan.gc.ca/fdsnws/event/1/query?${new URLSearchParams({
  format: 'text', minlatitude: '44', maxlatitude: '63', minlongitude: '-80', maxlongitude: '-56', starttime: new Date((now - 365 * DAY) * 1000).toISOString().slice(0, 10),
})}`;

/** `town` et `away` : ville de repère de la source et sa distance. `human` : événement causé par une activité humaine, sinon null. */
export interface Quake { at: Point; t: number; magnitude: number; depth: number | null; town: string; away: number | null; felt: boolean; human: string | null }
const HUMAN: [RegExp, string][] = [[/suspected blast/i, 'dynamitage soupçonné'], [/blast|explosion/i, 'dynamitage'], [/mining/i, 'événement minier'], [/suspected|industry|triggered|induced/i, 'événement lié à une activité humaine']];
export function parseQuakes(body: string): Quake[] {
  const rows = body.trim().split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('|'));
  const list = rows.flatMap((row): Quake[] => {
    const [, time, lat, lon, depth, , magnitude, where = ''] = row;
    const [t, x, y, size] = [Date.parse(String(time)) / 1000, Number(lon), Number(lat), Number(magnitude || NaN)];
    const text = (where.split('/')[1] ?? where).trim(); // « 11 km OSO de Saint-Pascal, QC, ressenti »
    if (row.length < 8 || !Number.isFinite(t) || !(x > -81 && x < -55) || !(y > 43 && y < 64) || !(size > -4 && size < 10) || !text) return [];
    const [, away, near] = /(\d+) km [A-Z]+ (?:de la |de |du |d’|d')?(.+?), [A-Z]{2}\b/.exec(text) ?? [];
    const kind = /^\d/.test(where) ? '' : String(where.split(',')[0]);
    return [{
      at: [Number(x.toFixed(3)), Number(y.toFixed(3))], t, magnitude: size, depth: depth ? Number(depth) : null, felt: /, felt(\/|$)/.test(where),
      town: near ?? text.split(', ')[1] ?? text, away: away ? Number(away) : null, human: HUMAN.find(([words]) => words.test(kind))?.[1] ?? null,
    }];
  });
  // Un an sans séisme n'existe pas ici : une liste vide ou presque illisible veut dire que le format a changé.
  if (!list.length || list.length < rows.length * 0.9) throw new Error('séismes illisibles');
  return list.sort((a, b) => b.t - a.t);
}

const NEAR = 100; // km
/** Section de « Pour les curieux ». `known` : null si la source ne répond pas. */
export function quakesPart(say: Say, { at }: Place, known: Quake[] | null, now: number): Html {
  const title = html`<h3>${say('Tremblements de terre')}</h3>`;
  const site = html`<p><a class="out" href="${QUAKE_SITE(say)}" rel="noopener">${say('Voir Séismes Canada')}${icon('out')}</a></p>`;
  if (!known) return html`<section>${title}${missing(say('Les séismes ne se chargent pas.'))}${site}</section>`;
  const around = known.filter((one) => distance(at, one.at) <= NEAR);
  const near = around.filter(({ human }) => !human);
  const blasts = around.filter(({ human, t }) => human && now - t < MONTH);
  const recent = near.filter(({ t }) => now - t < MONTH);
  const strongest = recent.reduce<Quake | null>((best, one) => (best && best.magnitude >= one.magnitude ? best : one), null);
  const felt = near.find((one) => one.felt);
  const time = clock(say, zoneOf(at), now);
  const row = (name: string, one: Quake) => factRow(name, say('magnitude {v}', { v: say.number(one.magnitude, 1) }), say('le {date}, à {km} km d’ici', { date: time.date(one.t), km: say.number(Math.max(1, distance(at, one.at))) }));
  const values = { n: say.number(recent.length), km: say.number(NEAR) };
  return html`<section>${title}<p><strong>${recent.length ? say(recent.length > 1 ? '{n} séismes à moins de {km} km en 30 jours.' : '{n} séisme à moins de {km} km en 30 jours.', values) : say('Aucun séisme à moins de {km} km en 30 jours.', values)}</strong></p>
${(strongest || felt) && html`<ul class="facts">${strongest && row(say('Le plus fort'), strongest)}${felt && row(say('Le dernier ressenti'), felt)}</ul>`}
${!felt && html`<p class="soft">${say('Aucun n’a été signalé comme ressenti depuis un an.')}</p>`}
<p class="soft">${say('Sous une magnitude de 2, presque aucun séisme n’est ressenti.')}</p>
<p>${blasts.length ? say(blasts.length > 1 ? 'Dynamitages et mines : {n} secousses à moins de {km} km en 30 jours. La dernière : le {date}.' : 'Dynamitages et mines : {n} secousse à moins de {km} km en 30 jours, le {date}.', { ...values, n: say.number(blasts.length), date: time.date(blasts[0]!.t) }).replace('..', '.') : say('Dynamitages et mines : aucune secousse détectée à moins de {km} km en 30 jours.', values)}</p>
<p class="soft">${say('Les petits dynamitages peuvent manquer.')}</p>${site}</section>`;
}

/** Repères de la carte, lus par public/map.js : 30 jours, dynamitages compris. */
export function quakesMap(say: Say, known: Quake[], read: number, now: number) {
  const list = known.filter(({ t }) => now - t < MONTH);
  return {
    t: read, count: list.filter(({ human }) => !human).length, blasts: list.filter(({ human }) => human).length, felt: list.filter(({ human, felt }) => !human && felt).length,
    marks: { type: 'FeatureCollection', features: list.map(({ at, t, magnitude, depth, town, away, felt, human }, i) => {
      const time = clock(say, zoneOf(at), now);
      return { type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: {
        kind: 'quake', key: `s${i}`, magnitude, human: human !== null, head: say('Magnitude {v}', { v: say.number(magnitude, 1) }),
        text: away === null ? town : say('À {km} km de : {town}', { km: say.number(away), town }),
        more: [human && say('Cause : {cause}.', { cause: say(human) }), say('Le {date} {time}.', { date: time.date(t), time: say('à {time}', { time: time.time(t) }) }), depth !== null && depth > 0 && say('Profondeur : {km} km.', { km: say.number(Math.max(1, Math.round(depth))) }), felt && say('Des gens l’ont ressenti.')].filter(Boolean).join(' '),
      } };
    }) },
  };
}

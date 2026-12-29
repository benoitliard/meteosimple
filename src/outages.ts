// Pannes d'électricité en cours : Hydro-Québec, données ouvertes, licence CC BY-NC 4.0 (aucun usage commercial).
// Description des champs : https://donnees.hydroquebec.com/explore/dataset/pannes-interruptions/
import { html, icon, missing, verdict } from './html.ts';
import type { Html, Tone } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { distance } from './places.ts';
import type { Place, Point } from './places.ts';

const FILES = 'https://pannes.hydroquebec.com/pannes/donnees/v3_0';
export const OUTAGE_VERSION_URL = `${FILES}/bisversion.json`;
export const outagesUrl = (version: string) => `${FILES}/bismarkers${version}.json`;
export const OUTAGE_SITE = 'https://infopannes.hydroquebec.com/';

const HOUR = 3600;
/** Heure du Québec -> secondes. Le décalage est lu à cette date : l'heure d'été compte. */
function easternTime(text: unknown): number | null {
  const [, year, month, day, hour, minute, second] = /^(\d{4})-?(\d\d)-?(\d\d) ?(\d\d):?(\d\d):?(\d\d)$/.exec(String(text)) ?? [];
  const utc = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)) / 1000;
  if (!Number.isFinite(utc)) return null;
  const offset = (t: number) => {
    const name = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', timeZoneName: 'longOffset' }).formatToParts(t * 1000).find(({ type }) => type === 'timeZoneName')?.value ?? '';
    return Number(/GMT([+-]\d\d)/.exec(name)?.[1]) * HOUR;
  };
  return utc - offset(utc + 5 * HOUR);
}
/** « 20261226224019 » : l'heure où Hydro-Québec a fait la liste. */
export function parseVersion(body: string): { version: string; t: number } {
  const version = String(JSON.parse(body));
  const t = /^\d{14}$/.test(version) ? easternTime(version) : null;
  if (t === null) throw new Error('version des pannes illisible');
  return { version, t };
}

/** `clients` : abonnés touchés. `until` : retour prévu, s'il est connu. `state` et `cause` : null si le code n'est pas documenté. */
export interface Outage { at: Point; clients: number; since: number | null; until: number | null; state: string | null; cause: string | null }
export interface Outages { t: number; list: Outage[] }
const STATES: Record<string, string> = { A: 'travaux assignés', L: 'équipe au travail', R: 'équipe en route' };
const CAUSES: [codes: number[], text: string][] = [
  [[11, 12, 13, 14, 15, 58, 70, 72, 73, 74, 79], 'bris d’équipement'], [[21, 22, 24, 25, 26], 'mauvais temps'],
  [[31, 32, 33, 34, 41, 42, 43, 44, 54, 55, 56, 57], 'accident ou incident'], [[51], 'végétation'], [[52, 53], 'animal'],
];
export function parseOutages(body: string, t: number): Outages {
  const { pannes } = JSON.parse(body) as { pannes?: unknown };
  if (!Array.isArray(pannes)) throw new Error('liste des pannes absente');
  const list = pannes.flatMap((row: unknown): Outage[] => {
    if (!Array.isArray(row)) return [];
    const [clients, since, until, , place, state, , cause] = row as unknown[];
    const [, lon, lat] = (/^\[(-?[\d.]+), ?(-?[\d.]+)\]$/.exec(String(place)) ?? []).map(Number);
    if (!(Number(clients) > 0) || !(lon && lon > -80 && lon < -56) || !(lat && lat > 44 && lat < 63)) return [];
    return [{
      at: [Number(lon.toFixed(3)), Number(lat.toFixed(3))], clients: Number(clients), since: easternTime(since), until: easternTime(until),
      state: STATES[String(state)] ?? null, cause: CAUSES.find(([codes]) => cause !== '' && codes.includes(Number(cause)))?.[1] ?? null,
    }];
  });
  // Quelques lignes illisibles se perdent. Beaucoup : le format a changé, et « aucune panne » serait faux.
  if (list.length < pannes.length * 0.9) throw new Error('pannes illisibles');
  return { t, list };
}
/** Hydro-Québec refait la liste toutes les 15 minutes. Plus vieille qu'une heure, elle ne dit plus rien. */
export const isCurrent = (known: Outages | null, now: number): known is Outages => known !== null && now - known.t < HOUR;

/** Villes qui ont leur propre réseau, en tout ou en partie : Hydro-Québec n'en voit pas toutes les pannes. Source : Association des redistributeurs d'électricité du Québec. */
export const OWN_NETWORK = ['alma', 'amos', 'baie-comeau', 'coaticook', 'joliette', 'magog', 'jonquiere', 'saguenay', 'sherbrooke', 'westmount', 'saint-jean-baptiste'];

const total = (list: Outage[]) => list.reduce((sum, { clients }) => sum + clients, 0);
const customers = (say: Say, n: number) => say(n > 1 ? '{n} clients sans courant' : '{n} client sans courant', { n: say.number(n) });
function textsOf(say: Say, { clients, since, until, state, cause }: Outage, now: number) {
  const time = clock(say, 'America/Toronto', now);
  const begun = since !== null && (now - since < 6 * 24 * HOUR ? time.when(since) : say('le {date}', { date: time.date(since) }));
  return {
    head: customers(say, clients),
    text: until !== null && until > now ? say('Retour prévu {when}.', { when: until - now < 6 * 24 * HOUR ? time.soon(until) : say('le {date}', { date: time.date(until) }) }) : say('Heure de retour inconnue.'),
    more: [begun && say('Début : {when}.', { when: begun }), state && say('État : {state}.', { state: say(state) }), cause && say('Cause : {cause}.', { cause: say(cause) })].filter(Boolean).join(' '),
  };
}

/** Gravité selon les clients sans courant autour du lieu. Ces seuils sont les nôtres. */
const toneOf = (clients: number): Tone => (clients >= 5000 ? 'red' : clients >= 500 ? 'orange' : clients > 0 ? 'yellow' : 'green');
/** Le même signal pour tout le Québec, ou null un jour ordinaire. Nos seuils : 50 000 clients font environ 1 % du Québec ; le verglas d'avril 2023 en a touché 1,1 million, la tempête de Noël 2022, 380 000. */
export const provinceTone = (clients: number): Tone | null => (clients >= 200000 ? 'red' : clients >= 50000 ? 'orange' : clients >= 10000 ? 'yellow' : null);
const NEAR = 15; // km
const MOST = 3;
/** Fragment d'une page de lieu, lu par public/app.js. */
export function outagesBlock(say: Say, { slug, at }: Place, known: Outages | null, now: number): Html {
  const site = html`<p><a class="out" href="${OUTAGE_SITE}" rel="noopener">${say('Vérifier ton adresse chez Hydro-Québec')}${icon('out')}</a></p>`;
  const own = OWN_NETWORK.includes(slug) && html`<p class="warn">${say('Cette ville a son propre réseau électrique, en tout ou en partie. Ses pannes peuvent manquer ici.')}</p>`;
  if (!isCurrent(known, now)) return html`${missing(say('Impossible de vérifier les pannes pour le moment.'))}${own}${site}`;
  const near = known.list.map((one) => ({ one, away: distance(at, one.at) })).filter(({ away }) => away <= NEAR).sort((a, b) => a.away - b.away);
  const values = { n: say.number(near.length), km: say.number(NEAR), clients: customers(say, total(near.map(({ one }) => one))) };
  const all = known.list.length;
  const wide = provinceTone(total(known.list));
  const across = { n: say.number(all), clients: customers(say, total(known.list)) };
  return html`${verdict(toneOf(Math.max(near.length, total(near.map(({ one }) => one)))), near.length ? say(near.length > 1 ? '{n} pannes à moins de {km} km : {clients}.' : '{n} panne à moins de {km} km : {clients}.', values) : say('Hydro-Québec ne signale aucune panne à moins de {km} km.', values))}
${wide ? verdict(wide, say(wide === 'red' ? 'Pannes massives au Québec : {n} pannes, {clients}.' : 'Beaucoup de pannes au Québec : {n} pannes, {clients}.', across)) : all > 0 && html`<p>${say(all > 1 ? 'Dans tout le Québec : {n} pannes, {clients}.' : 'Dans tout le Québec : {n} panne, {clients}.', across)}</p>`}
${own}
${near.length > 0 && html`<ul>${near.slice(0, MOST).map(({ one, away }) => { const { head, text, more } = textsOf(say, one, now); return html`<li><p><strong>${head}</strong> <span class="soft">${say('à {km} km', { km: say.number(Math.max(1, away)) })}</span></p><p>${text}</p>${more && html`<p class="soft">${more}</p>`}</li>`; })}</ul>`}
${near.length > MOST && html`<p class="soft">${say('Les autres sont sur la carte, onglet « Pannes ».')}</p>`}
<p class="soft">${say('Liste faite {when}. Chaque panne est placée à un seul point : une grande panne peut te toucher même si son point est plus loin.', { when: clock(say, 'America/Toronto', now).when(known.t) })}</p>
${site}`;
}

/** Repères de la carte, lus par public/map.js. */
export function outagesMap(say: Say, known: Outages | null, now: number) {
  if (!isCurrent(known, now)) return null;
  const { list, t } = known;
  return {
    t, count: list.length, clients: total(list),
    marks: { type: 'FeatureCollection', features: list.map((one, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: one.at }, properties: { kind: 'outage', key: `p${i}`, clients: one.clients, ...textsOf(say, one, now) } })) },
  };
}

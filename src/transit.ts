// État du REM : alertes publiques GTFS-Realtime du Réseau express métropolitain, licence CC-BY 4.0. Format : https://gtfs.org/documentation/realtime/proto/
// État du métro : API « État du service » v2 de la STM, licence CC-BY 4.0. Elle demande une clé : le secret STM_KEY.
import { html, icon, missing, verdict } from './html.ts';
import type { Html, Tone } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { distance } from './places.ts';
import type { Point } from './places.ts';

export const REM_URL = 'https://storage.googleapis.com/transit-terminal-alerts-bucket-production/rem_montreal.pb';
export const METRO_URL = 'https://api.stm.info/pub/od/i3/v2/messages/etatservice';
const REM_SITE = { fr: 'https://rem.info/fr/se-deplacer/etat-du-service', en: 'https://rem.info/en/travelling/network-status' };
const METRO_SITE = { fr: 'https://www.stm.info/etat-du-service', en: 'https://www.stm.info/en/service-status' };

/** Des stations du REM et du métro, assez pour savoir si un lieu est dans la région. */
const STATIONS: Point[] = [
  [-73.912, 45.546], [-73.863, 45.523], [-73.812, 45.51], [-73.786, 45.504], [-73.713, 45.522], [-73.672, 45.525], [-73.886, 45.44], [-73.835, 45.46], [-73.791, 45.477], [-73.567, 45.5], [-73.539, 45.47], [-73.47, 45.465], [-73.431, 45.438],
  [-73.721, 45.558], [-73.682, 45.56], [-73.668, 45.555], [-73.6, 45.56], [-73.614, 45.539], [-73.547, 45.561], [-73.536, 45.597], [-73.561, 45.515], [-73.522, 45.525], [-73.628, 45.486], [-73.604, 45.446], [-73.572, 45.459],
];
const NEAR = 25; // km : la région métropolitaine, d'où l'on rejoint une station en auto ou en autobus
export const hasTransit = (at: Point): boolean => STATIONS.some((station) => distance(at, station) <= NEAR);

type Words = Record<string, string>; // langue -> texte
export interface Trouble { from: number | null; until: number | null; tone: Tone; head: Words; text: Words }
/** Effet annoncé (Alert.Effect) -> gravité. Un effet inconnu reste à surveiller. */
const TONES: Record<number, Tone> = { 1: 'red', 2: 'orange', 3: 'orange', 4: 'orange', 6: 'orange' }; // interrompu ; réduit, retards importants, détour, modifié
/** `t` : heure où le REM a changé la liste. Elle peut rester la même longtemps : seule l'heure de notre lecture dit si elle est à jour. */
export interface Rem { t: number; list: Trouble[] }

/** Lecteur protobuf : numéro du champ et valeur. Un message contenu reste en octets. */
function* fields(bytes: Uint8Array): Generator<[field: number, value: number | Uint8Array]> {
  let i = 0;
  const number = () => {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = bytes[i++];
      if (byte === undefined) throw new Error('alertes coupées');
      value += (byte & 127) * scale;
      if (byte < 128) return value;
    }
  };
  while (i < bytes.length) {
    const key = number();
    const kind = key & 7;
    if (kind === 0) { yield [key >>> 3, number()]; continue; }
    const size = kind === 2 ? number() : kind === 5 ? 4 : kind === 1 ? 8 : NaN;
    if (!(i + size <= bytes.length)) throw new Error('alertes illisibles');
    yield [key >>> 3, bytes.subarray(i, i + size)];
    i += size;
  }
}
const inside = (bytes: Uint8Array, wanted: number) => [...fields(bytes)].flatMap(([field, value]) => (field === wanted && typeof value !== 'number' ? [value] : []));
const time = (bytes: Uint8Array | undefined, wanted: number) => {
  const value = bytes && [...fields(bytes)].find(([field]) => field === wanted)?.[1];
  return typeof value === 'number' && value > 0 ? value : null;
};
const decoder = new TextDecoder();
/** TranslatedString : une traduction par langue. */
function words(alert: Uint8Array, wanted: number): Words {
  return Object.fromEntries(inside(alert, wanted).flatMap((all) => inside(all, 1)).map((one) => {
    const [text, lang] = [1, 2].map((field) => decoder.decode(inside(one, field)[0]));
    return [lang || 'fr', (text ?? '').trim()];
  }));
}
export function parseRem(bytes: Uint8Array): Rem {
  const t = time(inside(bytes, 1)[0], 3);
  if (t === null) throw new Error('heure des alertes absente');
  const list = inside(bytes, 2).flatMap((entity) => inside(entity, 5)).flatMap((alert) => {
    const [head, text] = [words(alert, 10), words(alert, 11)];
    const tone = TONES[time(alert, 7) ?? 0] ?? 'yellow';
    const periods = inside(alert, 1);
    return (periods.length ? periods : [undefined]).map((period) => ({ from: time(period, 1), until: time(period, 2), tone, head, text }));
  });
  if (list.some(({ head, text }) => !Object.values(head).some(Boolean) && !Object.values(text).some(Boolean))) throw new Error('alerte sans texte');
  return { t, list };
}

/** Les lignes du métro, dans leur ordre. */
const LINES: Record<string, string> = { 1: 'Ligne 1, verte', 2: 'Ligne 2, orange', 4: 'Ligne 4, jaune', 5: 'Ligne 5, bleue' };
/** Un message de la STM sur une ligne entière, ou sur une station fermée. */
export interface Notice { line: string; from: number | null; until: number | null; tone: Tone; station: boolean; text: Words }
/** `t` : heure de la liste, selon la STM. */
export interface Metro { t: number; list: Notice[] }
const plain = (text: string) => text.replace(/<a\b[^>]*>.*?<\/a>/gis, '').replace(/<[^>]*>/g, '').trim();
/** La STM ne donne ni cause ni effet : la gravité vient de ses mots. Un message inconnu n'est jamais « normal ». */
function toneOf(text: string): Tone {
  if (/^service normal\b/i.test(text)) return 'green';
  if (/reprise (graduelle|progressive)|a repris|rétabli/i.test(text)) return 'yellow';
  if (/interr|aucun service|suspend|arrêt (de|du) service/i.test(text)) return 'red';
  return /ralenti|retard|perturb/i.test(text) ? 'orange' : 'yellow';
}
export function parseMetro(body: string): Metro {
  const { header, alerts } = JSON.parse(body);
  if (!(header?.timestamp > 0) || !Array.isArray(alerts)) throw new Error('état du métro illisible');
  const list = alerts.flatMap((alert): Notice[] => {
    const about: Record<string, string>[] = alert.informed_entities ?? [];
    const lines = about.flatMap(({ route_short_name: line }) => (line && Object.hasOwn(LINES, line) ? [line] : []));
    if (!lines.length) return [];
    const text: Words = Object.fromEntries((alert.description_texts ?? []).map((one: { language: string; text: string }) => [one.language, plain(String(one.text ?? ''))]));
    const french = text.fr ?? '';
    // Un accès fermé ne change pas le service ; une station fermée, oui.
    const station = about.some(({ stop_code: stop }) => stop);
    if (station && !/\bstation\b[^.]{0,60}\bfermée\b/i.test(french)) return [];
    const { start, end } = alert.active_periods ?? {};
    return lines.map((line) => ({ line, from: start || null, until: end || null, tone: station ? 'orange' : toneOf(french), station, text }));
  });
  if (!list.some(({ station }) => !station)) throw new Error('aucune ligne de métro');
  return { t: header.timestamp, list };
}

const OLD = 15 * 60; // s sans lecture réussie : la liste ne dit plus rien
const STALE = 60 * 60; // s : une liste plus vieille, selon la STM elle-même, ne dit plus rien
const pick = (say: Say, all: Words) => all[say.official] || all.fr || (Object.values(all)[0] ?? '');
const out = (href: string, text: string) => html`<p><a class="out" href="${href}" rel="noopener">${text}${icon('out')}</a></p>`;

function metroBlock(say: Say, metro: { data: Metro; at: number } | null, now: number): Html {
  const link = out(METRO_SITE[say.official], say('État du métro, selon la STM'));
  if (!metro || now - metro.at > OLD || now - metro.data.t > STALE) return html`<h3>${say('Métro')}</h3>${missing(say('Impossible de vérifier l’état du métro pour le moment.'))}${link}`;
  const active = metro.data.list.filter(({ from, until }) => (from === null || from <= now) && (until === null || until > now));
  const troubles = active.filter(({ tone }) => tone !== 'green');
  const normal = Object.keys(LINES).filter((line) => active.some((one) => one.line === line && one.tone === 'green') && !troubles.some((one) => one.line === line));
  const unknown = Object.keys(LINES).filter((line) => !active.some((one) => one.line === line && !one.station));
  const row = ({ line, tone, text }: Notice) => html`<li>${verdict(tone, say(LINES[line]!))}<p lang="${say.official}" dir="ltr">${pick(say, text)}</p></li>`;
  return html`<h3>${say('Métro')}</h3>${troubles.length > 0 && html`<ul class="plain">${troubles.map(row)}</ul>`}
${normal.length === Object.keys(LINES).length ? verdict('green', say('Service normal sur les quatre lignes.')) : normal.length > 0 && verdict('green', say('Service normal : {lines}.', { lines: normal.map((line) => say(LINES[line]!)).join(' ; ') }))}
${unknown.length > 0 && html`<p class="warn">${say('État inconnu : {lines}.', { lines: unknown.map((line) => say(LINES[line]!)).join(' ; ') })}</p>`}
<p class="soft">${say('État donné par la STM {when}.', { when: clock(say, 'America/Toronto', now).when(metro.data.t) })}</p>
${link}`;
}

/** Fragment d'une page de lieu, lu par public/app.js. `read` : heure de notre lecture. */
export function transitBlock(say: Say, known: Rem | null, read: number, now: number, metro: { data: Metro; at: number } | null = null): Html {
  const top = metroBlock(say, metro, now);
  const links = out(REM_SITE[say.official], say('État du REM'));
  if (!known || now - read > OLD) return html`${top}
<h3>REM</h3>${missing(say('Impossible de vérifier l’état du REM pour le moment.'))}${links}`;
  const { when, date } = clock(say, 'America/Toronto', now);
  const told = (t: number) => (Math.abs(now - t) < 6 * 24 * 3600 ? when(t) : say('le {date}', { date: date(t) }));
  const list = known.list.filter(({ until }) => until === null || until > now);
  const active = list.filter(({ from }) => from === null || from <= now);
  const row = ({ from, tone, head, text }: Trouble) => html`<li>${verdict(from !== null && from > now ? 'yellow' : tone, html`<span lang="${say.official}" dir="ltr">${pick(say, head).replace(/^REM \| /, '')}</span>`)}${pick(say, text).split('\n').filter(Boolean).map((line) => html`<p lang="${say.official}" dir="ltr">${line}</p>`)}${from !== null && html`<p class="soft">${say('Début : {when}.', { when: told(from) })}</p>`}</li>`;
  return html`${top}
<h3>REM</h3>${!active.length && html`${verdict('green', say('Le REM ne signale aucune perturbation.'))}`}
${list.length > 0 && html`<ul class="plain">${[...active, ...list.filter((one) => !active.includes(one))].map(row)}</ul>`}
<p class="soft">${say('Liste du REM changée {when}, vérifiée {read}.', { when: told(known.t), read: told(read) })}</p>
${links}`;
}

// État du REM : alertes publiques GTFS-Realtime du Réseau express métropolitain, licence CC-BY 4.0. Format : https://gtfs.org/documentation/realtime/proto/
// Le métro demande une clé de la STM : ici, un lien mène à son état du service.
import { html, icon, missing, verdict } from './html.ts';
import type { Html, Tone } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { distance } from './places.ts';
import type { Point } from './places.ts';

export const REM_URL = 'https://storage.googleapis.com/transit-terminal-alerts-bucket-production/rem_montreal.pb';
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

const OLD = 15 * 60; // s sans lecture réussie : la liste ne dit plus rien
/** Fragment d'une page de lieu, lu par public/app.js. `read` : heure de notre lecture. */
export function transitBlock(say: Say, known: Rem | null, read: number, now: number): Html {
  const out = (href: string, text: string) => html`<p><a class="out" href="${href}" rel="noopener">${text}${icon('out')}</a></p>`;
  const links = html`${out(REM_SITE[say.official], say('État du REM'))}
<h3>${say('Métro')}</h3><p>${say('L’état du métro est sur le site de la STM.')}</p>${out(METRO_SITE[say.official], say('État du métro, selon la STM'))}`;
  if (!known || now - read > OLD) return html`<h3>REM</h3>${missing(say('Impossible de vérifier l’état du REM pour le moment.'))}${links}`;
  const { when, date } = clock(say, 'America/Toronto', now);
  const told = (t: number) => (Math.abs(now - t) < 6 * 24 * 3600 ? when(t) : say('le {date}', { date: date(t) }));
  const pick = (all: Words) => all[say.official] ?? all.fr ?? Object.values(all)[0] ?? '';
  const list = known.list.filter(({ until }) => until === null || until > now);
  const active = list.filter(({ from }) => from === null || from <= now);
  const row = ({ from, tone, head, text }: Trouble) => html`<li>${verdict(from !== null && from > now ? 'yellow' : tone, html`<span lang="${say.official}" dir="ltr">${pick(head).replace(/^REM \| /, '')}</span>`)}${pick(text).split('\n').filter(Boolean).map((line) => html`<p lang="${say.official}" dir="ltr">${line}</p>`)}${from !== null && html`<p class="soft">${say('Début : {when}.', { when: told(from) })}</p>`}</li>`;
  return html`<h3>REM</h3>${!active.length && html`${verdict('green', say('Le REM ne signale aucune perturbation.'))}`}
${list.length > 0 && html`<ul class="plain">${[...active, ...list.filter((one) => !active.includes(one))].map(row)}</ul>`}
<p class="soft">${say('Liste du REM changée {when}, vérifiée {read}.', { when: told(known.t), read: told(read) })}</p>
${links}`;
}

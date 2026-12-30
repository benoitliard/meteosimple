// Danger d'avalanche dans les Chic-Chocs : bulletin d'Avalanche Québec, diffusé par l'API publique d'Avalanche Canada.
// C'est le seul secteur du Québec qui a un bulletin. Ailleurs, rien n'est affiché, et rien n'est calculé par nous.
// Usage de l'API : https://avalanche.ca/data-sharing-policy (citer et lier avalanche.ca, et citer l'organisme qui a fait le bulletin).
// Seulement les cotes et le type de danger : les textes du bulletin restent sur leur site.
import { html, icon, missing, verdict } from './html.ts';
import type { Html, Tone } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { distance } from './places.ts';
import type { Point } from './places.ts';

const HOUR = 3600;
const ZONE: Point = [-66.1, 48.95]; // dans le secteur du bulletin
export const AVALANCHE_URL = `https://api.avalanche.ca/forecasts/en/products/point?lat=${ZONE[1]}&long=${ZONE[0]}`;
const NEAR = 120; // km, comme les montagnes de ski
/** De la mi-novembre à la fin de mai : la neige des Chic-Chocs dure plus que la saison de ski. */
const isSeason = (now: number) => { const day = new Date((now - 5 * HOUR) * 1000).toISOString().slice(5, 10); return day >= '11-15' || day < '06-01'; };
export const hasAvalanches = (at: Point, now: number) => distance(at, ZONE) <= NEAR && isSeason(now);

/** Échelle publique nord-américaine. `level` : 0, aucune cote. */
const RATINGS: Record<string, [level: number, name: string]> = {
  low: [1, 'Faible'], moderate: [2, 'Modéré'], considerable: [3, 'Considérable'], high: [4, 'Élevé'], extreme: [5, 'Extrême'],
  earlyseason: [0, 'Début de saison'], spring: [0, 'Conditions de printemps'], norating: [0, 'Aucune cote'],
};
const UNKNOWN: [number, string] = [0, 'Inconnu']; // un code nouveau ne devient jamais « faible »
const HEIGHTS = [['alp', 'Alpin'], ['tln', 'Limite des arbres'], ['btl', 'Sous la limite des arbres']] as const;
const PROBLEMS: [code: RegExp, name: string][] = [
  [/^storm/, 'plaque de neige de tempête'], [/^wind/, 'plaque à vent'], [/^deep/, 'plaque persistante profonde'], [/^persistent/, 'plaque persistante'],
  [/^wetslab/, 'plaque mouillée'], [/^(wetloose|loosewet)/, 'neige mouillée sans cohésion'], [/^(dryloose|loosedry)/, 'neige sèche sans cohésion'], [/^cornice/, 'corniche'], [/^glid/, 'plaque de fond'],
];
const OTHER = 'autre danger, décrit dans le bulletin';

/** `days` : vide si aucun bulletin n'est publié. Les cotes suivent l'ordre de HEIGHTS. */
export interface Bulletin { url: string | null; issued: number; until: number; days: { t: number; ratings: string[] }[]; problems: string[] }
export function parseBulletin(body: string): Bulletin {
  interface Coded { value?: unknown }
  const { id, url, owner, report } = JSON.parse(body) as { id?: unknown; url?: unknown; owner?: Coded; report?: { dateIssued?: string; validUntil?: string; dangerRatings?: { date?: Coded; ratings?: Record<string, { rating?: Coded }> }[]; problems?: { type?: Coded }[] } };
  if (id === '') return { url: null, issued: 0, until: 0, days: [], problems: [] };
  if (owner?.value !== 'avalanche-quebec' || !report) throw new Error('bulletin inattendu');
  const time = (text: unknown) => Date.parse(String(text)) / 1000;
  const [issued, until] = [time(report.dateIssued), time(report.validUntil)];
  const days = (report.dangerRatings ?? []).map(({ date, ratings }) => ({ t: time(date?.value), ratings: HEIGHTS.map(([key]) => String(ratings?.[key]?.rating?.value ?? '')) }));
  if (![issued, until, ...days.map(({ t }) => t)].every(Number.isFinite)) throw new Error('dates du bulletin illisibles');
  const problems = [...new Set((report.problems ?? []).map(({ type }) => PROBLEMS.find(([code]) => code.test(String(type?.value)))?.[1] ?? OTHER))];
  return { url: typeof url === 'string' && /^https:\/\/avalanche\.ca\/forecasts\/\w[\w-]*$/.test(url) ? url : null, issued, until, days, problems };
}

const TONES: (Tone | null)[] = [null, null, 'yellow', 'orange', 'red', 'red']; // pas de vert : un danger faible n'est pas une absence de danger
/** Fragment d'une page de lieu, lu par public/app.js. */
export function avalancheBlock(say: Say, known: Bulletin | null, now: number): Html {
  const site = say.official === 'fr' ? 'https://avalanche.ca/fr' : 'https://avalanche.ca/en';
  const link = html`<p><a class="out" href="${known?.url ? known.url.replace('https://avalanche.ca', site) : site}" rel="noopener">${say('Lire le bulletin complet sur avalanche.ca')}${icon('out')}</a></p>`;
  const only = html`<p class="soft">${say('Bulletin d’Avalanche Québec, pour les Chic-Chocs seulement. Ailleurs, l’absence de bulletin ne veut pas dire aucun danger.')}</p>`;
  if (!known) return html`${missing(say('Impossible de vérifier le danger d’avalanche pour le moment.'))}${link}${only}`;
  if (!known.days.length) return html`<p>${say('Aucune cote publiée en ce moment. Cela ne veut pas dire aucun danger.')}</p>${link}${only}`;
  const time = clock(say, 'America/Toronto', now);
  const told = (t: number) => (Math.abs(now - t) < 6 * 24 * HOUR ? time.when(t) : say('le {date}', { date: time.date(t) }));
  if (now >= known.until) return html`<p class="warn">${say('Le dernier bulletin a expiré {when}. Le danger actuel est inconnu.', { when: told(known.until) })}</p>${link}${only}`;
  const day = (t: number) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'America/Toronto', dateStyle: 'short' }).format(t * 1000);
  const days = known.days.filter(({ t }) => day(t) >= day(now)).sort((a, b) => a.t - b.t);
  const rated = (code: string) => RATINGS[code] ?? UNKNOWN;
  const first = days[0];
  const today = first && day(first.t) === day(now) ? first : null;
  const codes = today?.ratings.map(rated) ?? [];
  const [top, name] = codes.reduce((a, b) => (b[0] > a[0] ? b : a), UNKNOWN);
  const head = !today ? null : top > 0 ? say('Danger aujourd’hui : {level} sur 5, {name}.', { level: say.number(top), name: say(name).toLocaleLowerCase(say.locale) }) : say('Aucune cote de danger aujourd’hui. Cela ne veut pas dire aucun danger.');
  return html`${head && verdict(TONES[top] ?? null, head)}
${days.length > 0 && html`<table><thead><tr><td></td>${days.map(({ t }) => html`<th scope="col">${time.weekday(t)}</th>`)}</tr></thead>
<tbody>${HEIGHTS.map(([, height], i) => html`<tr><th scope="row">${say(height)}</th>${days.map(({ ratings }) => { const [level, text] = rated(ratings[i] ?? ''); return html`<td><span class="danger" data-level="${level}">${level > 0 && `${say.number(level)} `}${say(text)}</span></td>`; })}</tr>`)}</tbody></table>`}
${known.problems.length > 0 && html`<p>${say('Type de danger : {list}.', { list: known.problems.map((one) => say(one)).join(say(', ')) })}</p>`}
<p class="soft">${say('Publié {when}. Fin de validité : {until}.', { when: told(known.issued), until: time.bare(known.until) })}</p>
${link}${only}`;
}

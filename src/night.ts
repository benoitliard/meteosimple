// Ciel ce soir : planètes visibles à l'œil nu, nuages prévus, aurores boréales et noirceur du ciel. Lu après la page, quand la section approche de l'écran.
// Les planètes sont calculées ici, sans source : Astronomy Engine (licence MIT), https://github.com/cosinekitty/astronomy
import { Body, Equator, Horizon, Illumination, Observer, SearchRiseSet } from 'astronomy-engine';
import { CLOUD_LEVELS } from '../public/sky.js';
import { YEAR, levelOf as darkness } from '../public/dark.js';
import { kpNeeded, nightsOf, sunAltitude } from './curious.ts';
import type { Chance, Kp } from './curious.ts';
import { factRow, html, missing } from './html.ts';
import type { Html } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { zoneOf } from './places.ts';
import type { Place, Point } from './places.ts';
import towns from './ciel-villes.json' with { type: 'json' };

const HOUR = 3600;
const DAY = 24 * HOUR;
const STEP = 600;
const PLANETS = [[Body.Mercury, 'Mercure'], [Body.Venus, 'Vénus'], [Body.Mars, 'Mars'], [Body.Jupiter, 'Jupiter'], [Body.Saturn, 'Saturne']] as const;
const LOWEST = 5; // degrés : plus bas, les arbres et la brume cachent tout
/** Hauteur du soleil sous laquelle la planète ressort. Une planète brillante se voit dès le crépuscule. */
const duskFor = (magnitude: number) => (magnitude < -2.5 ? -4 : magnitude < 0 ? -7 : -10);

const observer = ([lon, lat]: Point) => new Observer(lat, lon, 0);
const dateOf = (t: number) => new Date(t * 1000);
/** `began` : le coucher du soleil, si la nuit est en cours. */
export interface Span { from: number; to: number; began?: number }
/** La nuit en cours, sinon la prochaine : du coucher au lever du soleil. À l'aube, quand même Vénus s'efface, on passe à la prochaine. */
export function nightAt(now: number, at: Point): Span | null {
  const next = (direction: 1 | -1, from: number) => { const found = SearchRiseSet(Body.Sun, observer(at), direction, dateOf(from), 2); return found && found.date.getTime() / 1000; };
  const [rise, set] = [next(1, now), next(-1, now)];
  if (rise === null || set === null) return null;
  const soon = sunAltitude(now + 2 * STEP, at);
  const dawn = soon > duskFor(-Infinity) && soon > sunAltitude(now, at);
  if (rise < set && !dawn) return { from: now, to: rise, began: Math.min(next(-1, now - DAY) ?? now, now) };
  const to = next(1, set);
  return to === null ? null : { from: set, to };
}

/** `from` et `to` : quand elle est visible. `best` : au plus haut, à `height` degrés, vers `towards` (0 = nord, 90 = est). */
export interface Planet { name: string; from: number; to: number; best: number; height: number; towards: number; magnitude: number }
/** `gone` : vues plus tôt dans la nuit en cours, mais plus maintenant. `hidden` : invisibles toute la nuit. */
export function planetsOf(night: Span, at: Point): { seen: Planet[]; gone: string[]; hidden: string[] } {
  const here = observer(at);
  const steps = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / STEP) + 1 }, (_, i) => from + i * STEP).map((t) => ({ t, sun: sunAltitude(t, at) }));
  const times = steps(night.from, night.to);
  const earlier = steps(night.began ?? night.from, night.from);
  const gone: string[] = [];
  const seen: Planet[] = [];
  const hidden: string[] = [];
  for (const [body, name] of PLANETS) {
    const magnitude = Illumination(body, dateOf((night.from + night.to) / 2)).mag;
    // La plus longue période sans interruption.
    type Moment = { t: number; height: number; towards: number };
    const longestOf = (moments: typeof times): Moment[] => {
      let run: Moment[] = [];
      let longest: Moment[] = [];
      for (const { t, sun } of magnitude > 2 ? [] : moments) {
        const { ra, dec } = Equator(body, dateOf(t), here, true, true);
        const { altitude, azimuth } = Horizon(dateOf(t), here, ra, dec, 'normal');
        run = sun < duskFor(magnitude) && altitude >= LOWEST ? [...run, { t, height: altitude, towards: azimuth }] : [];
        if (run.length > longest.length) longest = run;
      }
      return longest;
    };
    const longest = longestOf(times);
    const [first, last] = [longest[0], longest.at(-1)];
    if (!first || !last || last.t - first.t < 2 * STEP) { (longestOf(earlier).length > 2 ? gone : hidden).push(name); continue; }
    const top = longest.reduce((best, one) => (one.height > best.height ? one : best));
    seen.push({ name, from: first.t, to: last.t, best: top.t, height: top.height, towards: top.towards, magnitude });
  }
  return { seen: seen.sort((a, b) => a.from - b.from), gone, hidden };
}

/** Écrit par scripts/ciel.py : [clarté au centre, km et direction du ciel sombre, km et direction du ciel très sombre]. 0 km : le centre l'est déjà. */
const TOWNS = towns as Record<string, number[]>;

export const TOWARDS = ['vers le nord', 'vers le nord-est', 'vers l’est', 'vers le sud-est', 'vers le sud', 'vers le sud-ouest', 'vers l’ouest', 'vers le nord-ouest'];
export const towardsOf = (degrees: number) => TOWARDS[Math.round(degrees / 45) % 8] as string;
export const heightOf = (height: number) => (height < 15 ? 'bas' : height < 40 ? 'à mi-hauteur' : 'haut');
export const easeOf = ({ name, height, magnitude }: Planet) => (name === 'Mercure' || height < 10 ? 'difficile à voir' : magnitude < -1.5 ? 'très facile à voir' : 'facile à voir');

/** Heures où lire les nuages : le début et la fin de la nuit, ou son milieu s'il en reste peu. */
export const cloudHours = ({ from, to }: { from: number; to: number }) => (to - from < 4 * HOUR ? [(from + to) / 2] : [from + 1.5 * HOUR, to - 1.5 * HOUR]);

/** `clouds` : un pourcentage par heure de `cloudHours`. `auroraClouds` : un par nuit de `nightsOf`. Null : inconnu. */
export interface NightSky { kp: Kp[] | null; clouds: (number | null)[]; auroraClouds: (number | null)[] }
const CLOUDY = 70; // % de nuages : au-delà, une aurore se cache
const LEGEND = 'Le trait marque le Kp qu’il faut ici. En vert : une aurore est possible, avec moins de 70 % de nuages.';
const levelOf = (percent: number) => CLOUD_LEVELS.findLast(([from]) => percent >= from)?.[1] ?? 'ciel dégagé';

/** Échelle Kp de 0 à 9 : neuf cases remplies, et un trait au Kp qu'il faut ici. Verte si une aurore est possible sous moins de 70 % de nuages. Le texte voisin dit la même chose. */
export function kpScale(kp: number, needed: number, chance: Chance, clouds: number | null): Html {
  const good = chance !== 'peu probables' && (clouds ?? 0) < CLOUDY;
  const cells = Array.from({ length: 9 }, (_, i) => i);
  const full = (i: number) => (Math.min(1, Math.max(0, kp - i)) * 9).toFixed(1);
  return html`<svg class="kp${good ? ' good' : ''}" viewBox="0 0 90 12" preserveAspectRatio="none" aria-hidden="true">${cells.map((i) => html`<rect x="${String(i * 10 + 0.5)}" y="3" width="9" height="6"/>`)}${cells.filter((i) => kp > i).map((i) => html`<rect class="on" x="${String(i * 10 + 0.5)}" y="3" width="${full(i)}" height="6"/>`)}${needed <= 9 && html`<rect class="mark" x="${String(Math.max(0, needed * 10 - 0.5))}" y="0" width="1" height="12"/>`}</svg>`;
}

/** Fragment lu par public/app.js. Une source muette se dit ; elle ne cache pas les autres. */
export function nightBlock(say: Say, place: Place, known: NightSky, now: number): Html {
  const time = clock(say, zoneOf(place.at), now);
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  const night = nightAt(now, place.at);
  const hours = night ? cloudHours(night) : [];
  const clouds = known.clouds.some((v) => v !== null)
    ? html`<ul class="facts">${hours.map((t, i) => known.clouds[i] != null && factRow(capital(time.around(t)), capital(say(levelOf(known.clouds[i]))), say('nuages {v}', { v: say.percent(known.clouds[i]) })))}</ul>`
    : night && missing(say('La prévision des nuages est indisponible pour le moment.'));

  const { seen, gone, hidden } = night ? planetsOf(night, place.at) : { seen: [], gone: [], hidden: [] };
  const names = (list: string[]) => list.map((name) => say(name)).join(say(', '));
  const planets = html`<section><h3>${say('Planètes')}</h3>${!seen.length ? missing(say(gone.length ? 'Plus aucune planète facile à voir d’ici le lever du soleil.' : 'Aucune planète facile à voir à l’œil nu cette nuit.'))
    : html`<ul class="facts">${seen.map((one) => factRow(say(one.name), say('de {from} à {to}', { from: time.time(one.from), to: time.time(one.to) }),
      capital([say(easeOf(one)), say('surtout {around}', { around: time.around(one.best) }), `${say(heightOf(one.height))} ${say(towardsOf(one.towards))}`].join(say(', ')))))}</ul>`}${gone.length > 0 && missing(say('Visibles plus tôt cette nuit : {names}.', { names: names(gone) }))}${(seen.length > 0 || gone.length > 0) && hidden.length > 0 && missing(say('Pas visibles cette nuit : {names}.', { names: names(hidden) }))}
<p class="soft">${say('À l’œil nu, si le ciel est dégagé. Une planète brille sans scintiller.')}</p></section>`;

  const nights = known.kp && nightsOf(known.kp, place.at, now);
  const needed = kpNeeded(place.at);
  const aurora = html`<section><h3>${say('Aurores boréales')}</h3>${!nights ? missing(say('La prévision des aurores est indisponible pour le moment.')) : !nights.length ? missing(say('La nuit n’est pas assez noire ici en ce moment.'))
    : html`<ul class="facts">${nights.map(({ t, kp, chance }, i) => factRow(say('Nuit de {day}', { day: time.weekday(t - DAY / 2) }), say(chance), [say('Kp {v}', { v: say.number(kp, 1) }), say('surtout {around}', { around: time.around(t) }), known.auroraClouds[i] == null ? null : say('nuages {v}', { v: say.percent(known.auroraClouds[i]) })].filter(Boolean).join(say(', ')), kpScale(kp, needed, chance, known.auroraClouds[i] ?? null)))}</ul>
${needed <= 9 && html`<p class="soft">${say(LEGEND)}</p>`}<p class="soft">${say(needed > 9 ? 'Ici, même une très forte tempête solaire ne suffit pas.' : 'Kp va de 0 à 9. Ici, il faut environ {v}, un ciel dégagé et un endroit noir. Prévision de la NOAA, qui change vite.', { v: say.number(needed) })}</p>`}</section>`;
  const [glow, near, nearTo, far, farTo] = TOWNS[place.slug] ?? [];
  const about = (km: number, to: number) => say('à environ {km} km {towards}', { km: say.number(km < 10 ? km : Math.round(km / 5) * 5), towards: say(TOWARDS[to] as string) });
  const dark = glow !== undefined && html`<section><h3>${say('Noirceur du ciel')}</h3>
<ul class="facts">${factRow(say('Au centre'), capital(say(darkness(glow)[1])))}${!!near && factRow(say('Ciel sombre'), capital(about(near, nearTo as number)))}${!!far && factRow(say('Ciel très sombre'), capital(about(far, farTo as number)))}</ul>
<p class="soft">${say('Le plus proche au Québec, à vol d’oiseau. Estimation d’après les lumières vues par satellite en {year}. Regarde l’onglet « Ciel noir » de la carte.', { year: String(YEAR) })}</p></section>`;
  return html`${clouds}${planets}${aurora}${dark}`;
}

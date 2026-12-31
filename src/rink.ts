// Arrosage de patinoire : les bons soirs du bulletin, puis la tendance jusqu'à 14 jours.
// Seuils : CAA-Québec (deux nuits de suite sous −10 °C pour commencer) ; Ville de Mirabel (−7 °C et moins pour faire de la glace, trop froid à −25 °C, jamais sous la neige ou la pluie).
import { joined } from './fortnight.ts';
import type { Trend, TrendDay } from './fortnight.ts';
import { html } from './html.ts';
import type { Html } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { zoneOf } from './places.ts';
import type { Place } from './places.ts';
import { isRecent } from './weather.ts';
import type { City, Hour } from './weather.ts';

const HOUR = 3600;
const [GOOD, FAIR, BRUTAL] = [-10, -7, -25];
const PROBABLE = 60; // % : à partir de là, la neige ou la pluie est annoncée
/** De la mi-novembre à la fin de mars. */
export function isRinkSeason(now: number): boolean {
  const [month, day] = new Date((now - 5 * HOUR) * 1000).toISOString().slice(5, 10).split('-').map(Number) as [number, number];
  return month <= 3 || month === 12 || (month === 11 && day >= 15);
}

export type Flood = 'good' | 'fair' | 'snow' | 'rain' | 'brutal' | 'mild';
export const FLOOD_WORDS: Record<Flood, string> = { good: 'bon soir pour arroser', fair: 'couches minces seulement', snow: 'neige probable', rain: 'pluie ou verglas probable', brutal: 'trop froid, la glace peut fendre', mild: 'trop doux' };
/** Un soir, avec la nuit qui le suit. `null` si sa température manque. */
export function floodOf({ low, wet, snow, ice, fallen }: Pick<TrendDay, 'low' | 'wet' | 'snow' | 'ice' | 'fallen'>): Flood | null {
  if (low === null) return null;
  const announced = (wet ?? 0) >= PROBABLE;
  if (fallen.some((one) => !one.snow) || (announced && !snow && !ice)) return 'rain';
  if (low > FAIR) return 'mild';
  if (low <= BRUTAL) return 'brutal';
  if (fallen.length || announced) return 'snow';
  return low <= GOOD ? 'good' : 'fair';
}

/** La plus longue suite d'heures assez froides et sèches, d'au moins 3 heures : sous −10 °C d'abord, sinon sous −7 °C. Une probabilité inconnue n'est pas une heure sèche. */
export function bestHours(hours: Hour[], now: number): { from: number; to: number; low: number; high: number } | null {
  for (const most of [GOOD, FAIR]) {
    let [best, run]: [Hour[], Hour[]] = [[], []];
    for (const hour of hours.filter(({ t }) => t + HOUR > now)) {
      const last = run.at(-1);
      const fits = hour.temp <= most && hour.temp > BRUTAL && hour.chance !== null && hour.chance <= 30;
      run = !fits ? [] : last && hour.t - last.t === HOUR ? [...run, hour] : [hour];
      if (run.length > best.length) best = run;
    }
    const temps = best.map(({ temp }) => temp);
    if (best.length >= 3) return { from: (best[0] as Hour).t, to: (best.at(-1) as Hour).t + HOUR, low: Math.min(...temps), high: Math.max(...temps) };
  }
  return null;
}

export function rinkBlock(say: Say, place: Place, known: City | null, trend: Trend | null, now: number): Html | null {
  const zone = zoneOf(place.at);
  const time = clock(say, zone, now);
  const city = known && isRecent(known, now) ? known : null;
  const days = joined(city, trend, now, zone).map((day, i) => ({ ...day, i, flood: floodOf(day) }));
  const nights = days.filter(({ flood }) => flood);
  if (nights.length < 3) return null;
  const evening = ({ t, i }: { t: number; i: number }, month?: 'long') => (i ? say('{day} soir', { day: new Intl.DateTimeFormat(say.locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month }).format(t * 1000) }) : say('ce soir'));
  const next = nights.find(({ flood }) => flood === 'good');
  const cold = ({ low }: { low: number | null } = { low: null }) => low !== null && low <= GOOD;
  const start = days.find((day, i) => cold(day) && cold(days[i + 1]));
  const hours = city && bestHours(city.hours, now);
  const [week, after] = [nights.filter(({ i }) => i < 7), nights.filter(({ i }) => i >= 7)];
  const list = (some: typeof nights) => html`<ul class="facts sap">${some.map((day) => html`<li><span>${evening(day)}</span> ${day.flood === 'good' ? html`<b>${say(FLOOD_WORDS.good)}</b>` : html`<span>${say(FLOOD_WORDS[day.flood as Flood])}</span>`} <span class="soft">${day.high !== null && html`${say('jour {high}', { high: say.degrees(day.high) })}${say(', ')}`}${say('nuit {low}', { low: say.degrees(day.low) })}${day.lows && html` (${say('de {a} à {b}', { a: say.degrees(day.lows[0]), b: say.degrees(day.lows[1]) })})`}</span></li>`)}</ul>`;
  return html`<p><strong>${next ? say('Prochain bon soir pour arroser : {day}.', { day: evening(next, 'long') }) : say('Aucun bon soir pour arroser en vue.')}</strong></p>
${hours && html`<p>${say('Meilleures heures d’ici 24 heures : {from} – {to}, de {a} à {b}.', { from: time.bare(hours.from), to: time.bare(hours.to), a: say.degrees(hours.low), b: say.degrees(hours.high) })}</p>`}
<p>${start ? say('Pour commencer une patinoire : deux nuits de suite à −10 °C ou moins, à partir de {day}.', { day: evening(start, 'long') }).replaceAll(' °C', '\u00a0°C') : say('Pour commencer une patinoire, il faut deux nuits de suite à −10 °C ou moins : aucune en vue.').replaceAll(' °C', '\u00a0°C')}</p>
${list(week)}
${after.length > 0 && html`<h3>${say('Tendance de la semaine suivante')}</h3>
<p>${say('Bons soirs : {n} sur {all}. Jours au-dessus de zéro : {warm}.', { n: say.number(after.filter(({ flood }) => flood === 'good').length), all: say.number(after.length), warm: say.number(after.filter(({ high }) => (high ?? 0) > 0).length) }).replaceAll(' :', '\u00a0:')} ${say('C’est bien moins sûr que le bulletin. Entre parenthèses : la nuit y sera 8 fois sur 10.')}</p>
${list(after)}`}
<p class="soft small">${say('Notre estimation, et non une mesure : bon soir à −10 °C ou moins, couches minces de −7 à −9 °C, trop froid à −25 °C ou moins. N’arrose pas pendant qu’il neige : déneige d’abord. Le vent, le soleil et le sol comptent aussi. Elle ne dit rien de la glace d’un lac ou d’une rivière.').replaceAll(' °C', '\u00a0°C')} ${say('Seuils d’après {study}.', { study: 'CAA-Québec, Ville de Mirabel' })} ${say('Températures : Environnement Canada.')}</p>`;
}

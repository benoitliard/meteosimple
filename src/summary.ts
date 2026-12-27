// Résumé du bulletin, écrit par une IA de Cloudflare à la première visite, puis gardé jusqu'au bulletin suivant.
import type { Lang } from '../public/words.js';
import { html } from './html.ts';
import type { Html } from './html.ts';
import type { Say } from './lang.ts';
import { message } from './source.ts';
import { isRecent } from './weather.ts';
import type { City } from './weather.ts';

export const MODEL = '@cf/google/gemma-4-26b-a4b-it';
/** Essais permis par jour UTC. Un essai coûte environ 6 neurones, et Cloudflare en donne 10 000 par jour. */
export const MOST = 1400;
const PAUSE = 3600; // s : après un échec, avant de réessayer
const PERIODS = 3; // jours du bulletin donnés à l'IA
const DAY = 86400;

const NAMES: Record<Lang, string> = { fr: 'French (Québec)', en: 'English (Canada)', es: 'Spanish', ar: 'Modern Standard Arabic' };
const WORDS: Record<Lang, string> = {
  fr: 'averses, averses de neige, neige, pluie, pluie verglaçante, rafales',
  en: 'showers, flurries, snow, rain, freezing rain, gusts',
  es: 'showers = chubascos, flurries = chubascos de nieve, snow = nieve, rain = lluvia, freezing rain = lluvia helada, wind gusts = ráfagas de viento',
  ar: 'showers = زخات مطر, flurries = زخات ثلج, snow = ثلج, rain = مطر, freezing rain = مطر متجمد, wind gusts = هبّات رياح',
};
export const rules = (lang: Lang) => `You summarize an official Québec weather bulletin for the general public. Write only in ${NAMES[lang]}. Usual words: ${WORDS[lang]}.
Write exactly two short sentences, 45 words at most in total.
Sentence 1: the first line only: its sky or precipitation, its strong wind if the line gives one, and its temperature in degrees (write "6 degrees" or "−5 degrees" in the language asked). Name the time as the line does: today or tonight.
Sentence 2: the most important weather in the other lines. Priority: freezing rain, then snow or rain announced without a percentage, then strong wind, then extreme cold, then possible showers. Say when it starts and when it ends, with the names of the days. Read the periods in order: rain or snow "beginning" or "changing" in the middle of a period starts at that moment, not in the next period.
Notes in parentheses are for you, never copy them. "(will happen)": say it plainly, without words like "certain" or "possible". "(only possible)": say "possible", never "expected".
Give each fact to the day of its own line: wind or cold of one line never moves to another day. If nothing important happens, say what the sky and temperature will be.
"Snow or rain" stays "snow or rain"; do not choose one.
Freezing rain, freezing drizzle and ice pellets must always be named.
Use only facts from the bulletin. Add no number, danger or advice. No title, list, greeting or place name. Reply with the two sentences only.`;
/** Sans l'indice UV, les vents faibles et le froid ordinaire : moins de texte, donc moins d'occasions de se tromper. */
const isTelling = (sentence: string) => {
  const sizes = (sentence.match(/\d+/g) ?? []).map(Number);
  if (/^(?:Indice UV|UV index)/i.test(sentence)) return false;
  if (/^(?:Refroidissement éolien|Wind chill)/i.test(sentence)) return sizes.some((v) => v >= 35);
  return !/^(?:Vents?|Winds?)\b/i.test(sentence) || sizes.some((v) => v >= 50 && v < 300);
};
const CHANCE = /pour cent de probabilité|possibilité|percent chance|chance of|risque|risk of/i;
const FALLING = /neige|pluie|averses|bruine|vergla|grésil|snow|rain|showers|flurries|drizzle|ice pellets/i;
/** Chaque précipitation dit si elle est sûre : l'IA n'a pas à le déduire. */
export const plain = (text: string) => text.split(/(?<=\.)\s+/).filter(isTelling).map((sentence) => (FALLING.test(sentence) && !/ (?:mm|cm)\b/.test(sentence) ? sentence.replace(/\.$/, CHANCE.test(sentence) ? ' (only possible).' : ' (will happen).') : sentence)).join(' ');
export const sourceOf = (city: City) => city.days.slice(0, PERIODS).flatMap(({ day, night }) => [day, night]).flatMap((part) => (part ? [`${part.name}: ${plain(part.text)}`] : [])).join('\n');

const ZERO = /\b(zéro|zero|cero)\b|صفر/gi;
/** Avec leur signe : « moins 5 » et « −5 » donnent « -5 ». */
const numbersIn = (text: string) => text.replace(ZERO, '0').replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/(?:\b(?:moins|minus|menos)|ناقص)\s+(?=\d)|(?<![\d\p{L}])[−–-]\s?(?=\d)/giu, '-').match(/-?\d+/g) ?? [];
const WEEK: Record<Lang, string[]> = {
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  en: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
  es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
};
const daysIn = (text: string, lang: Lang) => { const low = text.toLowerCase().replaceAll('الإثنين', 'الاثنين'); return WEEK[lang].flatMap((name, i) => (low.includes(name) ? [i] : [])); };
const ICE = /vergla|grésil|freezing (?:rain|drizzle)|ice pellets/i;
const SAID: Record<Lang, RegExp> = { fr: /vergla|grésil/i, en: /freezing|ice pellets/i, es: /helad|congelad|engelante|hielo/i, ar: /متجمد|جليد/ };
const MAYBE: Record<Lang, RegExp> = { fr: /possib|probab|risque/i, en: /possib|chance|\bmay\b|risk/i, es: /posib|probab|riesgo/i, ar: /محتمل|احتمال|ممكن/ };
const GUSTS: Record<Lang, RegExp> = { fr: /rafale/i, en: /gust/i, es: /ráfaga/i, ar: /هب[ّ]?ات/ };
/** Mots d'une autre langue du site : le bulletin est en français ou en anglais, et l'IA en recopie parfois un bout. */
const STRAY: Record<Lang, RegExp> = { fr: /\b(?:snow|rain|showers|flurries|and|will)\b/i, en: /\b(?:averses?|neige|pluie|ou|et)\b/i, es: /\b(?:averses?|neige|pluie|aversas?|aversiones|snow|rain|or|and)\b/i, ar: /[a-z]{3}/i };
/** Ce qui ne doit jamais sortir : un chiffre ou un jour absent du bulletin, un verglas passé sous silence, une autre langue. Rend la raison, ou null. */
export function faultOf(text: string, source: string, lang: Lang, issued: number): string | null {
  if (text.length < 40 || text.length > 420 || /[\n*#<>{}()]/.test(text) || !/[.!؟]$/.test(text)) return 'forme';
  if (/[\u0600-\u06ff]/.test(text) !== (lang === 'ar') || STRAY[lang].test(text)) return 'langue';
  const known = new Set(numbersIn(source));
  if (numbersIn(text).some((n) => !known.has(n))) return 'chiffre';
  const today = new Date((issued - 5 * 3600) * 1000).getUTCDay(); // « ce soir » peut devenir « dimanche soir »
  const days = new Set([today, ...daysIn(source, 'fr'), ...daysIn(source, 'en')]);
  if (daysIn(text, lang).some((day) => !days.has(day))) return 'jour';
  if (MAYBE[lang].test(text) && !CHANCE.test(source)) return 'certitude';
  const [first = '', next = ''] = source.split('\n');
  if (GUSTS[lang].test(text.split(/(?<=[.!؟])\s/)[0] ?? '') && !/rafales|venteux|gust|windy/i.test(first + next)) return 'vent';
  return ICE.test(source) && !SAID[lang].test(text) ? 'verglas' : null;
}

export interface Writer { run(model: string, input: object): Promise<unknown> }
interface Row { text: string | null; tries: number; t: number }
async function write(ai: Writer, source: string, lang: Lang): Promise<string> {
  const answer = await ai.run(MODEL, {
    messages: [{ role: 'system', content: rules(lang) }, { role: 'user', content: source }],
    max_completion_tokens: 220, temperature: 0.2, chat_template_kwargs: { enable_thinking: false },
  }) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[] };
  const [choice] = answer.choices ?? [];
  if (choice?.finish_reason !== 'stop') throw new Error('réponse coupée');
  return (choice.message?.content ?? '').trim().replace(/\s+/g, ' ');
}

/**
 * Le résumé d'un bulletin, ou null : bulletin trop vieux, plafond du jour atteint, IA en panne ou texte refusé.
 * La base réserve chaque essai avant l'appel : deux visiteurs au même moment n'en paient qu'un, et le plafond tient.
 */
export async function summaryOf(db: D1Database, ai: Writer, station: string, lang: Lang, city: City, now: number): Promise<string | null> {
  if (!isRecent(city, now)) return null;
  const [t, today] = [Math.round(now), Math.floor(now / DAY) * DAY];
  const read = async () => (await db.prepare('SELECT text, tries, t FROM summaries WHERE station = ? AND lang = ? AND issued = ?').bind(station, lang, city.issued).all<Row>()).results[0];
  const row = await read();
  if (row?.text) return row.text;
  if (row && t - row.t < PAUSE) return null;
  const reserve = async (before: number) => (await db.prepare(`INSERT INTO summaries (station, lang, issued, tries, t)
SELECT ?1, ?2, ?3, 1, ?4 WHERE (SELECT COALESCE(SUM(tries), 0) FROM summaries WHERE t >= ?5) < ?6
ON CONFLICT DO UPDATE SET tries = tries + 1, t = excluded.t WHERE text IS NULL AND tries = ?7 RETURNING tries`).bind(station, lang, city.issued, t, today, MOST, before).all()).results.length > 0;
  const source = sourceOf(city);
  for (let tries = row?.tries ?? 0, left = 2; left > 0; tries++, left--) {
    if (!await reserve(tries)) return null;
    try {
      const text = await write(ai, source, lang);
      const fault = faultOf(text, source, lang, city.issued);
      if (!fault) {
        await db.prepare('UPDATE summaries SET text = ? WHERE station = ? AND lang = ? AND issued = ?').bind(text, station, lang, city.issued).all();
        return text;
      }
      console.warn(JSON.stringify({ message: 'résumé refusé', fault, station, lang, text }));
    } catch (error) {
      console.error(JSON.stringify({ message: 'résumé manqué', station, lang, error: message(error) }));
      return null;
    }
  }
  return null;
}
/** Les vieux résumés partent après deux jours : le compte du jour n'en a plus besoin. */
export const forget = (db: D1Database, now: number) => db.prepare('DELETE FROM summaries WHERE t < ?').bind(Math.round(now) - 2 * DAY).all();

/** Un robot n'a pas besoin de résumé : seule une visite en fait écrire un. */
export const isRobot = (agent: string | null) => !agent || /bot|crawl|spider|slurp|preview|externalhit|headless|lighthouse|curl|python/i.test(agent);
export const summaryBlock = (say: Say, text: string): Html => html`<p class="gist">${text}</p>
<p class="soft small">${say('Résumé du bulletin officiel écrit par une IA. Elle peut se tromper : le bulletin complet est plus bas.')}</p>`;

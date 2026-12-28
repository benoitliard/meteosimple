// Une langue du site : phrases, nombres et heures. Rien n'est gardé entre deux visiteurs, chaque page reçoit sa langue.
import { DRAFTS, drafted } from '../public/drafts.js';
import type { Draft } from '../public/drafts.js';
import { LANGS, LOCALES, arabize, phrase, translate } from '../public/words.js';
import type { Lang } from '../public/words.js';
import { Html, html } from './html.ts';
import { labelIn } from './labels.ts';
import { TEXTS } from './texts.ts';
import type { Amount, Official } from './weather.ts';

type Values = Record<string, unknown>;
export interface Say {
  /** Essai dans une langue autochtone : `lang` reste le français, et quelques mots changent. */
  draft: Draft | null;
  /** Langue de l'adresse, essais compris : une copie gardée ne sert qu'à elle. */
  tag: string;
  lang: Lang; locale: string; official: Official;
  /** Début des adresses : « » en français, « /en » en anglais. */
  base: string;
  /** Attributs d'un texte officiel qui n'est pas dans la langue de la page. */
  foreign: Html | '';
  (text: string, values?: Values): string;
  /** Comme l'appel simple, mais les trous peuvent être du HTML. */
  rich: (text: string, values: Record<string, Html | string | number>) => Html;
  /** Libellé court d'une source : ciel, jour, état d'une route. */
  label: (text: string) => string;
  /** Texte officiel, marqué s'il est dans une autre langue. */
  quote: (text: string | null) => Html;
  /** Texte publié en français seulement. */
  french: (text: string) => Html;
  number: (v: number, decimals?: number) => string;
  percent: (v: number) => string;
  degrees: (v: number | null | undefined) => string;
  direction: (text: string | null) => string;
  amount: (amount: Amount) => string;
}

const ARROWS: Record<string, string> = { N: 'شمال', S: 'جنوب', E: 'شرق', W: 'غرب' };
const DAY = /^(lun|mar|mercre|jeu|vendre|same)di$|^dimanche$/i;
function speak(lang: Lang, draft: Draft | null = null): Say {
  const tag = draft ?? lang;
  const [locale, official] = [LOCALES[lang], lang === 'fr' ? 'fr' : 'en'] as const;
  const show = (text: string) => (lang === 'ar' ? arabize(text) : text);
  const mark = (text: string, of: Official) => (of === lang ? html`${text}` : html`<bdi lang="${of}">${text}</bdi>`);
  const say = ((text: string, values?: Values) => translate(TEXTS, lang, drafted(draft, text), values)) as Say;
  const number = (v: number, decimals = 0) => show((Number(v.toFixed(decimals)) || 0).toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).replace(/\u200e/g, '').replace('-', '−'));
  return Object.assign(say, {
    draft, tag, lang, locale, official, base: tag === 'fr' ? '' : `/${tag}`, foreign: official === lang ? '' as const : html` lang="${official}" dir="ltr"`,
    rich: (text: string, values: Record<string, Html | string | number>) => html`${phrase(TEXTS, lang, text).split(/(\{\w+\})/).map((part) => { const value = values[part.slice(1, -1)]; return value !== undefined && part.startsWith('{') ? (value instanceof Html ? value : show(String(value))) : show(part); })}`,
    label: (text: string) => (lang === 'es' || lang === 'ar' ? labelIn(lang, text) : null) ?? (draft && DAY.test(text) ? drafted(draft, text.toLowerCase()) : drafted(draft, text)),
    quote: (text: string | null) => mark(text ?? '', official),
    french: (text: string) => mark(text, 'fr'),
    number, percent: (v: number) => `${number(v)}${lang === 'fr' || lang === 'es' ? '\u00a0' : ''}%`,
    degrees: (v: number | null | undefined) => (v === null || v === undefined ? '–' : show(`${number(v)}°`)),
    direction: (text: string | null) => (!text || text === 'VR' ? '' : !/^[NSEW]+$/.test(text) || lang === 'en' || lang === 'fr' ? text : lang === 'es' ? text.replaceAll('W', 'O') : [...text].map((letter) => ARROWS[letter]).join(' ')),
    amount: ({ kind, size, unit, about, spread }: Amount) => {
      const v = `${size.split(' à ').map((one) => number(Number(one.replace(',', '.')), one.includes(',') ? 1 : 0)).join(say(' à '))} ${unit}`;
      const text = say(`{v} de ${kind}`, { v: about ? say('environ {v}', { v }) : v });
      return spread ? say('{v} par endroits', { v: text }) : text;
    },
  });
}
export const SAY = Object.fromEntries(LANGS.map((lang) => [lang, speak(lang)])) as Record<Lang, Say>;
export const TRIES = Object.fromEntries((Object.keys(DRAFTS) as Draft[]).map((draft) => [draft, speak('fr', draft)])) as Record<Draft, Say>;
/** « /en/laval » -> anglais et « /laval ». Sans préfixe, la page est en français. */
export function languageOf(pathname: string): { say: Say; path: string } {
  const [, lang, rest] = /^\/(en|es|ar|atj|iu)(\/.*)?$/.exec(pathname) ?? [];
  return lang ? { say: TRIES[lang as Draft] ?? SAY[lang as Lang], path: rest ?? '/' } : { say: SAY.fr, path: pathname };
}

/* Heures : chaque langue a ses mots devant l'heure. L'anglais du Canada compte sur 12 heures ; les autres langues, sur 24. */
const one = (time: string) => /^1(\D|$)/.test(time); // en espagnol, une heure est au singulier
const PHRASES: Record<Lang, { at: (time: string) => string; on: (day: string) => string; around: (hour: string) => string; until: (day: string, hour: string) => string; before: (day: string, hour: string) => string }> = {
  fr: { at: (t) => `à ${t}`, on: (d) => d, around: (h) => `vers ${h}`, until: (d, h) => (d ? `jusqu’à ${d} vers ${h}` : `jusque vers ${h}`), before: (d, h) => `d’ici ${d && `${d} `}${h}` },
  en: { at: (t) => `at ${t}`, on: (d) => d, around: (h) => `around ${h}`, until: (d, h) => `until ${d && `${d} `}around ${h}`, before: (d, h) => `before ${h}${d && ` ${d}`}` },
  es: { at: (t) => `a ${one(t) ? 'la' : 'las'} ${t}`, on: (d) => `el ${d}`, around: (h) => `hacia ${h}`, until: (d, h) => `hasta ${d && `el ${d} `}hacia ${h}`, before: (d, h) => `antes de ${h}${d && ` del ${d}`}`.replace('de el ', 'del ') },
  ar: { at: (t) => `الساعة ${t}`, on: (d) => d, around: (h) => `نحو ${h}`, until: (d, h) => `حتى ${d && `${d} `}نحو ${h}`, before: (d, h) => `قبل ${h}${d && ` ${d}`}` },
};

export function clock(say: Say, zone: string, now: number) {
  const { lang } = say;
  const format = (options: Intl.DateTimeFormatOptions, locale = say.locale) => { const f = new Intl.DateTimeFormat(locale, { timeZone: zone, ...options }); return (t: number) => f.format(t * 1000).replace(/([ap])\.m\./, '$1m'); }; // sans points : ils doubleraient celui de la phrase
  const cycle = lang === 'en' ? { hour12: true } : { hourCycle: 'h23' as const };
  const [day, named, time] = [format({ dateStyle: 'short' }, 'fr-CA'), format({ weekday: 'long' }), format({ hour: 'numeric', minute: '2-digit', ...cycle })]; // 2026-12-26
  const weekday = (t: number) => drafted(say.draft, named(t));
  const whole = (t: number) => time(t).replace(/\s/g, '\u00a0'); // une heure ne se coupe pas en fin de ligne
  const count = format({ hour: 'numeric', hourCycle: 'h23' }, 'en-CA');
  const next = day(new Date(`${day(now)}T12:00:00Z`).getTime() / 1000 + 86400);
  const words = PHRASES[lang];
  const today = (t: number) => day(t) === day(now);
  const hour = (t: number) => {
    const h = Number.parseInt(count(t), 10) % 24;
    return lang === 'en' ? `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}` : lang === 'ar' ? `${h}:00` : `${h} h`;
  };
  /** L'heure dans une phrase : « 17 h », « midi », « las 17 h ». */
  const spoken = (t: number) => {
    const h = Number.parseInt(count(t), 10) % 24;
    if (h === 0 || h === 12) return say(h ? 'midi' : 'minuit');
    return lang === 'es' ? `${h === 1 ? 'la' : 'las'} ${hour(t)}` : lang === 'ar' ? `الساعة ${hour(t)}` : hour(t);
  };
  const far = (t: number) => (t - now > 12 * 3600 ? weekday(t) : ''); // au-delà de 12 h, l'heure seule serait ambiguë
  return {
    time: whole, weekday, hour,
    /** « 28 déc. », « Dec. 28 » */
    date: format({ day: 'numeric', month: 'short' }),
    /** « à 5 h 00 », ou « mercredi à 16 h 00 » pour un autre jour. */
    when: (t: number) => (today(t) ? words.at(whole(t)) : `${words.on(weekday(t))} ${words.at(whole(t))}`),
    soon: (t: number) => (today(t) ? words.at(whole(t)) : `${day(t) === next ? say('demain') : words.on(weekday(t))} ${words.at(whole(t))}`),
    /** Sans mot de liaison : « 5 h 00 », « mercredi, 16 h 00 ». */
    bare: (t: number) => (today(t) ? whole(t) : say('{day}, {time}', { day: weekday(t), time: whole(t) })),
    around: (t: number) => `${far(t) && `${words.on(far(t))} `}${words.around(spoken(t))}`,
    until: (t: number) => words.until(far(t), spoken(t)),
    before: (t: number) => words.before(far(t), spoken(t)),
  };
}
export type Clock = ReturnType<typeof clock>;

// Gabarit HTML : tout texte est échappé, sauf un fragment déjà passé par `html`.
export class Html { readonly text: string; constructor(text: string) { this.text = text; } }
type Value = Html | string | number | null | undefined | false | Value[];

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const show = (value: Value): string => {
  if (value === null || value === undefined || value === false) return '';
  if (Array.isArray(value)) return value.map(show).join('');
  return value instanceof Html ? value.text : String(value).replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
};
export const html = (parts: TemplateStringsArray, ...values: Value[]): Html => new Html(parts.reduce((out, part, i) => out + show(values[i - 1]) + part));
/** Une ligne d'une liste « facts » : nom, valeur, détail. */
export const factRow = (name: string | Html, value: Html | string, more: string | null = null, drawing: Html | null = null): Html => html`<li><span>${name}</span> <b>${value}</b>${more && html` <span class="soft">${more}</span>`}${drawing}</li>`;
export const missing = (text: string): Html => html`<p class="soft">${text}</p>`;
/** Données structurées pour les moteurs de recherche. `<` est échappé : un nom ne peut pas fermer la balise. */
export const facts = (value: object): Html => new Html(`<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...value }).replaceAll('<', '\\u003c')}</script>`);

// Tracés de Lucide (https://lucide.dev), licence ISC, © Lucide Icons and Contributors.
const CLOUD = 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242';
const SUN = 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41';
const WIND = 'M12.8 19.6A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2M9.8 4.4A2 2 0 1 1 11 8H2';
const ICONS: Record<string, string> = {
  sunny: SUN, windy: WIND, wind: WIND,
  partly: 'M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.947 12.65a4 4 0 0 0-5.925-4.128M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6',
  cloudy: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9',
  rain: `${CLOUD}M16 14v6M8 14v6M12 16v6`,
  snow: `${CLOUD}M8 15h.01M8 19h.01M12 17h.01M12 21h.01M16 15h.01M16 19h.01`,
  pellets: `${CLOUD}M5.7 15.5a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0M14.7 15.5a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0M10.2 19.5a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0`,
  snowPellets: `${CLOUD}M12 14.5h.01M8 21h.01M16 21h.01M5.7 16a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0M14.7 16a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0`,
  freezing: `${CLOUD}M8 14v4M12 15v3M16 14v4M6 22h12`,
  blowing: `${CLOUD}M8 14.5h.01M12 15.5h.01M16 14.5h.01M7 18.5h9a1.7 1.7 0 1 1-1.5 2.5M4 21.5h6`,
  drizzle: `${CLOUD}M8 15v1M8 20v1M12 17.5v1M16 15v1M16 20v1`,
  tornado: 'M21 4H3M18 8H6M19 12H9M16 16h-6M11 20H9',
  mix: `${CLOUD}M8 14v6M16 14v6M12 17h.01M12 21h.01`,
  fog: `${CLOUD}M16 17H7M17 21H9`,
  storm: 'M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973M13 12l-3 5h4l-3 5',
  night: 'M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401',
  partlyNight: 'M13 16a3 3 0 0 1 0 6H7a5 5 0 1 1 4.9-6zM18.376 14.512a6 6 0 0 0 3.461-4.127c.148-.625-.659-.97-1.248-.714a4 4 0 0 1-5.259-5.26c.255-.589-.09-1.395-.716-1.248a6 6 0 0 0-4.594 5.36',
  humidity: 'M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05M12.56 6.6A11 11 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97',
  sight: 'M10 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0M21 12c-2.4 4-5.4 6-9 6s-6.6-2-9-6c2.4-4 5.4-6 9-6s6.6 2 9 6',
  ceiling: 'M7 13a4 4 0 0 1 .5-7.9A5 5 0 0 1 17 6.5a3.3 3.3 0 0 1 0 6.5zM12 21v-5M9.8 18l2.2-2.2 2.2 2.2M5 21h14',
  yesterday: 'M12 8v4l2 2M3.05 11a9 9 0 1 1 .5 4M3 20v-5h5',
  pressure: 'M12 14l4-4M3.34 19a10 10 0 1 1 17.32 0',
  sun: 'M16 17a4 4 0 0 0-8 0M19.07 9.93l-1.41 1.41M2 17h2M20 17h2M4.93 9.93l1.41 1.41M12 3v6M9 6l3-3 3 3M22 21H2',
  air: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12',
  uv: SUN,
  up: 'M12 20V4M5 11l7-7 7 7',
  down: 'M12 4v16M5 13l7 7 7-7',
  level: 'M4 12h16M14 6l6 6-6 6',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2a15.3 15.3 0 0 1 0 20M12 2a15.3 15.3 0 0 0 0 20',
  menu: 'M4 7h16M4 12h16M4 17h16',
  alert: 'M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01',
  share: 'M12 2v13M16 6l-4-4-4 4M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  out: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  search: 'M21 21l-4.34-4.34M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  locate: 'M2 12h3M19 12h3M12 2v3M12 19v3M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  star: 'M12 2.5l2.95 5.97 6.59.96-4.77 4.65 1.13 6.56L12 17.54l-5.9 3.1 1.13-6.56-4.77-4.65 6.59-.96z',
};
/** Icône décorative : le texte voisin porte toujours l'information. */
export const icon = (name: string | null): Html => new Html(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name ?? ''] ?? ''}"/></svg>`);

/** Gravité d'une situation : rouge, interrompu ou fermé ; orange, sérieux ; jaune, à surveiller ; vert, rien à signaler. */
export type Tone = 'red' | 'orange' | 'yellow' | 'green';
/** Résumé coloré en tête d'une section, visible en faisant défiler. Le texte dit tout : la couleur ne porte rien seule. */
export const verdict = (tone: Tone | null, text: Html | string): Html => html`<p class="verdict${tone && ` ${tone}`}">${tone && icon(tone === 'green' ? 'check' : 'alert')}<span>${text}</span></p>`;

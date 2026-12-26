// Graphiques des prochaines heures, en SVG rendu par le serveur. Décoratifs : la liste des heures porte le même contenu en texte.
import { Html, html } from './html.ts';

export const COLUMN = 56; // px par heure, même valeur que .hours li dans style.css
const HEIGHT = 124;
const [TOP, BOTTOM] = [26, 98]; // zone des courbes
type Values = (number | null)[];
const xAt = (i: number) => i * COLUMN + COLUMN / 2;
const at = (n: number) => Math.round(n * 10) / 10;

/** Courbe douce, sans dépasser les valeurs. Une valeur absente coupe le trait. */
function curve(values: Values, y: (v: number) => number): string {
  let path = '';
  values.forEach((v, i) => {
    if (v === null) return;
    const before = i ? values[i - 1] ?? null : null;
    const x = xAt(i);
    path += before === null ? `M${x} ${at(y(v))}` : `C${x - COLUMN / 2} ${at(y(before))} ${x - COLUMN / 2} ${at(y(v))} ${x} ${at(y(v))}`;
  });
  return path;
}
const canvas = (kind: string, count: number, body: Html) => html`<svg class="chart of-${kind}" width="${count * COLUMN}" height="${HEIGHT}" viewBox="0 0 ${count * COLUMN} ${HEIGHT}" aria-hidden="true">${body}</svg>`;
const label = (i: number, y: number, text: string, kind = '') => html`<text class="${kind}" x="${xAt(i)}" y="${at(y)}">${text}</text>`;

/** Une mesure en trait plein ; une seconde en pointillé (ressenti, rafales), écrite du côté libre. */
export function lines(kind: string, main: Values, second: Values, show: (v: number) => string, floor?: number): Html {
  const all = [...main, ...second].filter((v) => v !== null);
  const low = Math.min(...all, floor ?? Infinity);
  const range = Math.max(Math.max(...all) - low, 6); // une variation de 1 degré ne doit pas ressembler à une falaise
  const y = (v: number) => BOTTOM - ((v - low) / range) * (BOTTOM - TOP);
  const write = (values: Values, others: Values, soft: string) => values.map((v, i) => {
    if (v === null || (soft && v === main[i])) return null;
    const other = others[i] ?? null;
    return label(i, y(v) + (other !== null && (v < other || (v === other && soft)) ? 20 : -9), show(v), soft);
  });
  return canvas(kind, main.length, html`<path class="second" d="${curve(second, y)}"/><path d="${curve(main, y)}"/>${write(second, main, 'soft')}${write(main, second, '')}`);
}

export function bars(kind: string, values: Values, show: (v: number) => string): Html {
  return canvas(kind, values.length, html`${values.map((v, i) => {
    if (v === null) return null;
    const height = Math.max(2, (v / 100) * (BOTTOM + 14 - TOP));
    return html`<rect class="${v < 40 && 'faint'}" x="${xAt(i) - 16}" y="${at(BOTTOM + 14 - height)}" width="32" height="${at(height)}" rx="3"/>${label(i, BOTTOM + 14 - height - 7, show(v))}`;
  })}`);
}

/** Écart du jour, placé dans l'écart de toute la semaine. */
export function span(from: number, to: number, low: number, high: number): Html {
  const scale = 100 / Math.max(high - low, 1);
  const width = Math.max((to - from) * scale, 4);
  const x = Math.min((from - low) * scale, 100 - width);
  return html`<svg class="span" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect class="rail" width="100" height="4"/><rect x="${at(x)}" width="${at(width)}" height="4"/></svg>`;
}

/** Mers et cratères de la face visible, nord en haut : cx, cy, rx, ry. */
const SEAS = [[35, 30, 15, 13], [57, 32, 9, 8], [67, 43, 11, 9], [82, 35, 5, 6.5], [79, 53, 6.5, 9], [68, 58, 5, 5], [22, 46, 11, 18], [40, 67, 11, 8], [26, 68, 6, 6], [47, 49, 7, 4], [50, 15, 19, 2.5]];
const CRATERS = [[46, 84, 2.6], [36, 46, 2], [22, 40, 1.5], [60, 78, 1.8], [54, 70, 1.6], [70, 74, 1.7], [38, 13, 1.5], [73, 22, 1.4]];
/** La lune telle qu'on la voit du Québec : la part éclairée est claire, l'ombre laisse deviner le reste. */
export function moonDisc(age: number): Html {
  const half = Math.abs(Math.cos(age * Math.PI / 180)) * 48;
  const waxing = age < 180;
  const full = age > 90 && age < 270;
  // Le masque dépasse le disque : seule la limite de l'ombre est floue, jamais le bord.
  const lit = `M50 2V-20A70 70 0 0 ${waxing ? 1 : 0} 50 120V98A${at(half)} 48 0 0 ${waxing === full ? 1 : 0} 50 2`;
  return html`<svg class="moon" viewBox="0 0 100 100" aria-hidden="true"><defs>
<radialGradient id="moon-ball"><stop offset=".55" stop-color="#f3efe4"/><stop offset="1" stop-color="#c9c4b7"/></radialGradient>
<filter id="moon-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.8"/></filter>
<clipPath id="moon-edge"><circle cx="50" cy="50" r="48"/></clipPath>
<mask id="moon-lit" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><path d="${lit}" fill="#fff" filter="url(#moon-soft)"/></mask>
<g id="moon-face" clip-path="url(#moon-edge)"><circle cx="50" cy="50" r="48" fill="url(#moon-ball)"/><g fill="#8f8f8d" opacity=".62" filter="url(#moon-soft)">${SEAS.map(([x, y, rx, ry]) => html`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`)}</g><g fill="#fffdf6" opacity=".6">${CRATERS.map(([x, y, r]) => html`<circle cx="${x}" cy="${y}" r="${r}"/>`)}</g></g>
</defs><circle cx="50" cy="50" r="48" fill="#26323d"/><use href="#moon-face" opacity=".13"/><use href="#moon-face" mask="url(#moon-lit)"/></svg>`;
}

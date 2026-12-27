// Pistes ouvertes : lues sur le site des stations qui le permettent, une fois l'heure, le jour, pour tous les visiteurs.
// Vérifié le 26 décembre 2026 pour chacune : robots.txt n'interdit pas la page, et aucun texte trouvé sur le site ne réserve son contenu.
// Écartés pour cette raison : Bromont, Owl's Head, Ski Garceau, Mont Gleason et Mont Sutton. Tremblant bloque la lecture automatique.
import { RUNS_FRESH, isSkiSeason } from './ski.ts';
import type { Runs } from './ski.ts';

const HOUR = 3600;

/** `at` : repère dans la page. Le texte est lu après lui, ou avant si `reach` est négatif. `count` doit nommer les pistes autant que possible. */
interface Spot { mountain: string; at: string | RegExp; reach: number; count: RegExp; names?: string }
const AFTER = /(\d{1,3}) ?\/ ?(\d{1,3})/;
const site = (url: string, mountain: string, at: string | RegExp, reach = 1500, count = AFTER) => ({ url, spots: [{ mountain, at, reach, count }] as Spot[] });
/** Les Sommets : une page pour cinq montagnes. Le nom dans l'image protège contre un changement d'ordre. */
const sommet = (tab: number, mountain: string, names: string): Spot => ({ mountain, at: new RegExp(`conditions-des-pistes/\\?tabBlockId=[\\w-]+&amp;tabId=${tab}"`), reach: -5600, count: /(\d{1,3}) ?\/ ?(\d{1,3}) Pistes ouvertes/, names });
export const SITES: { url: string; spots: Spot[] }[] = [
  { url: 'https://www.sommets.com/fr/meteo-webcams-et-conditions-hiver/', spots: [sommet(0, 'Mont Saint-Sauveur', 'Saint Sauveur'), sommet(2, 'Morin Heights', 'Morin Heights'), sommet(3, 'Mont Olympia', 'Olympia'), sommet(4, 'Mont Gabriel', 'Gabriel'), sommet(5, 'Edelweiss', 'Edelweiss')] },
  site('https://belleneige.com/ski-et-planche/conditions/', 'Belle Neige', 'PISTES OUVERTES'),
  site('https://skilareserve.com/conditions-de-ski/', 'La Réserve', 'Pistes ouvertes : ', 200),
  site('https://campfortune.com/fr/conditions/', 'Camp Fortune', /<strong>\d+<span/, 400, /(\d{1,3}) ?\/ ?(\d{1,3}) pistes ouvertes/),
  site('https://montrigaud.com/conditions/', 'Mont Rigaud', '>PISTES</p>', 6000),
  site('https://montorford.com/fr-ca/hiver/conditions-ski/', 'Mont Orford', '>Pistes</span>', 400),
  site('https://www.valleeduparc.com/conditions', 'Vallée du Parc', 'Pistes jour', 200),
  site('https://www.lemassif.com/fr', 'Le Massif de Charlevoix', 'Pistes ouvertes</div>', 300),
  site('https://montgrandfonds.com/fr/live', 'Mont Grand-Fonds', 'Ski Alpin', 1500, /Pistes \((\d{1,3}) ?\/ ?(\d{1,3})\)/),
  site('https://valinouet.qc.ca/', 'Le Valinouët', 'class="infos-meteo"', 400, /(\d{1,3}) ?\/ ?(\d{1,3}) Pentes ouvertes/),
  site('https://mont-comi.ca/', 'Mont-Comi', 'Pistes ouvertes', 1500, /Jour : (\d{1,3}) ?\/ ?(\d{1,3})/),
  site('https://www.valleebleue.com/', 'Vallée Bleue', /Pistes ouvertes\s*<\/div>/, 300),
  site('https://montcascades.ca/ski/', 'Mont Cascades', /Run\s*<br[^>]*>\s*status/i, 900),
  site('https://www.parcmontbellevue.com/', 'Mont Bellevue', '>Pistes ouvertes<', 2500, /Jour (\d{1,3}) ?\/ ?(\d{1,3})/),
  site('https://www.skirelais.com/', 'Le Relais', 'Pistes de jour</span>', 200),
  site('https://ski.saint-georges.ca/', 'Ski Saint-Georges', 'class="day"', 200),
  site('https://www.montbelu.com/conditions', 'Mont-Bélu', '<strong>Pistes</strong>', 120),
  site('https://montfortin.saguenay.ca/', 'Mont-Fortin', 'Pistes ouvertes</div>', 300, /JOUR (\d{1,3}) ?\/ ?(\d{1,3})/),
  site('https://www.montedouard.com/fr/conditions-de-montagne', 'Mont Édouard', 'Secteur Alpin</strong>', 600, /(\d{1,3}) ?\/ ?(\d{1,3}) pistes ouvertes/),
  site('https://montstmathieu.com/conditions/', 'Mont Saint-Mathieu', '>Pistes</h6>', 900),
  site('https://www.montcastor.ca/', 'Mont-Castor', /icons\/day\.svg"[^>]*>\s*<span>\s*\d/, 300),
  site('https://www.pinrouge.com/conditions', 'Pin Rouge', 'Pistes ouvertes<', 1500),
];

const textOf = (part: string) => part.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg)\b[\s\S]*?(?:<\/\1>|$)/gi, ' ').replace(/^[^<]*>|<[^>]*(?:>|$)/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
/** Null si la page a changé : un compte douteux ne s'affiche pas. */
export function runsIn(body: string, { at, reach, count, names }: Spot): { open: number; total: number } | null {
  const place = typeof at === 'string' ? body.indexOf(at) : body.search(at);
  if (place < 0) return null;
  const part = reach < 0 ? body.slice(Math.max(0, place + reach), place) : body.slice(place + (typeof at === 'string' ? at.length : 0), place + reach);
  if (names && !part.includes(names)) return null;
  const found = textOf(part).match(count);
  const [open, total] = [Number(found?.[1]), Number(found?.[2])];
  return found && total >= 5 && total <= 200 && open <= total ? { open, total } : null;
}

/** De 5 h à 22 h, heure de l'Est : la nuit, les pistes ne changent pas. */
export const isReading = (now: number) => { const hour = new Date((now - 5 * HOUR) * 1000).getUTCHours(); return isSkiSeason(now) && hour >= 5 && hour <= 22; };

/** Chaque site est lu à part : une panne chez l'un ne touche pas les autres. Une page illisible garde l'ancien compte, qui finit par expirer. */
export async function collectRuns(db: D1Database, now: number, read: (url: string) => Promise<string>): Promise<void> {
  if (!isReading(now)) return;
  const lost: string[] = [];
  const found = (await Promise.all(SITES.map(async ({ url, spots }) => {
    const body = await read(url).catch((error: unknown) => { lost.push(`${url} : ${error instanceof Error ? error.message : String(error)}`); return null; });
    return body === null ? [] : spots.flatMap((spot) => { const runs = runsIn(body, spot); if (!runs) lost.push(`${spot.mountain} : compte introuvable`); return runs ? [{ mountain: spot.mountain, ...runs }] : []; });
  }))).flat();
  if (found.length) await db.batch(found.map(({ mountain, open, total }) => db.prepare('INSERT OR REPLACE INTO runs (mountain, open, total, t) VALUES (?, ?, ?, ?)').bind(mountain, open, total, Math.round(now))));
  if (lost.length) console.error(JSON.stringify({ message: 'pistes illisibles', lost }));
}
export async function runsOf(db: D1Database, now: number): Promise<Record<string, Runs>> {
  const { results } = await db.prepare('SELECT mountain, open, total, t FROM runs WHERE t > ?').bind(Math.round(now - RUNS_FRESH)).all<Runs & { mountain: string }>();
  return Object.fromEntries(results.map(({ mountain, open, total, t }) => [mountain, { open, total, t }]));
}

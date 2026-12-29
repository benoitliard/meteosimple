// Météo des montagnes de ski : neige à venir, neige au sol à proximité, température et vent. Les pistes ouvertes
// viennent du site des stations qui le permettent (runs.ts) ; ailleurs, le nom mène au site de la montagne.
// Positions : Wikidata (CC0), Ressources naturelles Canada et OpenStreetMap. Adresses vérifiées le 26 décembre 2026, par le titre de la page : valdirene.com, mont-avalanche.com et montchilly.ca ne mènent plus aux montagnes. Val-Neigette est fermée pour de bon.
import { closest } from './curious.ts';
import type { Ground } from './curious.ts';
import { html, icon, missing } from './html.ts';
import type { Html } from './html.ts';
import { clock } from './lang.ts';
import type { Say } from './lang.ts';
import { distance } from './places.ts';
import type { Point } from './places.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
export const SKI_PATH = '/ski';
export interface Mountain { name: string; region: string; at: Point; url: string | null }
type Row = [name: string, lon: number, lat: number, url: string | null];
const REGIONS: Record<string, Row[]> = {
  Laurentides: [
    ['Tremblant', -74.585, 46.214, 'https://www.tremblant.ca/'], ['Mont Blanc', -74.484, 46.102, 'https://skimontblanc.com/'], ['Belle Neige', -74.215, 45.999, 'https://belleneige.com/'],
    ['Ski Chantecler', -74.173, 45.961, 'https://www.skichantecler.com/'], ['Mont Gabriel', -74.157, 45.919, 'https://www.sommets.com/fr/'], ['Mont Olympia', -74.111, 45.916, 'https://www.sommets.com/fr/'],
    ['Mont Saint-Sauveur', -74.145, 45.877, 'https://www.sommets.com/fr/'], ['Mont Habitant', -74.169, 45.875, 'https://www.monthabitant.com/'], ['Morin Heights', -74.269, 45.9, 'https://www.sommets.com/fr/'], ['Mont Avalanche', -74.35, 45.967, null], ['Vallée Bleue', -74.218, 46.026, 'https://www.valleebleue.com/'],
  ],
  Lanaudière: [['Val Saint-Côme', -73.875, 46.276, 'https://www.valsaintcome.com/'], ['Ski Montcalm', -73.831, 46.041, 'https://skimontcalm.com/'], ['Ski Garceau', -74.213, 46.34, 'https://skigarceau.com/'], ['La Réserve', -74.188, 46.283, 'https://skilareserve.com/']],
  Outaouais: [['Camp Fortune', -75.851, 45.509, 'https://campfortune.com/fr/'], ['Edelweiss', -75.851, 45.646, 'https://www.sommets.com/fr/'], ['Vorlage', -75.934, 45.646, 'https://centrevorlage.ca/'], ['Mont Sainte-Marie', -75.861, 45.928, 'https://montstemarie.com/'], ['Mont Cascades', -75.845, 45.589, 'https://montcascades.ca/ski/'], ['Mont Chilly', -76.746, 45.915, null]],
  'Montérégie': [['Ski Saint-Bruno', -73.31, 45.555, 'https://skisaintbruno.ca/'], ['Mont Rigaud', -74.335, 45.463, 'https://montrigaud.com/']],
  'Cantons-de-l’Est': [['Bromont', -72.637, 45.301, 'https://www.bromontmontagne.com/'], ['Mont Sutton', -72.558, 45.104, 'https://montsutton.com/'], ['Mont Orford', -72.242, 45.312, 'https://montorford.com/fr-ca/accueil'], ['Owl’s Head', -72.298, 45.062, 'https://owlshead.com/'], ['Mont Bellevue', -71.912, 45.383, 'https://www.parcmontbellevue.com/']],
  'Mauricie et Centre-du-Québec': [['Vallée du Parc', -72.797, 46.615, 'https://www.valleeduparc.com/'], ['Mont Gleason', -71.951, 45.927, 'https://www.montgleason.ca/'], ['Ski La Tuque', -72.77, 47.433, null], ['Mont Apic', -71.668, 46.227, 'https://www.montapic.com/hiver']],
  'Québec et Charlevoix': [
    ['Stoneham', -71.388, 47.03, 'https://ski-stoneham.com/'], ['Le Relais', -71.298, 46.937, 'https://www.skirelais.com/'], ['Mont-Sainte-Anne', -70.908, 47.074, 'https://mont-sainte-anne.com/'],
    ['Le Massif de Charlevoix', -70.61, 47.28, 'https://www.lemassif.com/fr'], ['Mont Grand-Fonds', -70.103, 47.771, 'https://montgrandfonds.com/fr/'], ['Ski Saint-Raymond', -71.808, 46.912, 'https://villesaintraymond.com/ski-saint-raymond'],
  ],
  'Chaudière-Appalaches': [['Massif du Sud', -70.485, 46.614, 'https://massifdusud.com/'], ['Mont Orignal', -70.587, 46.412, 'https://www.montorignal.com/'], ['Ski Saint-Georges', -70.666, 46.14, 'https://ski.saint-georges.ca/'], ['Mont Adstock', -71.205, 46.03, null], ['Club Ski Beauce', -70.931, 46.37, 'https://www.clubskibeauce.com/']],
  'Saguenay–Lac-Saint-Jean': [['Le Valinouët', -70.893, 48.653, 'https://valinouet.qc.ca/'], ['Mont Édouard', -70.283, 48.152, 'https://www.montedouard.com/'], ['Mont Lac-Vert', -71.608, 48.351, 'https://www.montlacvert.com/fr/'], ['Mont-Bélu', -70.834, 48.321, 'https://www.montbelu.com/'], ['Mont-Fortin', -71.224, 48.436, 'https://montfortin.saguenay.ca/'], ['Mont Villa Saguenay', -71.632, 48.547, null], ['Do-Mi-Ski', -72.237, 48.893, 'https://www.domiski.com/'], ['Tobo-Ski', -72.503, 48.591, 'https://www.toboski.ca/']],
  'Bas-Saint-Laurent et Gaspésie': [['Mont-Comi', -68.211, 48.466, 'https://mont-comi.ca/'], ['Val-d’Irène', -67.583, 48.478, null], ['Pin Rouge', -65.682, 48.305, 'https://www.pinrouge.com/'], ['Mont Béchervaise', -64.551, 48.853, 'https://montbechervaise.ca/'], ['Mont Saint-Mathieu', -69.004, 48.152, 'https://montstmathieu.com/'], ['Mont Biencourt', -68.57, 47.993, 'https://montbiencourt.com/'], ['Mont-Castor', -67.55, 48.767, 'https://www.montcastor.ca/'], ['Mont Miller', -65.485, 48.963, 'https://chic-chac.com/ski-et-snowboard/station-de-ski-mont-miller/'], ['Centre de plein air Haute-Gaspésie', -66.523, 49.095, 'https://sadm-loisirs-culture-sports.ca/activites/centre-de-plein-air-hg/']],
  'Côte-Nord': [['Mont Ti-Basse', -68.171, 49.289, 'https://www.monttibasse.com/'], ['Gallix', -66.69, 50.19, 'http://www.skigallix.com/']],
  'Abitibi-Témiscamingue': [['Mont Vidéo', -77.779, 48.414, 'https://montvideo.ca/'], ['Mont Kanasuta', -79.399, 48.186, 'https://kanasuta.com/'], ['Pente de ski de Val-d’Or', -77.808, 48.085, 'https://www.tourismevaldor.com/activite/pente/']],
  'Nord-du-Québec': [['Mont Chalco', -74.303, 49.912, 'https://montchalco.ca/']],
};
export const MOUNTAINS: Mountain[] = Object.entries(REGIONS).flatMap(([region, rows]) => rows.map(([name, lon, lat, url]) => ({ name, region, at: [lon, lat] as Point, url })));

const NEAR = 120; // km
/** Montagnes les plus proches d'un lieu. */
export const mountainsNear = (at: Point, most = 4) => MOUNTAINS.map((one, i) => ({ i, away: distance(at, one.at) })).filter(({ away }) => away <= NEAR).sort((a, b) => a.away - b.away).slice(0, most);
/** De la mi-novembre à la fin d'avril. */
export function isSkiSeason(now: number): boolean {
  const [month, day] = new Date((now - 5 * HOUR) * 1000).toISOString().slice(5, 10).split('-').map(Number) as [number, number];
  return month <= 4 || month === 12 || (month === 11 && day >= 15);
}

/** L'heure à montrer : 13 h (18 h, temps universel), aujourd'hui, puis demain dès 16 h. */
export const skiHour = (now: number) => Math.ceil((now - 21 * HOUR) / DAY) * DAY + 18 * HOUR;
/** Les totaux de neige à lire : le plus près de 3 jours et de 7 jours, si la prévision va jusque-là. */
export function skiSteps(steps: number[], now: number): { soon: number | null; later: number | null } {
  const near = (wanted: number) => steps.reduce<number | null>((best, t) => (best === null || Math.abs(t - wanted) < Math.abs(best - wanted) ? t : best), null);
  const [soon, later] = [near(now + 3 * DAY), near(now + 7 * DAY)];
  return { soon: soon !== null && soon > now + 2.4 * DAY ? soon : null, later: later !== null && later > now + 6 * DAY ? later : null };
}

/** Selon la station : pistes ouvertes, heure de la lecture, neige des 24 dernières heures (cm) et couverture. */
export interface Runs { open: number; total: number; t: number; snow?: number | null; cover?: string | null }
/** Mot de la station -> notre texte. Un mot inconnu ne s'affiche pas. */
export const COVERS: Record<string, string> = { complète: 'couverture complète', excellente: 'couverture excellente', 'très bonne': 'très bonne couverture', bonne: 'bonne couverture', moyenne: 'couverture moyenne', partielle: 'couverture partielle', limitée: 'couverture limitée', faible: 'faible couverture' };
export const RUNS_FRESH = 12 * HOUR; // plus vieux, le compte ne vaut plus rien
/** Une valeur par montagne, dans l'ordre de MOUNTAINS. Null : la source ne répond pas. */
export interface Ski { t: number; temps: number[] | null; winds: number[] | null; soon: number | null; later: number | null; snowSoon: number[] | null; snowLater: number[] | null; ground: Ground[] | null; runs?: Record<string, Runs> }

const GROUND_NEAR = 30; // km
const cm = (say: Say, v: number) => (v < 0.5 ? say('0 cm') : v < 1 ? say('moins de 1 cm') : say('{v} cm', { v: say.number(v) }));
/** Les textes d'une montagne, les mêmes en liste et sur la carte. */
function textsOf(say: Say, known: Ski, i: number, now: number) {
  const [temp, wind, soon, later] = [known.temps?.[i] ?? null, known.winds?.[i] ?? null, known.snowSoon?.[i] ?? null, known.snowLater?.[i] ?? null];
  const ground = closest(known.ground ?? [], (MOUNTAINS[i] as Mountain).at, GROUND_NEAR);
  const weather = [temp !== null && say.degrees(temp), wind !== null && (wind < 5 ? say('vent faible') : say('vent {v} km/h', { v: say.number(wind) }))].filter(Boolean).join(say(', '));
  const snow = [soon !== null && say('{v} d’ici 3 jours', { v: cm(say, soon) }), later !== null && say('{v} d’ici 7 jours', { v: cm(say, later) })].filter(Boolean).join(say(', '));
  const last = known.runs?.[(MOUNTAINS[i] as Mountain).name];
  const runs = last && now - last.t < RUNS_FRESH ? last : null;
  const cover = COVERS[runs?.cover ?? ''];
  const state = [runs?.snow != null && say('{v} de neige en 24 h', { v: cm(say, runs.snow) }), cover && say(cover)].filter(Boolean).join(say(', '));
  return {
    state: state && say('Selon la station : {state}', { state }),
    runs: runs ? say('Pistes ouvertes : {open} sur {total}, lu {when}', { open: say.number(runs.open), total: say.number(runs.total), when: clock(say, 'America/Toronto', now).when(runs.t) }) : null,
    weather: weather || say('Météo inconnue'),
    snow: snow ? say('Neige à venir : {snow}', { snow }) : say('Neige à venir inconnue'),
    ground: ground && say('Neige au sol : {v}, mesurée à {km} km', { v: say('{v} cm', { v: say.number(ground.cm) }), km: say.number(ground.away) }),
  };
}
function mountainRow(say: Say, known: Ski, i: number, away: number | null, now: number): Html {
  const { name, url } = MOUNTAINS[i] as Mountain;
  const { weather, snow, ground, runs, state } = textsOf(say, known, i, now);
  return html`<li><div class="hill"><strong>${url ? html`<a class="out" href="${url}" rel="noopener"><bdi lang="fr">${name}</bdi>${icon('out')}</a>` : html`<bdi lang="fr">${name}</bdi>`}</strong>${away !== null && html` <span class="soft">${say('à {km} km', { km: say.number(away) })}</span>`}<b>${weather}</b></div>
<p>${snow}</p>
${runs && html`<p>${runs}</p>`}
${state && html`<p>${state}</p>`}
${ground && html`<p class="soft">${ground}</p>`}</li>`;
}
/** Repères de la carte, lus par public/map.js. La boîte sépare la neige tombée, selon la station, de la neige prévue. */
export function skiMarks(say: Say, known: Ski, now: number) {
  const short = (v: number | null | undefined) => (v == null ? '–' : say('{v} cm', { v: say.number(v) }));
  return {
    days: known.snowLater ? 7 : known.snowSoon ? 3 : null, when: hourText(say, known, now),
    marks: { type: 'FeatureCollection', features: MOUNTAINS.map(({ name, at, url }, i) => {
      const { weather, snow, ground, runs, state } = textsOf(say, known, i, now);
      const last = known.runs?.[name];
      const rows = [[say('Dern. 24 h'), short(last && now - last.t < RUNS_FRESH ? last.snow : null)], [say('D’ici 3 jours'), short(known.snowSoon?.[i])], [say('D’ici 7 jours'), short(known.snowLater?.[i])]];
      return { type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { kind: 'hill', key: `s${i}`, lon: at[0], lat: at[1], rows, head: name, headOf: 'fr', label: weather, text: snow, ...(runs && { runs }), ...(state && { slopes: state }), ...(ground && { more: ground }), ...(url && { url }) } };
    }) },
  };
}
const hourText = (say: Say, known: Ski, now: number) => { const time = clock(say, 'America/Toronto', now); return `${say('Température et vent prévus {when}.', { when: time.soon(known.t) })} ${say('Le sommet est souvent plus froid et plus venteux.')}`; };
const OPEN = 'Nous prenons les pistes ouvertes, la neige tombée et la couverture sur le site des stations qui permettent la lecture automatique. Pour les autres, et pour les remontées, le nom mène au site de la montagne.';

/** Fragment d'une page de lieu, lu par public/app.js. */
export const skiBlock = (say: Say, at: Point, known: Ski, now: number): Html => html`<ul>${mountainsNear(at).map(({ i, away }) => mountainRow(say, known, i, away, now))}</ul>
<p class="soft">${hourText(say, known, now)} ${say(OPEN)}</p>
<p><a class="more" href="${say.base}${SKI_PATH}">${say('Toutes les montagnes de ski')}</a></p>`;

/** Contenu de la page /ski : les plus enneigées d'abord, puis chaque région. */
export function skiList(say: Say, known: Ski | null, now: number): Html {
  if (!known) return html`<section class="panel">${missing(say('La météo des montagnes est indisponible pour le moment.'))}</section>`;
  const best = (known.snowLater ?? known.snowSoon ?? []).map((v, i) => ({ v, name: (MOUNTAINS[i] as Mountain).name })).filter(({ v }) => v >= 1).sort((a, b) => b.v - a.v).slice(0, 5);
  return html`<section class="panel"><h2>${say(known.snowLater ? 'Le plus de neige d’ici 7 jours' : 'Le plus de neige d’ici 3 jours')}</h2>
${best.length ? html`<ul class="facts">${best.map(({ name, v }) => html`<li><bdi lang="fr">${name}</bdi> <b>${cm(say, v)}</b></li>`)}</ul>` : missing(say(known.snowLater || known.snowSoon ? 'Presque pas de neige prévue sur les montagnes.' : 'La prévision de la neige est indisponible pour le moment.'))}
<p class="soft">${hourText(say, known, now)} ${say(OPEN)}</p></section>
${Object.keys(REGIONS).map((region) => html`<section class="ski panel"><h2><bdi lang="fr">${region}</bdi></h2><ul>${MOUNTAINS.map((one, i) => one.region === region && mountainRow(say, known, i, null, now))}</ul></section>`)}`;
}

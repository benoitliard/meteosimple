// Pages rendues par le Worker : la météo est lisible dès la première réponse, même sans JavaScript.
import { hasAvalanches } from './avalanche.ts';
import { hasTransit } from './transit.ts';
import { bars, lines, moonDisc, pours as drawPours, span } from './chart.ts';
import { Html, html, icon, facts, missing, verdict } from './html.ts';
import type { Tone } from './html.ts';
import { moonAt, moonEvents, nextFull, nextNew } from './moon.ts';
import { LANGS } from '../public/words.js';
import type { Lang } from '../public/words.js';
import { DRAFTS, momentWords } from '../public/drafts.js';
import { SAY, TRIES, clock } from './lang.ts';
import type { Clock, Say } from './lang.ts';
import { distance, placeOf, slugs, zoneOf, fullName, nearby } from './places.ts';
import type { Observed } from './observed.ts';
import type { Place } from './places.ts';
import { NEAR, isGood, surfaceOf } from './roads.ts';
import type { RoadEvent, Roads, Segment, Work } from './roads.ts';
import type { Copy } from './source.ts';
import { airRisk, iqaLevel, alertsAt, currentAt, isRecent, outlook } from './weather.ts';
import type { Quality, Alert, City, Hour, Part } from './weather.ts';
import { BUOYS_PAGE, BUOY_FRESH } from './sea.ts';
import type { Buoy } from './sea.ts';
import { summed } from './fortnight.ts';
import { guessesOf } from './snow.ts';
import type { Falls } from './snow.ts';
import { pourAt } from './hourly.ts';
import type { Pour, Pours } from './hourly.ts';
import { hasMaples, tooCold } from '../public/sap.js';
import { isRinkSeason } from './rink.ts';
import { isSpring } from '../public/spring.js';
import { SKI_PATH, isSkiSeason, mountainsNear, skiList } from './ski.ts';
import type { Ski } from './ski.ts';
import { INLAND, NEAR_WATER, NO_TIDE, PORTS, RIVER, zonesOf } from './water.ts';
import type { Station, Turn, Zone, Surge } from './water.ts';

export const SITE = 'Météo simple';
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const link = (href: string, text: string) => html`<a href="${href}" rel="noopener">${text}</a>`;

/** Nouveau message sur GitHub, déjà commencé. Il dit la page et la langue, rien d'autre. */
const reportUrl = (say: Say, path: string, title = '') => `https://github.com/benoitliard/meteosimple/issues/new?${new URLSearchParams({ title, body: `Page : ${say.base}${path}\nLangue : ${say.tag}\n\n` })}`;
const NAMES: Record<Lang, string> = { fr: 'Français', en: 'English', es: 'Español', ar: 'العربية' };
/** Adresse d'une page dans une langue. L'accueil anglais est « /en », sans barre à la fin. */
const urlIn = (say: Say, path: string) => (path === '/' ? say.base || '/' : `${say.base}${path}`);

const RIVER_PATH = '/fleuve';
export const HELPERS_PATH = '/assistants';
export const INSTALL_PATH = '/installer'; // adresse à envoyer à quelqu'un
/** Page de dons. Sans adresse, le site ne montre rien. */
const SUPPORT: string | null = null;
type Anchor = [id: string, title: string];
/** Groupe du menu : [titre, sections]. */
type Group = [title: string, anchors: Anchor[]];
/** En tête d'un essai : ce qu'il vaut, tous ses mots, et où les corriger. */
function draftBlock(say: Say, path: string): Html {
  const { french, hello, from, words, more } = DRAFTS[say.draft!];
  return html`<aside class="try"><div class="panel"><p>${hello && html`<strong lang="${say.draft}">${hello} !</strong> `}<strong>Essai en ${french.toLowerCase()}, à corriger.</strong> Quelques mots seulement sont traduits. Personne qui parle la langue ne les a encore relus. Les avis officiels restent en français.</p>
<p>${link(reportUrl(say, path, `${french} : mot à corriger`), 'Corriger ou proposer un mot sur GitHub')}</p>
<details><summary>Les mots de cet essai</summary><dl>${Object.entries({ ...words, ...more }).map(([text, word]) => html`<div><dt>${text.toLowerCase()}</dt><dd lang="${say.draft}">${word}</dd></div>`)}</dl><p class="soft small">Sources : ${from}.${say.draft === 'iu' && ' Les jours suivent l’usage de la baie d’Hudson : ceux de l’Ungava diffèrent. Quelques mots viennent du Nunavut et peuvent différer au Nunavik.'}</p></details></div></aside>`;
}

interface Page { title: string; description: string; path: string; origin: string; body: Html; data?: object; index?: boolean; query?: string; parts?: Group[]; town?: boolean }
/** Étapes d'installation : les mêmes dans le menu et dans la page à envoyer. */
const IPHONE = (say: Say) => html`<ol><li>${say('Ouvre cette page dans Safari.')}</li><li>${say('Touche Partager. Sur un iPhone récent, ce bouton peut être dans le menu ⋯.')}</li><li>${say('Fais défiler la liste, choisis « Sur l’écran d’accueil », puis « Ajouter ».')}</li></ol>`;
const ANDROID = (say: Say) => html`<ol><li>${say('Ouvre cette page dans Chrome.')}</li><li>${say('Touche le menu ⋮, en haut à droite.')}</li><li>${say('Choisis « Ajouter à l’écran d’accueil », puis « Installer ».')}</li></ol>`;
function layout(say: Say, { title, description, path, origin, body, data, index = true, query = '', parts = [], town = false }: Page): string {
  // Le menu est le même partout. Sur la page d'un lieu, il ne mène qu'aux sections présentes ; à l'accueil, le lieu peut changer : public/app.js refait ce tri.
  // Ailleurs, il ramène à l'accueil, ou au dernier lieu vu (public/app.js). La marée attend de savoir si ce lieu en a une.
  const today = new Date();
  const absent = town ? [] : ['maree', ...(isSpring(today) ? [] : ['printemps']), ...(isSkiSeason(today.getTime() / 1000) ? [] : ['ski']), ...(isRinkSeason(today.getTime() / 1000) ? [] : ['patinoire'])];
  const sections = ([title, anchors]: Group, away: boolean) => ({ title, links: anchors.map(([id, name]) => ({ id, name, away, here: away ? !absent.includes(id) : body.text.includes(` id="${id}"`) })).filter(({ here }) => here || away || path === '/') });
  const shown = [...parts.map((group) => sections(group, false)), ...PARTS(say).map((group) => sections(group, !town))].filter(({ links }) => links.length > 0);
  const page = (to: string, name: string) => html`<li><a href="${urlIn(say, to)}"${index && to === path && html` aria-current="page"`}>${name}</a></li>`;
  return html`<!DOCTYPE html>
<html lang="${say.lang === 'ar' ? 'ar' : say.locale}"${say.lang === 'ar' && html` dir="rtl"`}${say.draft && html` data-draft="${say.draft}"`}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
${index && !say.draft ? html`<link rel="canonical" href="${origin}${urlIn(say, path)}">
${LANGS.map((lang) => html`<link rel="alternate" hreflang="${lang}" href="${origin}${urlIn(SAY[lang], path)}">
`)}<link rel="alternate" hreflang="x-default" href="${origin}${path}">` : html`<meta name="robots" content="noindex">`}
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE}">
<meta property="og:url" content="${origin}${urlIn(say, path)}">
<meta property="og:image" content="${origin}/partage.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${data && facts(data)}
<meta name="theme-color" content="#edf1f4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0b1116" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-180.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/barlow-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/barlow-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<script type="module" src="/app.js"></script>
</head>
<body>
<header class="top"><a class="brand" href="${urlIn(say, '/')}">${SITE}</a><button class="burger" type="button" popovertarget="menu" aria-label="${say('Menu')}, ${say('Langue')}">${icon('menu')}</button></header>
<nav id="menu" class="drop" popover aria-label="${say('Menu')}">
<div class="tongue">${icon('globe')}<ul class="langs" aria-label="${say('Langue')}">${LANGS.map((lang) => html`<li><a data-lang="${lang}" href="${urlIn(SAY[lang], path)}${query}" lang="${lang}" hreflang="${lang}"${lang === say.tag && html` aria-current="true"`}>${NAMES[lang]}</a></li>`)}</ul></div>
<details class="fold"${say.draft && ' open'}><summary>${say('Langues autochtones')}</summary>
<ul class="langs">${Object.values(TRIES).map((to) => html`<li><a data-lang="${to.tag}" href="${urlIn(to, path)}${query}" hreflang="${to.tag}"${to === say && html` aria-current="true"`}><span><span lang="${to.tag}">${DRAFTS[to.draft!].name}</span><small>${say('{name}, essai', { name: DRAFTS[to.draft!].french })}</small></span>${to === say && icon('check')}</a></li>`)}
<li><a class="soft" href="${reportUrl(say, path, 'Cri, innu ou autre langue : ')}" rel="noopener">${say('Aider pour le cri, l’innu ou une autre langue')}</a></li></ul>
</details>
<button id="share" type="button" hidden>${icon('share')}<span role="status">${say('Partager')}</span></button>
<ul class="first">${page('/', say('Accueil'))}${page(RIVER_PATH, say('Saint-Laurent'))}${(path === SKI_PATH || isSkiSeason(Date.now() / 1000)) && page(SKI_PATH, say('Montagnes'))}</ul>
${shown.map(({ title, links }) => html`<div class="group"><h2>${title}</h2><ul class="pair" aria-label="${title}">${links.map(({ id, name, here, away }) => html`<li${!here && ' hidden'}><a${away && html` data-part="${id}"`} href="${away && urlIn(say, '/')}#${id}">${name}</a></li>`)}</ul></div>
`)}<div class="group"><h2>${SITE}</h2>
<ul class="pair" aria-label="${SITE}">${page(HELPERS_PATH, say('Assistants (MCP)'))}${SUPPORT && html`<li><a href="#soutien">${say('Soutenir')}</a></li>`}<li><a href="${reportUrl(say, path)}" rel="noopener">${say('Idée ou erreur')}</a></li><li><a href="#sources">${say('Sources, vie privée')}</a></li></ul>
<details class="install fold"><summary>${say('Installer l’app')}</summary>
<details>
  <summary>${say('Sur iPhone ou iPad')}</summary>
  ${IPHONE(say)}
</details>
<details>
  <summary>${say('Sur Android')}</summary>
  ${ANDROID(say)}
</details>
<a href="${say.base}${INSTALL_PATH}">${say('Page à envoyer à quelqu’un')}</a>
</details></div>
</nav>
${say.draft && draftBlock(say, path)}
${body}
${SUPPORT && supportBlock(say, SUPPORT)}
<footer id="sources">
<p>${say.rich('Une erreur, une idée ? {link}. Il faut un compte GitHub, et le message est public.', { link: link(reportUrl(say, path), say('Écris-la sur GitHub')) })}</p>
<p>${say.rich('Données : {canada}. Noms de lieux : Ressources naturelles Canada, {open}. Routes : ministère des Transports et de la Mobilité durable du Québec, données simplifiées, {cc}. Cours d’eau : {vigilance}, ministère de la Sécurité publique du Québec, données simplifiées, licence CC-BY 4.0. Fond de carte : Natural Earth ; rivage adapté de Statistique Canada, Limites des provinces, 2021, sans approbation de sa part.', {
    canada: link(`https://eccc-msc.github.io/open-data/${say.official}/licence/`, say('Environnement et Changement climatique Canada')),
    open: link(say.official === 'fr' ? 'https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada' : 'https://open.canada.ca/en/open-government-licence-canada', say('licence du gouvernement ouvert')),
    cc: link(`https://creativecommons.org/licenses/by/4.0/deed.${say.lang}`, say('licence CC-BY 4.0')),
    vigilance: link('https://www.donneesquebec.ca/recherche/dataset/station-et-bassin-debit-niveau-grand-public', 'Vigilance'),
  })} ${say('Interdictions liées aux feux de forêt : ministère de la Sécurité publique du Québec, tracés simplifiés, licence CC-BY 4.0.')} ${say('Prix de l’essence : Régie de l’énergie, et bornes de recharge : Circuit électrique, données simplifiées, licence CC-BY 4.0. Indice Kp des aurores : NOAA, domaine public.')} ${say('Qualité de l’air hors de Montréal, Québec et Gatineau : ministère de l’Environnement du Québec, données simplifiées, licence CC-BY 4.0.')} ${say('Pannes d’électricité : Hydro-Québec, données simplifiées, licence CC BY-NC 4.0.')} ${say('État du métro : Société de transport de Montréal (STM), données simplifiées. État du REM : Réseau express métropolitain. Licence CC-BY 4.0.')} ${say('Danger d’avalanche : Avalanche Québec et Avalanche Canada (avalanche.ca), cotes seulement.')} ${say('Séismes : Séismes Canada, Ressources naturelles Canada, données simplifiées, licence du gouvernement ouvert – Canada.')} ${say('Observations d’oiseaux : eBird, publié par GBIF, données simplifiées, licence CC-BY 4.0.')} ${say('Signes du printemps : iNaturalist, publié par GBIF, données simplifiées, licence CC BY-NC 4.0.')} ${say('Noirceur du ciel : lumières du satellite VIIRS (Earth Observation Group, préparées par T. Hengl) et modèle de T. Hotham, données simplifiées, licence CC-BY 4.0.')} ${say('Profondeur du fleuve : grille GEBCO 2026, domaine public, données simplifiées.')}</p>
${say.lang !== 'fr' && html`<p>${say('Environnement Canada publie en français et en anglais. Québec 511 et Vigilance publient certains textes en français seulement. Ces textes officiels ne sont pas traduits ici.')}</p>`}
<p>${say('Aucun compte, aucun témoin. L’accueil estime ta ville selon ta connexion Internet. Ta position exacte ne quitte pas ton appareil. Tes lieux, ta langue et ta dernière ville y sont gardés : le serveur reçoit seulement le nom des lieux, pour lire leur météo. La vidéo d’une caméra vient directement de Québec 511, et la liste des séismes de Séismes Canada, seulement si tu les ouvres : ils voient alors ton adresse IP.')} ${say('Sur la page du fleuve, la liste des bouées vient directement de l’Observatoire global du Saint-Laurent, quand tu descends jusqu’à elle : il voit alors ton adresse IP.')} ${say('Cloudflare, qui héberge le site, compte les pages vues et leur vitesse avec un petit script : sans témoin, et sans garder ton adresse IP.')}</p>
</footer>
</body>
</html>`.text;
}

export const supportBlock = (say: Say, url: string) => html`<aside id="soutien"><p><strong>${say('Ce site est gratuit, sans pub envahissante.')}</strong> ${say('Les serveurs coûtent quelques dollars par mois. Si le site te sert, tu peux aider à payer la facture. Tu donnes ce que tu veux.')}</p>
<p><a class="give" href="${url}" rel="noopener">${say('Aider à payer les serveurs')}</a></p>
<p class="soft">${say('Ce n’est pas un organisme de charité : il n’y a pas de reçu d’impôt.')}</p></aside>`;

const search = (say: Say, value = '') => html`<form class="search" action="${say.base}/recherche" role="search">
<label class="sr" for="q">${say('Ville ou village')}</label>
<div class="field">${icon('search')}<input id="q" name="q" type="search" value="${value}" placeholder="${say('Ville ou village')}" autocomplete="off" autocapitalize="words" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="results" aria-autocomplete="list" required>
<button id="locate" type="button" hidden>${icon('locate')}<span>${say('Ma position')}</span></button></div>
<ul id="results" role="listbox" aria-label="${say('Lieux trouvés')}" hidden></ul>
<p id="search-state" class="soft" role="status"></p>
</form>`;

/** Nom officiel d'un avis. S'il manque, l'avis est montré quand même. */
export const alertName = (say: Say, { name }: Alert) => (name ? say.quote(capital(name)) : say('Avis officiel'));

export interface Brief { slug: string; name: string; temp: number | null; sky: string | null; condition: string | null; alert: Html | string | null }

/** Une ligne de la liste. public/app.js reçoit ce même fragment pour les favoris. */
export const briefRow = (say: Say, { slug, name, temp, sky, condition, alert }: Brief) => html`<li><a data-slug="${slug}" href="${say.base}/${slug}">${icon(sky)}<span class="name">${name}${alert !== null && html`<span class="flag">${alert}</span>`}</span><span class="soft">${condition && say.label(condition)}</span><b>${say.degrees(temp)}</b></a></li>`;

const failing = (say: Say, city: Copy<City> | null, time: Clock) => city?.failing && html`<p class="warn">${say('Environnement Canada ne répond pas. Dernière lecture {when}.', { when: time.when(city.at) })}</p>`;
const noTemperature = (say: Say) => html`<p class="blind">${say('Température indisponible pour le moment.')}</p>`;

/** Météo du lieu du visiteur, à l'accueil. public/app.js reçoit ce même fragment pour la position de l'appareil. */
export function hereBlock(say: Say, place: Place, city: Copy<City> | null, alerts: Copy<Alert[]> | null, now: number, quality: Quality | null = null, roads: Roads | null = null, water: Water | null = null, observed: Observed | null = null, falls: Falls | null = null, pours: Pours | null = null): Html {
  const time = clock(say, zoneOf(place.at), now);
  return html`<div class="whole"><div class="intro"><h2><a href="${say.base}/${place.slug}">${place.name}</a></h2>
<p class="soft"><span id="here-how">${say('Endroit estimé selon ta connexion Internet.')}</span> <button id="here-exact" type="button" hidden>${say('Utiliser ma position')}</button></p></div>
${alertBlock(say, place, alerts, now, time)}</div>
${sides(say, place, city, now, time, quality, roads, water, observed, falls, pours)}`;
}

const PARTS = (say: Say): Group[] => [[say('Prévisions'), [['heures', say('Heures')], ['jours', say('7 jours')], ['quatorze', say('14 jours')], ['derniers', say('Derniers jours')]]], [say('Dehors'), [['carte', say('Carte')], ['ski', say('Ski')], ['avalanches', say('Avalanches')], ['pannes', say('Pannes')], ['metro', say('Métro et REM')], ['routes', say('Routes')], ['maree', say('Marée')], ['eau', say('Rivières')], ['patinoire', say('Patinoire')]]], [say('Ciel et nature'), [['soir', say('Ce soir')], ['coulee', say('Érables')], ['printemps', say('Printemps')], ['curieux', say('Curiosités')]]]];
/** Une donnée imprévue fait échouer sa section, jamais la page. `instead` : ce que la page dit à la place. */
export function safe<T>(draw: () => T, instead: () => T): T {
  try { return draw(); } catch (error) {
    console.error(JSON.stringify({ message: 'section en échec', error: String(error) }));
    return instead();
  }
}
const broken = (say: Say, id: string, title: string) => html`<section id="${id}" class="panel"><h2>${title}</h2>${missing(say('Cette section est indisponible pour le moment.'))}</section>`;
/** Les sections d'un lieu, les mêmes à l'accueil et sur sa page. Du plus utile au moins utile. Deux colonnes sur grand écran, équilibrées par share() dans public/app.js ; au téléphone, public/style.css les met dans l'ordre d'intérêt. */
function sides(say: Say, place: Place, city: Copy<City> | null, now: number, time: Clock, quality: Quality | null, roads: Roads | null, water: Water | null, observed: Observed | null, falls: Falls | null, pours: Pours | null): Html {
  const today = () => {
    const current = city && currentAt(city.data, place.at, now);
    return city && current ? nowBlock(say, place, city.data, current, now, time, quality, observed) : noTemperature(say);
  };
  return html`<div class="side">${safe(today, () => noTemperature(say))}
${failing(say, city, time)}
${safe(() => forecast(say, place, city, now, time, falls, pours), () => forecast(say, place, null, now, time, null, null))}
<section id="quatorze" class="hourly panel"><h2>${say('Tendance sur 14 jours')}</h2><div id="fortnight" data-slug="${place.slug}"><p class="soft">${say('Lecture de la tendance…')}</p></div></section>
<section id="soir" class="panel"><h2>${say('Ciel ce soir')}</h2><div id="night" class="later" data-slug="${place.slug}"><p class="soft">${say('Calcul du ciel de cette nuit…')}</p></div></section>
${hasMaples(place.at) && !safe(() => city !== null && isRecent(city.data, now) && tooCold(city.data.days), () => false) && html`<section id="coulee" class="panel"><h2>${say('Coulée des érables')}</h2><div id="sap" class="later" data-slug="${place.slug}"><p class="soft">${say('Lecture de la prévision…')}</p></div></section>`}
${isSpring(new Date(now * 1000)) && html`<section id="printemps" class="panel"><h2>${say('Signes du printemps')}</h2><div id="signs" class="later" data-lon="${place.at[0]}" data-lat="${place.at[1]}"><p class="soft">${say('Lecture des observations…')}</p></div></section>`}
<section id="derniers" class="panel"><h2>${say('Derniers jours')}</h2><div id="past" class="later" data-slug="${place.slug}"><p class="soft">${say('Lecture des mesures…')}</p></div></section>
<section id="curieux" class="panel"><h2>${say('Pour les curieux')}</h2><div id="curious" class="later" data-slug="${place.slug}"><p class="soft">${say('Lecture des records et des modèles…')}</p></div></section>
${isRinkSeason(now) && html`<section id="patinoire" class="panel"><h2>${say('Arroser la patinoire')}</h2><div id="rink" class="later" data-slug="${place.slug}"><p class="soft">${say('Lecture de la prévision…')}</p></div></section>`}</div>
<div class="side">${mapBlock(say, place)}
<section id="pannes" class="outages panel"><h2>${say('Pannes d’électricité')}</h2><div id="outages" data-slug="${place.slug}"><p class="soft">${say('Lecture des pannes…')}</p></div></section>
${hasTransit(place.at) && html`<section id="metro" class="outages panel"><h2>${say('Métro et REM')}</h2><div id="transit" data-slug="${place.slug}"><p class="soft">${say('Lecture de l’état du métro et du REM…')}</p></div></section>`}
${roads && safe(() => roadsBlock(say, roads, now, time), () => broken(say, 'routes', say('Routes')))}
${water && safe(() => waterBlock(say, water, time), () => broken(say, 'eau', say('Cours d’eau')))}
${isSkiSeason(now) && mountainsNear(place.at).length > 0 && html`<section id="ski" class="ski panel"><h2>${say('Ski')}</h2><div id="slopes" data-slug="${place.slug}"><p class="soft">${say('Lecture de la météo des montagnes…')}</p></div></section>`}
${hasAvalanches(place.at, now) && html`<section id="avalanches" class="outages panel"><h2>${say('Avalanches : Chic-Chocs')}</h2><div id="slides" data-slug="${place.slug}"><p class="soft">${say('Lecture du bulletin d’avalanche…')}</p></div></section>`}
<nav id="autour" class="panel" aria-labelledby="alentours"><h2 id="alentours">${say('Aux alentours')}</h2><ul class="cities plain">${nearby(place, 6).map(({ slug, name: town, away }) => html`<li><a href="${say.base}/${slug}"><span>${town}</span><span class="soft">${say('{v} km', { v: say.number(Math.max(1, away)) })}</span></a></li>`)}</ul></nav></div>`;
}

/** La carte se remplit dans le navigateur, quand elle approche de l'écran : public/map.js. */
const mapBlock = (say: Say, place: Place) => html`<section id="cartes" class="panel"><h2>${say('Carte')}</h2>
<div id="carte" data-slug="${place.slug}" data-name="${place.name}" data-lon="${place.at[0]}" data-lat="${place.at[1]}" data-zone="${zoneOf(place.at)}"${isSkiSeason(Date.now() / 1000) && html` data-ski`}><noscript>${say('La carte a besoin de JavaScript.')}</noscript></div></section>`;

const unchecked = (say: Say, hidden: boolean) => html`<p class="warn unchecked"${hidden && ' hidden'}>${say('Impossible de vérifier les avis officiels pour ces lieux.')}</p>`;
export const homePage = (say: Say, origin: string, cities: Brief[], sure: boolean, here: { slug: string; block: Html } | null) => layout(say, {
  origin, path: '/', title: `${SITE} – ${say('la météo du Québec, sans détour')}`,
  description: say('Prévisions, avis officiels et radar pour toutes les municipalités du Québec. Sans compte.'), data: { '@type': 'WebSite', name: SITE, url: `${origin}/`, inLanguage: LANGS },
  town: true,
  body: html`<main>
<h1 class="lead">${capital(say('la météo du Québec, sans détour'))}</h1>
<section id="favourites" class="panel" hidden><div class="head"><h2>${say('Tes lieux')}</h2><button id="arrange" class="link" type="button" aria-pressed="false">${say('Modifier')}</button></div>${unchecked(say, true)}<ul class="cities"></ul></section>
${search(say)}
<p id="hint" class="soft" hidden>${say('Ouvre un lieu et touche « Garder » : il t’attendra ici à ta prochaine visite.')}</p>
<section id="here" class="place" data-slug="${here?.slug ?? ''}"${here ? '' : html` hidden`}>${here?.block}</section>
<section class="panel elsewhere"><h2>${say('Ailleurs au Québec')}</h2>${!sure && unchecked(say, false)}<ul class="cities">${cities.map((city) => briefRow(say, city))}</ul></section>
<a class="panel to-river" href="${say.base}${RIVER_PATH}"><img src="/fleuve.svg" alt="" width="720" height="270"><span><strong>${say('Le Saint-Laurent')}</strong><span class="soft">${say('Météo maritime, vagues, courants, glaces et marées')}</span></span></a>
</main>`,
});

export const skiPage = (say: Say, origin: string, known: Ski | null, now: number) => layout(say, {
  origin, path: SKI_PATH, title: `${say('Météo des montagnes de ski du Québec')} – ${SITE}`, description: say('Neige à venir, neige au sol, température et vent pour les montagnes de ski du Québec.'),
  body: html`<main class="slopes"><div class="whole"><h1 class="lead">${say('Montagnes de ski')}</h1></div>${skiList(say, known, now)}</main>`,
});

export const searchPage = (say: Say, origin: string, query: string, found: Place[]) => layout(say, {
  origin, path: '/recherche', query: `?${new URLSearchParams({ q: query })}`, index: false, title: `${say('Recherche')} – ${SITE}`, description: say('Recherche d’un lieu au Québec.'),
  body: html`<main><h1 class="lead">${say('Recherche')}</h1>${search(say, query)}
${found.length ? html`<ul class="cities plain panel">${found.map(({ slug, name, region }) => html`<li><a href="${say.base}/${slug}"><span class="name">${name}</span><span class="soft">${region}</span></a></li>`)}</ul>`
    : html`<p>${say('Aucun lieu trouvé pour « {query} ».', { query })}</p>`}</main>`,
});

/** Comment brancher le serveur MCP à un assistant. Menus vérifiés le 26 décembre 2026 : ils changent souvent. */
export function helpersPage(say: Say, origin: string): string {
  const address = `${origin}/mcp`;
  const steps = (list: string[]) => html`<ol>${list.map((text) => html`<li>${text}</li>`)}</ol>`;
  return layout(say, {
    origin, path: HELPERS_PATH, title: `${say('Météo simple dans ton assistant')} – ${SITE}`, description: say('Comment brancher Météo simple à Claude, ChatGPT ou Gemini, étape par étape.'),
    body: html`<main class="text"><h1 class="lead">${say('Météo simple dans ton assistant')}</h1>
<section class="panel"><p>${say('Claude, ChatGPT et Gemini peuvent lire les données de ce site. Tu poses ta question en mots ordinaires, et l’assistant répond avec la vraie météo du moment.')}</p>
<p>${say('Ce branchement s’appelle « MCP ». Il est gratuit, sans compte, et il ne fait que lire.')}</p>
<p class="soft">${say('Adresse à copier')}</p><p class="address"><code dir="ltr">${address}</code><button id="copy" type="button" data-copy="${address}" hidden>${say('Copier')}</button></p>
<h2>${say('Exemples de questions')}</h2><ul><li>${say('Est-ce que je peux descendre à Québec demain matin ? Regarde la météo et les routes.')}</li><li>${say('Combien de neige va tomber à Saint-Sauveur d’ici dimanche ?')}</li><li>${say('Où est l’essence la moins chère près de Rimouski ?')}</li></ul></section>
<section class="panel"><h2>Claude</h2><p>${say('Marche avec tous les forfaits, même le gratuit, qui permet un seul branchement de ce genre.')}</p>
${steps([say('Sur claude.ai, ouvre les réglages, puis « Connecteurs ».'), say('Touche « Ajouter », puis « Ajouter un connecteur personnalisé ».'), say('Colle l’adresse, choisis « Sans connexion » si on te le demande, puis ajoute.'), say('Dans une conversation, touche « + », puis « Connecteurs », et active Météo simple.')])}</section>
<section class="panel"><h2>ChatGPT</h2><p>${say('Confirmé par OpenAI pour les forfaits Business, Enterprise et Edu, sur le web. Un administrateur doit parfois l’autoriser. Pour un forfait personnel, l’option peut manquer.')}</p>
${steps([say('Ouvre chatgpt.com/plugins, touche « + », puis « Add custom MCP server ».'), say('Donne un nom, par exemple Météo simple, et colle l’adresse.'), say('Coche la case d’avertissement, puis touche « Create as a plugin ».'), say('Dans une nouvelle conversation, écris @ et choisis Météo simple.')])}</section>
<section class="panel"><h2>Gemini</h2><p>${say('Google commence à offrir cette option, d’abord aux États-Unis selon les premiers essais. Elle n’est peut-être pas encore dans ton compte au Québec.')}</p>
${steps([say('Sur gemini.google.com, ouvre les réglages, puis les applications connectées.'), say('Cherche « + Custom ». S’il n’y est pas, ton compte n’y a pas encore droit.'), say('Colle l’adresse, puis accepte et connecte.')])}</section>
<p class="soft">${say('Étapes vérifiées en décembre 2026. Ces menus changent souvent. L’assistant peut se tromper : pour ta sécurité, lis les avis officiels.')}</p></main>`,
  });
}

export function installPage(say: Say, origin: string): string {
  const address = `${origin}${say.base}${INSTALL_PATH}`;
  return layout(say, {
    origin, path: INSTALL_PATH, title: say('Installer Météo simple sur ton téléphone'), description: say('Les étapes pour mettre Météo simple sur ton écran d’accueil, avec un iPhone ou un Android.'),
    body: html`<main class="text"><h1 class="lead">${say('Installer Météo simple sur ton téléphone')}</h1>
<section class="panel"><h2>${say('Sur iPhone ou iPad')}</h2>${IPHONE(say)}</section>
<section class="panel"><h2>${say('Sur Android')}</h2>${ANDROID(say)}</section>
<section class="panel"><p>${say('Dans Facebook, Messenger ou Instagram, touche d’abord le menu ⋯, puis ouvre la page dans Safari ou Chrome.')}</p>
<p>${say('Météo simple s’ouvre alors d’un toucher, depuis ton écran d’accueil. C’est gratuit, sans compte et sans boutique d’applications.')}</p>
<p class="soft">${say('Adresse à envoyer')}</p><p class="address"><code dir="ltr">${address}</code><button id="copy" type="button" data-copy="${address}" data-share hidden>${say('Envoyer ces instructions')}</button></p></section></main>`,
  });
}

export const messagePage = (say: Say, origin: string, title: string, text: string) => layout(say, {
  origin, path: '/', index: false, title: `${title} – ${SITE}`, description: text,
  body: html`<main><h1 class="lead">${title}</h1><p>${text}</p>${search(say)}</main>`,
});

const ALERT_CHECK = 15 * 60; // s : au-delà, l'absence d'avis n'est plus sûre
export const isChecked = (alerts: Copy<Alert[]> | null, now: number): boolean => Boolean(alerts && !alerts.failing && now - alerts.at < ALERT_CHECK);
const officialPage = (say: Say, { at: [lon, lat] }: Place, text: string) => link(`https://${say.official === 'fr' ? 'meteo.gc.ca/fr' : 'weather.gc.ca/en'}/location/index.html?coords=${lat},${lon}`, text);
const seeOfficial = (say: Say, place: Place) => officialPage(say, place, say('Voir le site officiel'));

/** Flèche selon la tendance donnée par Environnement Canada. */
const TRENDS: Record<string, string> = { 'à la hausse': 'up', 'à la baisse': 'down', stable: 'level' };
export function cityPage(say: Say, origin: string, place: Place, city: Copy<City> | null, alerts: Copy<Alert[]> | null, now: number, quality: Quality | null = null, roads: Roads | null = null, water: Water | null = null, observed: Observed | null = null, falls: Falls | null = null, pours: Pours | null = null): string {
  const time = clock(say, zoneOf(place.at), now);
  const { name } = place;
  return layout(say, {
    origin, path: `/${place.slug}`, title: `${say('Météo {name} : prévisions, avis et radar', { name: fullName(place) })} – ${SITE}`,
    description: say('La météo à {name} : température, prochaines heures, 7 jours, avis officiels et radar.', { name: fullName(place) }),
    data: { '@type': 'BreadcrumbList', itemListElement: [[SITE, '/'], [fullName(place), `/${place.slug}`]].map(([label, path], i) => ({ '@type': 'ListItem', position: i + 1, name: label, item: `${origin}${urlIn(say, path as string)}` })) },
    town: true,
    body: html`<main class="place" data-slug="${place.slug}" data-name="${name}">
<div class="whole">${search(say)}
<div class="title"><div><h1>${name}</h1>${place.region && html`<p class="soft">${place.region}</p>`}</div><button id="star" type="button" aria-pressed="false" hidden>${icon('star')}<span>${say('Garder')}</span></button></div>
${alertBlock(say, place, alerts, now, time)}</div>
${sides(say, place, city, now, time, quality, roads, water, observed, falls, pours)}
</main>`,
  });
}

/** Des avis illisibles sont des avis inconnus : jamais « aucun avis ». */
/** Un avis ne dépend jamais d'un mot d'essai, pas même pour un jour : il est alors tout en français. */
const alertBlock = (own: Say, place: Place, alerts: Copy<Alert[]> | null, now: number, usual: Clock, [say, time] = own.draft ? [SAY.fr, clock(SAY.fr, zoneOf(place.at), now)] : [own, usual]) => safe(() => alertsBlock(say, place, alerts, now, time), () => alertsBlock(say, place, null, now, time));
function alertsBlock(say: Say, place: Place, alerts: Copy<Alert[]> | null, now: number, time: Clock): Html {
  const active = alerts ? alertsAt(alerts.data, place.at, now) : [];
  const sure = isChecked(alerts, now);
  return html`<div class="alerts">${active.map((alert) => html`<details class="band ${alert.color}"><summary><strong>${alertName(say, alert)}</strong>
<span class="tier">${[alert.colorName && say('Niveau {color}', { color: say.label(alert.colorName) }), alert.issued && say('émis {when}', { when: time.when(alert.issued) })].filter(Boolean).join(', ')} <u>${say('Lire l’avis')}</u></span></summary>
${alert.text ? html`<p class="text"${say.foreign}>${alert.text}</p>` : html`<p class="text">${say('Le texte de cet avis manque.')} ${seeOfficial(say, place)}</p>`}<p class="tier">${say('Avis d’Environnement Canada')}${alert.area && html`${say(', ')}${say.quote(alert.area)}`}</p></details>`)}</div>
${sure ? !active.length && html`<p class="soft">${say('Aucun avis officiel en vigueur, vérifié {when}.', { when: time.when((alerts as Copy<Alert[]>).at) })}</p>`
    : html`<p class="warn">${say('Impossible de vérifier les avis officiels.')} ${seeOfficial(say, place)}</p>`}`;
}

function nowBlock(say: Say, place: Place, city: City, current: NonNullable<ReturnType<typeof currentAt>>, now: number, time: Clock, quality: Quality | null, observed: Observed | null): Html {
  const { temp, wind, direction } = current.measured ? current.now : current.hour;
  const measured = current.measured ? current.now : null;
  const tile = (name: string | Html, label: string, value: Html | string, ...more: (Html | string | null | undefined)[]) => html`<div>${name instanceof Html ? name : icon(name)}<dt>${label}</dt><dd><b>${value}</b>${more.filter(Boolean).map((text) => html` <span>${text}</span>`)}</dd></div>`;
  // L'icône manque souvent la nuit ou sans observateur : la prévision de l'heure la remplace.
  const near = city.hours[0] ?? null;
  const shown = current.measured ? current.now : current.hour;
  const [sky, condition] = [shown.sky ?? near?.sky ?? null, shown.condition ?? near?.condition ?? null];
  const ahead = isRecent(city, now) ? outlook(city.hours.filter(({ t }) => t > now)) : null;
  const uv = isRecent(city, now) ? city.days[0]?.day?.uv : null;
  const moon = moonAt(now);
  const rises = moonEvents(now, place.at);
  const phases = [{ name: 'Pleine lune', text: 'pleine le {date}', t: nextFull(now) }, { name: 'Nouvelle lune', text: 'nouvelle le {date}', t: nextNew(now) }].filter(({ name }) => name !== moon.name).sort((a, b) => a.t - b.t);
  const date = new Intl.DateTimeFormat(say.locale, { timeZone: zoneOf(place.at), day: 'numeric', month: 'long' });
  const station = current.measured ? { when: time.when(current.now.t), station: say.quote(current.now.station), km: say.number(current.away) } : null;
  const speed = (v: number) => say('{v} km/h', { v: say.number(v) });
  const kPa = (v: number) => say('{v} kPa', { v: say.number(v, 1) });
  const far = (km: number) => (km < 1 ? null : say('station à {km} km', { km: say.number(km) }));
  const { sunrise, sunset } = city;
  const daylight = sunrise && sunset ? Math.round((sunset - sunrise) / 60) : 0;
  const dayOf = (t: number) => date.format(t * 1000);
  return html`<section class="panel now" data-sky="${sky}"><div class="big"><p class="temp">${say.degrees(temp)}</p>${icon(sky)}</div>
<p class="say">${condition && say.label(condition)}${measured?.feels != null && html` <span>${say('Ressenti {v}', { v: say.degrees(measured.feels) })}</span>`}</p>
${say.draft && html`<ul class="moment">${momentWords(say.draft, { day: clock(SAY.fr, zoneOf(place.at), now).weekday(now), condition, wind, temp }).map(([word, text]) => html`<li><strong lang="${say.draft as string}">${word}</strong> <span>${text}</span></li>`)}</ul>`}
${ahead && html`<p class="ahead">${aheadText(say, ahead, time, current.measured && FALLING.test(shown.condition ?? ''))}</p>`}
<p class="soft">${station ? say.rich((current as { away: number }).away >= 2 ? 'Mesuré {when}, station {station}, à {km} km' : 'Mesuré {when}, station {station}', station)
    : say('Prévision pour cette heure : aucune mesure récente à moins de 25 km')}</p></section>
<dl class="tiles panel">
${wind !== null && tile('wind', say('Vent'), wind ? speed(wind) : say('Calme'), [wind ? say.direction(direction) : '', measured?.gust ? say('rafales {v}', { v: say.number(measured.gust) }) : ''].filter(Boolean).join(say(', ')))}
${measured?.humidity != null ? tile('humidity', say('Humidité'), say.percent(measured.humidity)) : observed?.humidity && tile('humidity', say('Humidité'), say.percent(observed.humidity.value), far(observed.humidity.away))}
${measured?.pressure != null ? tile('pressure', say('Pression'), kPa(measured.pressure), measured.tendency && html`${TRENDS[measured.tendency] && icon(TRENDS[measured.tendency] as string)}${say.label(measured.tendency)}`) : observed?.pressure && tile('pressure', say('Pression'), kPa(observed.pressure.value), far(observed.pressure.away))}
${observed?.sight && tile('sight', say('Visibilité'), say('{v} km', { v: say.number(observed.sight.km, observed.sight.km < 5 ? 1 : 0) }), observed.sight.most ? say('ou plus') : null, far(observed.sight.away))}
${observed?.ceiling && tile('ceiling', say('Plafond nuageux'), observed.ceiling.value === 'none' ? say('Aucun') : say('{v} m', { v: say.number(observed.ceiling.value) }), far(observed.ceiling.away))}
${observed?.yesterday && tile('yesterday', say('Hier, max. et min.'), html`<bdi>${say.degrees(observed.yesterday.high)}</bdi> / <bdi>${say.degrees(observed.yesterday.low)}</bdi>`, far(observed.yesterday.away))}
${uv && tile('uv', say('Indice UV'), uv.split(', ')[0] ?? uv, say.label(uv.split(', ')[1] ?? ''))}
</dl>
<dl class="tiles panel">
${sunrise && sunset && tile('sun', sunrise < now || dayOf(sunrise) === dayOf(now) ? say('Lever du soleil') : `${say('Lever du soleil')}${say(', ')}${say('demain')}`, time.time(sunrise),
    say('coucher à {time}', { time: time.time(sunset) }), say('{h} h {m} min de jour', { h: Math.floor(daylight / 60), m: daylight % 60 }))}
${quality?.kind === 'forecast' ? tile('air', place.name === quality.station ? say('Qualité de l’air') : say('Air, prévu à {name}', { name: quality.station }), quality.value > 10 ? '10+' : say.number(quality.value), say(`risque ${airRisk(quality.value)}`))
    : quality?.kind === 'measured' ? tile('air', say('Qualité de l’air'), say(iqaLevel(quality.value)), say('indice {v}', { v: say.number(quality.value) }), far(quality.away))
    : tile('air', say('Qualité de l’air'), say('Inconnue'), quality?.kind === 'none' ? say('aucune station à moins de 40 km') : say('la source ne répond pas'))}
${tile(moonDisc(moon.age), say('Lune'), say.percent(moon.lit * 100), say(moon.name), ...phases.map(({ t, text }) => say(text, { date: dayOf(t) })),
    ...rises.map(({ t, rises: up }) => say(up ? 'lever {when}' : 'coucher {when}', { when: time.soon(t) })))}
</dl>`;
}

/** Il tombe quelque chose au moment de la mesure. */
const FALLING = /^(?!.*(récent|voisinage|proximité|au sol|haute|basse)).*(neige|pluie|averse|bruine|grésil|grêle|orage)/i;
function aheadText(say: Say, ahead: NonNullable<ReturnType<typeof outlook>>, time: Clock, falling: boolean): string {
  if (!ahead.wet) return say(falling ? 'Devrait cesser bientôt, puis rien de probable {before}.' : 'Pas de précipitations probables {before}.', { before: time.before(ahead.until) });
  const { from, then, change } = ahead;
  const kind = capital(say(ahead.kind));
  const start = from === null ? kind : say(/s$/.test(ahead.kind) ? '{kind} probables {around}' : '{kind} probable {around}', { kind, around: time.around(from) });
  if (change === null) return from === null ? say('{start} pour les 24 prochaines heures.', { start }) : `${start}.`;
  return then ? say('{start}, puis {then} {around}.', { start, then: say(then), around: time.around(change) }) : say('{start}, {until}.', { start, until: time.until(change) });
}

/** Une seule mesure à la fois. Le choix se fait en CSS : il marche sans JavaScript. Le temps va de gauche à droite dans toutes les langues. */
function hoursBlock(say: Say, hours: Hour[], time: Clock, pours: Pours | null): Html {
  const plain = (v: number) => say.number(v);
  const feels = hours.some(({ feels: v }) => v !== null);
  const fallen = hours.map(({ t }) => pourAt(pours, t));
  const known = fallen.some((one) => one !== null);
  const size = (v: number) => say.number(v, v < 9.95 ? 1 : 0);
  const sizes = ({ snow, rain }: Pour) => [snow >= 0.1 && `${size(snow)} cm`, rain >= 0.1 && `${size(rain)} mm`].filter((one) => one !== false);
  const spoken = (one: Pour | null) => one && [one.snow >= 0.1 && say('{v} de neige', { v: say('environ {v}', { v: `${size(one.snow)} cm` }) }), one.rain >= 0.1 && say('{v} de pluie', { v: say('environ {v}', { v: `${size(one.rain)} mm` }) })].filter(Boolean).join(say(', '));
  const chances = hours.map(({ chance }) => chance);
  /** Précipitations annoncées, mais presque rien selon le modèle : le dire, au lieu d'une case vide. */
  const trace = (one: Pour | null, i: number) => one !== null && !sizes(one).length && (chances[i] ?? 0) >= 30;
  const shown = (one: Pour, i: number) => (trace(one, i) ? [`< ${say.number(0.1, 1)}`] : sizes(one));
  const traces = fallen.some(trace);
  const thin = known && fallen.every((one) => !one || (one.snow + one.rain < 0.5 && sizes(one).length < 2)); // rien de haut à dessiner : une bande basse suffit
  const words = ({ condition, temp, feels: felt, chance, wind, gust, direction }: Hour, i: number) => [
    condition && say.label(condition), say(Math.abs(temp) >= 2 ? '{v} degrés' : '{v} degré', { v: plain(temp) }), felt !== null && say('ressenti {v}', { v: plain(felt) }), chance !== null && say('{v} de probabilité de précipitations', { v: say.percent(chance) }), trace(fallen[i] ?? null, i) ? say('quantité presque nulle') : spoken(fallen[i] ?? null),
    wind !== null && `${say('vent {v} km/h', { v: plain(wind) })} ${say.direction(direction)}`.trim(), gust !== null && say('rafales {v}', { v: plain(gust) }),
  ].filter(Boolean).join(say(', '));
  const dry = known ? !fallen.some((one, i) => one && shown(one, i).length) : !chances.some(Boolean); // rien à dessiner : pas de grand vide
  const notes = ([[/^Verglas/, 'Verglas : pluie ou bruine verglaçante.'], [/^Poudrerie/, 'Poudrerie : neige soulevée par le vent ; elle réduit la visibilité.'], [/\?$/, '« ? » : c’est possible, sans être la prévision principale.']] as const).flatMap(([kind, note]) => (hours.some(({ hazard }) => kind.test(hazard ?? '')) ? [note] : []));
  const marked = hours.some(({ hazard }) => hazard); // une ligne de plus, seulement s'il y a un mot à écrire
  const blowing = ({ wind, gust, direction }: Hour) => wind !== null && html`<span class="blow" aria-hidden="true"><span><b>${plain(wind)}</b> <small>${say('{v} km/h', { v: '' }).trim()}</small></span><span>${say.direction(direction)}</span>${gust !== null && html`<span dir="auto">${say('raf. {v}', { v: plain(gust) })}</span>`}</span>`;
  return html`<section id="heures" class="hourly panel${dry ? ' dry' : thin && ' thin'}${marked && ' marked'}"><h2>${say('Prochaines heures')}</h2>
<div class="hours" dir="ltr" tabindex="0" role="region" aria-label="${say('Prochaines heures')}"><ul>${hours.map((hour, i) => html`<li><span class="soft">${time.hour(hour.t)}</span>${icon(hour.sky)}${hour.hazard && html`<b class="hazard" dir="auto" aria-hidden="true">${say(hour.hazard)}</b>`}<span class="sr">${words(hour, i)}</span>${blowing(hour)}</li>`)}</ul>
${lines('temp', hours.map(({ temp }) => temp), hours.map((hour) => hour.feels), say.degrees)}
${known ? drawPours('rain', fallen, chances, shown, say.percent, dry, thin) : bars('rain', chances, say.percent, dry)}</div>
<p class="key soft small">${say(feels ? 'En pointillé : température ressentie, calculée avec le vent quand Environnement Canada ne la donne pas.' : 'Température de l’air.')}</p>
<p class="key soft small">${say(known ? 'Quantité tombée en une heure : estimation du modèle HRDPS d’Environnement Canada. Neige en cm ; pluie, verglas et grésil en mm. En petit : probabilité du bulletin officiel, où l’heure du début est approximative.' : 'Probabilité de précipitations. L’heure du début est approximative.')}</p>
${traces && html`<p class="key soft small">${say('« < 0,1 » : le modèle ne prévoit presque rien pour cette heure, même si le bulletin annonce des précipitations.')}</p>`}
${notes.length > 0 && html`<p class="key soft small">${notes.map((note) => html`${say(note)} `)}</p>`}</section>`;
}

/** Prévisions, ou l'aveu qu'il n'y en a pas de récentes. */
const forecast = (say: Say, place: Place, city: Copy<City> | null, now: number, time: Clock, falls: Falls | null, pours: Pours | null) => (city && isRecent(city.data, now) ? forecastBlock(say, place, city.data, now, time, falls, pours)
  : html`<section class="panel"><h2>${say('Prévisions')}</h2><p>${say('Aucune prévision récente.')} ${seeOfficial(say, place)}</p></section>`);

const WEEK = [/^(dimanche|sunday)/i, /^(lundi|monday)/i, /^(mardi|tuesday)/i, /^(mercredi|wednesday)/i, /^(jeudi|thursday)/i, /^(vendredi|friday)/i, /^(samedi|saturday)/i];
/** Nom très court d'une période : « lun. », « auj. », « nuit ». */
function shortName(say: Say, part: Part, isDay: boolean): string {
  const i = WEEK.findIndex((name) => name.test(part.name));
  return i < 0 ? say(isDay ? 'auj.' : 'nuit') : new Intl.DateTimeFormat(say.locale, { timeZone: 'UTC', weekday: 'short' }).format(Date.UTC(2023, 0, 1 + i)); // le 1er janvier 2023 est un dimanche
}

function forecastBlock(say: Say, place: Place, city: City, now: number, time: Clock, falls: Falls | null, pours: Pours | null): Html {
  const hours = city.hours.filter(({ t }) => t > now);
  const temps = city.days.flatMap(({ day, night }) => [day?.temp ?? null, night?.temp ?? null]).filter((v) => v !== null);
  const [low, high] = [Math.min(...temps), Math.max(...temps)];
  const amountsOf = ({ day, night }: { day?: Part; night?: Part }) => [...((day ?? night) as Part).amounts.map(say.amount), ...(day && night ? night.amounts : []).map((amount) => say('{v} la nuit', { v: say.amount(amount) }))];
  const textOf = ({ day, night }: { day?: Part; night?: Part }) => html`<p${say.foreign}>${((day ?? night) as Part).text}</p>${day && night && html`<p${say.foreign}><strong>${capital(night.name)}${say.official === 'fr' ? '\u00a0' : ''}:</strong> ${night.text}</p>`}`;
  // Un jour du bulletin va de 12 h UTC à 12 h UTC, environ de 7 h à 7 h. Émis la nuit, il commence la veille.
  const startOf = (i: number) => (Math.floor((city.issued - 9 * 3600) / 86400) + i) * 86400 + 12 * 3600;
  const dateOf = (i: number) => time.date(startOf(i));
  /** Quantités du bulletin, puis l'estimation des modèles pour ce qu'il ne chiffre pas. */
  const amountBlock = (one: { day?: Part; night?: Part }, i: number) => {
    const official = amountsOf(one);
    const guesses = guessesOf(one, falls, startOf(i + 1)).map(say.amount);
    return html`${official.length > 0 && html`<span class="amount">${capital(official.join(say(', ')))}</span>`}${guesses.length > 0 && html` <span class="amount guess">${capital(guesses.join(say(', ')))}</span>`}`;
  };
  /** Les mêmes, en très court : « 5–10 cm ». Le jour et la nuit s'additionnent. */
  const fallsOf = (one: { day?: Part; night?: Part }, i: number) => [[one.day, one.night].flatMap((part) => part?.amounts ?? []), guessesOf(one, falls, startOf(i + 1))].flatMap((amounts, guess) =>
    summed(amounts).map(({ low, high, unit, snow }) => html`<span class="fall${snow && ' snow'}${guess > 0 && ' guess'}" dir="ltr">${low === high ? '' : `${say.number(low, low % 1 ? 1 : 0)}–`}${say.number(high, high % 1 ? 1 : 0)} <small>${unit}</small><span class="sr"> ${say(snow ? 'neige' : 'pluie')}</span></span>`));
  const row = ({ day, night }: { day?: Part; night?: Part }, i: number) => {
    const main = (day ?? night) as Part;
    const [a, b] = [day?.temp ?? null, night?.temp ?? null];
    return html`<details><summary><span class="name">${capital(say.label(main.name))} <small class="soft">${dateOf(i)}</small></span>${icon(main.sky)}<span class="mid"><span class="soft">${main.short && say.label(main.short)}</span>${amountBlock({ day, night }, i)}${a !== null && b !== null && span(Math.min(a, b), Math.max(a, b), low, high)}</span><b>${say.degrees(main.temp)}</b><span class="soft low">${day && night && html`<span class="sr">${say('nuit')} </span>${say.degrees(night.temp)}`}</span></summary>
${textOf({ day, night })}</details>`;
  };
  // Téléphone : tous les jours côte à côte, et le texte d'un seul. Grand écran : la liste.
  const pick = ({ day, night }: { day?: Part; night?: Part }, i: number) => {
    const main = (day ?? night) as Part;
    return html`<label><input class="sr" type="radio" name="jour" value="${String(i)}"${i === 0 && ' checked'}><span class="sr">${capital(say.label(main.name))} ${dateOf(i)}${say(', ')}${main.short && say.label(main.short)}${say(', ')}</span><span aria-hidden="true">${shortName(say, main, Boolean(day))}<small class="soft">${dateOf(i).replace(/\D/g, '')}</small></span>${icon(main.sky)}<b>${say.degrees(main.temp)}</b><span class="soft">${day && night ? html`<span class="sr">${say('nuit')} </span>${say.degrees(night.temp)}` : '\u00a0'}</span>${fallsOf({ day, night }, i)}</label>`;
  };
  const chosen = ({ day, night }: { day?: Part; night?: Part }, i: number) => {
    const main = (day ?? night) as Part;
    return html`<div><p><strong>${capital(say.label(main.name))}</strong> <span class="soft">${dateOf(i)}</span> ${amountBlock({ day, night }, i)}</p>${textOf({ day, night })}</div>`;
  };
  const near = place.stationDistance < 5 && place.stationName === place.name;
  const issued = { name: place.stationName, km: say.number(place.stationDistance), when: time.when(city.issued) };
  const days = html`${city.days.map(row)}`;
  return html`${hours.length > 0 && hoursBlock(say, hours, time, pours)}
<section id="jours" class="panel"><h2>${say('Prochains jours')}</h2>
<div class="week"><div class="picks" role="radiogroup" aria-label="${say('Prochains jours')}">${city.days.map(pick)}</div><div class="chosen">${city.days.map(chosen)}</div></div>
<div class="days">${days}</div>
${days.text.includes('guess') && html`<p class="soft">${say('Quantités en caractères minces : estimation des modèles d’Environnement Canada, d’un matin à l’autre. Moins sûre après 2 jours, ou quand il fait près de 0°.')}</p>`}
<p class="soft">${city.normals && `${say('Normales de saison : {high} le jour, {low} la nuit.', { high: say.degrees(city.normals.high), low: say.degrees(city.normals.low) })} `}${say(near ? 'Bulletin officiel, émis {when}.' : 'Bulletin officiel de {name}, à {km} km, émis {when}.', issued)}</p></section>`;
}

const MOST_ROADS = 5; // lignes visibles d'abord
const CAMERAS = 6;
/** Au Québec, les routes vont de 100 à 399. Le reste est une autoroute, sauf un numéro interne du ministère, qui ne dit rien à personne. */
const roadName = (say: Say, n: string) => (/^[1-3]\d\d$/.test(n) ? say('route {n}', { n }) : /^\d+$/.test(n) ? (n.length > 3 ? '' : say('autoroute {n}', { n })) : n);

function roadsText(say: Say, { segments, events, season }: Roads): string {
  const closed = events?.filter((event) => event.closed).length ?? 0;
  const bad = segments?.filter((segment) => !isGood(segment)).length ?? 0;
  const care = say(bad > 1 ? 'Prudence sur {n} tronçons sur {all}.' : 'Prudence sur {n} tronçon sur {all}.', { n: bad, all: segments?.length ?? 0 });
  if (closed) return `${say(closed > 1 ? '{n} fermetures à moins de {km} km.' : '{n} fermeture à moins de {km} km.', { n: closed, km: NEAR })}${bad ? ` ${care}` : ''}`;
  if (!segments) return say('État des routes inconnu pour le moment.');
  if (!segments.length) return season ? say('Québec 511 ne suit aucune route à moins de {km} km.', { km: NEAR }) : say('Québec 511 publie l’état des routes en hiver seulement.');
  if (!bad) return say('Chaussée dégagée et bonne visibilité.');
  return bad === segments.length ? say('Prudence sur toutes les routes suivies.') : care;
}

/** Rouge : une fermeture. Orange : au moins la moitié des tronçons couverts ou glacés. Un état incomplet n'est jamais vert. */
function roadsTone({ segments, events, sure }: Roads): Tone | null {
  if (events?.some(({ closed }) => closed)) return 'red';
  if (!segments?.length) return null;
  if (segments.every(isGood)) return events && sure ? 'green' : null;
  return segments.filter((one) => surfaceOf(one) === 'covered').length * 2 >= segments.length ? 'orange' : 'yellow';
}

/** `of` et `headOf` : langue du texte et du titre, quand ce n'est pas celle de la page. */
export interface Text { head: string; text: string; more: string; of?: string | undefined; headOf?: string | undefined }
const KNOWN = ['Fermeture', 'Circulation en alternance', 'Circulation interdite aux véhicules lourds', 'Circulation à contresens'];
/** Textes d'une route, d'un avertissement ou de travaux : les mêmes dans la liste et sur la carte. */
export function roadTexts(say: Say, now: number, time: Clock = clock(say, 'America/Toronto', now)) {
  // Loin dans le temps, le jour de la semaine ne suffit plus.
  const date = new Intl.DateTimeFormat(say.locale, { timeZone: 'America/Toronto', dateStyle: 'long' });
  const near = (t: number) => Math.abs(t - now) < 6 * 86400;
  const when = (t: number) => (near(t) ? time.when(t) : say('le {date}', { date: date.format(t * 1000) }));
  const bare = (t: number) => (near(t) ? time.bare(t) : date.format(t * 1000));
  const join = (parts: unknown[], by = say(', ')) => parts.filter(Boolean).join(by);
  const foreign = say.official === say.lang ? undefined : say.official;
  return {
    segment: ({ route, from, to, surface, sightCode, sight, drifts, since }: Segment): Text => ({
      head: join([surface ? capital(say.label(surface)) : say('État inconnu'), sightCode !== 'B' && (sight ? say('visibilité {sight}', { sight: say.label(sight).toLowerCase() }) : say('visibilité inconnue')), drifts && say('lames de neige')]),
      text: join([capital(roadName(say, route)), `${from} – ${to}`]), more: since ? say('Mis à jour {when}', { when: when(since) }) : '' }),
    event({ route, what, where, cause, detour, since }: RoadEvent): Text {
      const lanes = /^Fermeture de (\d+) voies? sur (\d+)$/.exec(what);
      const known = !what || lanes || KNOWN.includes(what);
      const head = join([!what ? say('Avertissement') : lanes ? say('Fermeture de {n} voie sur {all}', { n: lanes[1], all: lanes[2] }) : say(what), roadName(say, route)]);
      const from = since && say('Depuis : {when}', { when: bare(since) });
      if (say.lang === 'fr') return { head, text: where, more: join([cause, detour && `Détour : ${detour}`, from], '. ') };
      // Publié en français seulement : les mots de Québec 511 restent ensemble, à part des nôtres.
      return { head, text: join([where, cause, detour && `Détour : ${detour}`], '\n'), more: from || '', of: 'fr', headOf: known ? undefined : 'fr' };
    },
    work: ({ route, text, from, to }: Work): Text => ({
      head: join([say(from && from > now ? 'Travaux à venir' : 'Travaux'), roadName(say, route)]), text, of: foreign,
      more: join([from && from > now && say('À partir de : {when}', { when: bare(from) }), to && say('Fin prévue : {when}', { when: bare(to) })], '. ') }),
  };
}
const inLang = (lang: string | undefined) => lang && html` lang="${lang}" dir="ltr"`;

function roadsBlock(say: Say, roads: Roads, now: number, time: Clock): Html {
  const { segments, events, works, cameras } = roads;
  const row = ({ head, text, more, of, headOf }: Text) => html`<li><strong${headOf && html` lang="${headOf}"`}>${head}</strong><p${inLang(of)}>${text}</p>${more && html`<p class="soft">${more}</p>`}</li>`;
  const texts = roadTexts(say, now, time);
  const [segment, event, work] = [(one: Segment) => row(texts.segment(one)), (one: RoadEvent) => row(texts.event(one)), (one: Work) => row(texts.work(one))];
  const first = [...(events ?? []).filter(({ closed }) => closed).map(event), ...(segments ?? []).filter((one) => !isGood(one)).map(segment)];
  const notes = [...(events ?? []).filter(({ closed }) => !closed).map(event), ...(works ?? []).map(work)];
  const good = (segments ?? []).filter(isGood).map(segment);
  const fold = (title: string, rows: Html[]) => rows.length > 0 && html`<details><summary>${say(title)} <span class="soft">${rows.length}</span></summary><ul>${rows}</ul></details>`;
  return html`<section id="routes" class="roads panel"><h2>${say('Routes')}</h2>
${verdict(roadsTone(roads), roadsText(say, roads))}
${!roads.sure && html`<p class="warn">${say('Certaines fermetures ou certains travaux manquent peut-être pour le moment.')}</p>`}
${first.length > 0 && html`<ul>${first.slice(0, MOST_ROADS)}</ul>`}
${fold('Autres tronçons à surveiller', first.slice(MOST_ROADS))}
${fold('Tronçons dégagés', good)}
${fold('Travaux et avertissements', notes)}
${fold('Caméras de circulation', cameras.slice(0, CAMERAS).map(({ id, name }) => html`<li><a data-camera="${id}" href="https://www.quebec511.info/Carte/Fenetres/FenetreVideo.html?id=${id}" rel="noopener">${say.quote(name)}</a></li>`))}
<p class="soft">${say('À moins de {km} km', { km: NEAR })}${roads.at !== null && say(', lu {when}', { when: time.when(roads.at) })}. ${say.rich('Avant de partir, vérifie sur {link}.', { link: link(`https://www.quebec511.info/${say.official}/`, 'Québec 511') })}</p></section>`;
}

export interface Water { stations: (Station & { away: number })[] | null; zone: Zone | null; port: string | null;
  marine: boolean; // faux : le bulletin maritime n'a pas pu être lu
  stationsAt: number | null; marineAt: number | null } // heure de la dernière copie, si la source ne répond plus

const measured = (say: Say, { level, flow }: Station) => capital([flow !== null && say('débit {v} m³/s', { v: say.number(flow, flow < 10 ? 1 : 0) }), level !== null && say('niveau {v} m', { v: say.number(level, 2) })].filter(Boolean).join(say(', ')));
export const stationText = (say: Say, station: Station, now: number): Text => {
  const time = clock(say, 'America/Toronto', now);
  return { head: station.name || say('Cours d’eau'), text: station.where, of: say.lang === 'fr' ? undefined : 'fr',
    more: `${say('{measure}, mesuré {when}', { measure: measured(say, station), when: time.when(station.t) })}${station.by ? `. ${say('Mesure : {by}', { by: station.by })}` : ''}` };
};

function waterBlock(say: Say, { stations, zone, port, marine, stationsAt, marineAt }: Water, time: Clock): Html | false {
  if (stations && !stations.length && !zone && !port && marine) return false;
  const flooding = stations?.filter(({ state }) => ['minor', 'medium', 'major'].includes(state)) ?? [];
  const watched = stations?.filter(({ state }) => state === 'watch') ?? [];
  const normal = stations?.filter(({ state }) => state === 'normal') ?? [];
  const names = (list: Station[]) => `${list.map(({ name, label }) => say('{name} : {text}', { name, text: say(label).toLowerCase() })).join('. ')}.`;
  // Un état inconnu ne devient jamais « normal ».
  const lead = !stations ? say('Niveau des cours d’eau inconnu pour le moment.') : flooding.length ? names(flooding) : watched.length ? names(watched)
    : normal.length ? say('Niveaux normaux là où l’état est connu.') : null;
  const tide = port && html`<section id="maree" class="water panel"><h2>${say('Marée')}</h2><div id="tide" data-port="${port}"><p class="soft">${say('Calcul de la marée…')}</p></div><div id="surge"></div></section>`;
  return html`${tide}<section id="eau" class="water panel"><h2>${say(zone || port ? 'Fleuve et cours d’eau' : 'Cours d’eau')}</h2>
${lead && html`<p class="ahead">${lead}</p>`}
${stationsAt !== null && html`<p class="warn">${say('Vigilance ne répond pas. Dernière lecture {when}.', { when: time.when(stationsAt) })}</p>`}
${stations && stations.length > 0 && html`<ul>${stations.map((station) => html`<li><strong><i class="water-${station.state}"></i>${station.name}</strong> <span class="soft">${say(station.label)}</span><p>${measured(say, station)}</p>
<p class="soft">${say.french(station.where)}${say(', ')}${station.away < 1 ? say('à moins de 1 km') : say('à {km} km', { km: say.number(station.away) })}. ${say('Mesuré {when}.', { when: time.when(station.t) })}${station.url && html` ${link(station.url, say('Voir sur Vigilance'))}`}</p></li>`)}</ul>
<p class="soft">${say('Une station par cours d’eau, la plus préoccupante d’abord, à moins de {km} km.', { km: NEAR_WATER })}</p>`}
${!marine && html`<p class="warn">${say('Impossible de vérifier la météo maritime et ses avertissements.')}</p>`}
${zone && marineBlock(say, zone, marineAt, time)}
${(zone || port) && html`<p><a class="more" href="${say.base}${RIVER_PATH}${port && `?port=${port}`}">${say('Voir tout le fleuve')}</a></p>`}</section>`;
}

const laterBlock = (say: Say, zone: Zone) => html`<details><summary>${say('Temps, température et jours suivants')}</summary>
${zone.weather && html`<p${say.foreign}>${zone.weather}</p>`}${zone.air && html`<p${say.foreign}>${zone.air}</p>`}
${zone.next.map(({ name, text }) => html`<p${say.foreign}><strong>${name}${say.official === 'fr' ? '\u00a0' : ''}:</strong> ${text}</p>`)}</details>`;
const marineBlock = (say: Say, zone: Zone, old: number | null, time: Clock) => html`<h3>${say('Météo maritime')}</h3>
${old !== null && html`<p class="warn">${say('Environnement Canada ne répond pas. Un avertissement récent manque peut-être. Dernière lecture {when}.', { when: time.when(old) })}</p>`}
${zone.warnings === null ? html`<p class="warn">${say('Impossible de vérifier les avertissements maritimes.')}</p>` : zone.warnings.map((name) => html`<p class="warn">⚠︎ ${say.quote(name)}</p>`)}
${zone.wind ? html`<p${say.foreign}>${zone.wind}</p>` : html`<p>${say('Le bulletin ne donne pas le vent.')}</p>`}
${laterBlock(say, zone)}
<p class="soft">${say.rich('Bulletin officiel de la zone {name}', { name: say.quote(zone.name) })}${zone.issued && say(', émis {when}', { when: time.when(zone.issued) })}${zone.period && html`. ${say.rich('Période : {period}', { period: say.quote(zone.period.replace(/\.$/, '').toLowerCase()) })}`}. ${say('Un nœud vaut 1,85 km/h.')}</p>`;

/** Fragment lu par public/app.js après la page : le calcul d'une marée prend quelques secondes. */
export function tideBlock(say: Say, port: string, turns: Turn[] | null, sea: { t: number; water: number | null; waves: number | null; ice: number | null } | null, now: number): Html {
  const [name, lon, lat] = PORTS[port] as [string, number, number];
  const time = clock(say, zoneOf([lon, lat]), now);
  const coming = turns?.findIndex(({ t }) => t > now) ?? -1;
  const next = turns && coming >= 0 ? turns.slice(coming, coming + 3) : [];
  const round = (t: number) => Math.round(t / 600) * 600; // aux 10 min : l'heure est une estimation
  const rows = next.map((turn, i) => {
    const before = turns?.[coming + i - 1];
    return html`<li><strong>${say(turn.high ? 'Pleine mer' : 'Basse mer')}</strong> ${say('vers {time}', { time: time.bare(round(turn.t)) })}${before && html` <span class="soft">${say(turn.high ? 'monte de {v} m' : 'baisse de {v} m', { v: say.number(Math.abs(turn.height - before.height), 1) })}</span>`}</li>`;
  });
  // Un état de la mer de plus de 2 h n'est plus « maintenant ».
  const state = sea && Math.abs(now - sea.t) < 2 * 3600 && [sea.water !== null && say('eau à {v} °C', { v: say.number(sea.water) }), sea.waves !== null && say('vagues de {v} m', { v: say.number(sea.waves, 1) }), sea.ice !== null && (sea.ice < 0.05 ? say('pas de glace') : say('glace sur {v} de la surface', { v: say.percent(sea.ice * 100) }))].filter(Boolean).join(say(', '));
  if (NO_TIDE.has(port)) return html`${state ? html`<p>${say('Au large, prévu maintenant : {state}.', { state })}</p>` : html`<p>${say('L’état de la mer est inconnu pour le moment.')}</p>`}
<p class="soft">${name}. ${say('Aux Îles, notre estimation de la marée se trompe parfois d’une heure : elle n’est pas montrée.')} ${say.rich('Heures officielles : {link}.', { link: html`<a href="https://www.marees.gc.ca/" rel="noopener">marees.gc.ca</a>` })}</p>`;
  return html`${next[0] ? html`<p class="ahead">${say(next[0].high ? 'La marée monte.' : 'La marée baisse.')}</p><ul>${rows}</ul>` : html`<p>${say('Marée indisponible pour le moment.')}</p>`}
${state && html`<p>${say('Au large, prévu maintenant : {state}.', { state })}</p>`}
<p class="soft">${name}. ${say('Heures estimées à environ 30 min près, d’après un modèle d’Environnement Canada. Ne sert pas à la navigation.')}</p>`;
}

/** Hausse prévue du niveau de l'eau. Calme : rien. Ce n'est pas un risque d'inondation, et le texte le dit. */
export function surgeBlock(say: Say, port: string, surge: Surge | null, now: number): Html {
  if (!surge) return html`<p class="soft">${say('L’onde de tempête est inconnue pour le moment.')}</p>`;
  if (!surge.peak) return html``;
  const [name, lon, lat] = PORTS[port] as [string, number, number];
  const time = clock(say, zoneOf([lon, lat]), now);
  return html`<p><strong>${say('Le vent et la pression ajouteraient environ {v} cm à la marée normale {when}.', { v: say.number(Math.round(surge.peak.height * 10) * 10), when: time.around(surge.peak.t) })}</strong></p>
<p class="soft">${surge.name !== name && `${say('Prévision à {name}.', { name: surge.name })} `}${say('C’est une hauteur prévue par un modèle, et non un risque d’inondation : les vagues et la hauteur des berges ne comptent pas. Suis les avis officiels d’Environnement Canada.')}</p>`;
}

/** Avertissements des zones, réunis par nom. Une zone sans liste d'avertissements ne passe jamais pour calme. */
function warningsBlock(say: Say, zones: Zone[]): Html {
  const counts = new Map<string, number>();
  for (const name of zones.flatMap(({ warnings }) => warnings ?? [])) counts.set(name, (counts.get(name) ?? 0) + 1);
  const unknown = zones.some(({ warnings }) => warnings === null);
  const list = [...counts].sort((a, b) => b[1] - a[1]);
  return html`${list.length > 0 && html`<ul class="warnings">${list.map(([name, n]) => html`<li><strong>⚠︎ ${say.quote(name)}</strong> <span class="soft">${say(n > 1 ? '{n} zones sur {all}' : '{n} zone sur {all}', { n, all: zones.length })}</span></li>`)}</ul>`}
${unknown ? html`<p class="warn">${say('Impossible de vérifier les avertissements maritimes.')}</p>` : !list.length && html`<p class="ahead">${say('Aucun avertissement maritime en vigueur.')}</p>`}`;
}

const RIVER_NAME = 'Rimouski';
const RIVER_PORT = 'rimouski';
/** Page du fleuve : carte, marées, bouées de l'Observatoire et bulletins maritimes, d'amont en aval. */
export function riverPage(say: Say, origin: string, marine: Copy<Zone[]> | null, asked: string | null, now: number): string {
  const time = clock(say, 'America/Toronto', now);
  const [river, inland] = [RIVER, INLAND].map((ids) => zonesOf(marine?.data ?? [], ids, now)) as [Zone[], Zone[]];
  const port = asked && Object.hasOwn(PORTS, asked) ? asked : RIVER_PORT;
  const [, lon, lat] = PORTS[RIVER_PORT] as [string, number, number];
  const row = (zone: Zone) => html`<li><h3>${say.quote(capital(zone.name))}</h3>
${zone.warnings === null ? html`<p class="flag">${say('Avertissements inconnus')}</p>` : zone.warnings.map((name) => html`<p class="flag">${say.quote(name)}</p>`)}
${zone.wind ? html`<p${say.foreign}>${zone.wind}</p>` : html`<p>${say('Le bulletin ne donne pas le vent.')}</p>`}
${laterBlock(say, zone)}</li>`;
  const issued = [...river, ...inland].map((zone) => zone.issued as number);
  return layout(say, {
    origin, path: RIVER_PATH, title: `${say('Fleuve Saint-Laurent : météo maritime, vagues, glaces et marées')} – ${SITE}`,
    description: say('Vent, vagues, courants, glaces, marées et bouées du Saint-Laurent, de Montréal au golfe. Bulletins maritimes officiels.'),
    parts: [[say('Saint-Laurent'), [['carte', say('Carte')], ['maree', say('Marée')], ['bouees', say('Bouées')], ['bulletins', say('Météo maritime')]]]],
    body: html`<main class="place river">
<div class="whole">${search(say)}
<div class="title"><div><h1>${say('Le Saint-Laurent')}</h1><p class="soft">${say('De Montréal au golfe')}</p></div></div></div>
<div class="side"><section class="panel"><h2>${say('Avertissements maritimes')}</h2>
${marine?.failing && html`<p class="warn">${say('Environnement Canada ne répond pas. Un avertissement récent manque peut-être. Dernière lecture {when}.', { when: time.when(marine.at) })}</p>`}
${river.length ? warningsBlock(say, river) : html`<p class="warn">${say('Impossible de vérifier la météo maritime et ses avertissements.')}</p>`}</section>
<section class="panel"><h2>${say('Carte')}</h2>
<div id="carte" data-view="river" data-slug="${RIVER_PORT}" data-name="${RIVER_NAME}" data-lon="${lon}" data-lat="${lat}" data-zone="America/Toronto"><noscript>${say('La carte a besoin de JavaScript.')}</noscript></div></section>
<section id="maree" class="water panel"><h2>${say('Marée')}</h2>
<label class="pick"><span class="sr">${say('Port')}</span><select id="port" autocomplete="off">${Object.entries(PORTS).map(([id, [name]]) => html`<option value="${id}"${id === port && ' selected'}>${name}</option>`)}</select></label>
<div id="tide" data-port="${port}"><p class="soft">${say('Calcul de la marée…')}</p></div><div id="surge"></div></section>
<section id="bouees" class="water panel"><h2>${say('Bouées de l’Observatoire')}</h2>
<div id="buoys"><p class="soft">${say('Lecture des bouées…')}</p></div></section></div>
<div class="side">${river.length > 0 && html`<section id="bulletins" class="water zones panel"><h2>${say('Météo maritime')}</h2>
<p class="soft">${say('Bulletins officiels d’Environnement Canada, d’amont en aval, le plus récent émis {when}.', { when: time.when(Math.max(...issued)) })} ${say('Un nœud vaut 1,85 km/h.')} ${say('Une zone absente n’a pas de bulletin récent.')}</p>
<ul>${river.map(row)}</ul></section>`}
${inland.length > 0 && html`<section class="water zones panel"><h2>${say('Saguenay, lacs et Richelieu')}</h2><ul>${inland.map(row)}</ul></section>`}</div>
</main>`,
  });
}

/** Lettres de la source en anglais ; en français, l'ouest s'écrit O. */
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const LETTERS: Record<string, string> = { SW: 'SO', W: 'O', NW: 'NO' };
/** Municipalité la plus proche d'une bouée : son code ne dit rien au public. */
function nearestTo(at: Buoy['at']): { name: string; km: number } {
  const all = slugs().map(placeOf).filter((place) => place !== null).map((place) => ({ name: place.name, km: distance(at, place.at) }));
  return all.reduce((best, one) => (one.km < best.km ? one : best));
}
/** Fragment lu par public/app.js après la page : l'Observatoire répond parfois en plusieurs secondes. */
export function buoysBlock(say: Say, data: Buoy[], now: number): Html {
  const time = clock(say, 'America/Toronto', now);
  const date = new Intl.DateTimeFormat(say.locale, { timeZone: 'America/Toronto', dateStyle: 'long' });
  const live = data.filter(({ t }) => now - t < BUOY_FRESH);
  const last = Math.max(...data.map(({ t }) => t));
  const speed = (v: number) => say('{v} km/h', { v: say.number(v) });
  const row = (buoy: Buoy) => {
    const near = nearestTo(buoy.at);
    const point = buoy.from === null ? null : POINTS[Math.round(buoy.from / 45) % 8] as string;
    const wind = buoy.wind !== null && [say('vent {v}', { v: [speed(buoy.wind), say.direction(point && say.lang === 'fr' ? LETTERS[point] ?? point : point)].filter(Boolean).join(' ') }), buoy.gust !== null && say('rafales {v}', { v: say.number(buoy.gust) })].filter(Boolean).join(say(', '));
    const parts = [buoy.waves !== null && say('vagues de {v} m', { v: say.number(buoy.waves, 1) }), buoy.highest !== null && say('la plus haute {v} m', { v: say.number(buoy.highest, 1) }), wind, buoy.water !== null && say('eau à {v} °C', { v: say.number(buoy.water) }), buoy.air !== null && say('air à {v} °C', { v: say.number(buoy.air) })].filter(Boolean);
    return html`<li><strong>${say('Au large, à {km} km de {name}', { km: say.number(near.km), name: near.name })}</strong><p>${parts.length ? capital(parts.join(say(', '))) : say('Aucune mesure utilisable.')}</p>
<p class="soft">${say('Bouée {id}', { id: buoy.id })}. ${say('Mesuré {when}.', { when: now - buoy.t < BUOY_FRESH ? time.when(buoy.t) : say('le {date}', { date: date.format(buoy.t * 1000) }) })}</p></li>`;
  };
  const month = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', month: 'numeric' }).format(now * 1000));
  const winter = month >= 11 || month <= 4;
  return html`${live.length > 0 ? html`<ul>${live.map(row)}</ul>` : html`<p class="ahead">${say(winter ? 'Les bouées sont retirées de l’eau pour l’hiver.' : 'Aucune bouée n’envoie de mesure récente.')}</p>
${data.length > 0 && html`<p>${say('Dernière mesure : {date}.', { date: date.format(last * 1000) })}</p>
<details><summary>${say('Voir les dernières mesures')}</summary><ul>${data.map(row)}</ul></details>`}`}
<p class="soft">${say.rich('Bouées de {fisheries}, diffusées par l’{observatory}, {licence}. Mesures provisoires, sans contrôle de qualité.', {
    fisheries: link(BUOYS_PAGE, say('Pêches et Océans Canada')), observatory: link(`https://ogsl.ca/${say.official}/`, say('Observatoire global du Saint-Laurent')),
    licence: link(say.official === 'fr' ? 'https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada' : 'https://open.canada.ca/en/open-government-licence-canada', say('licence du gouvernement ouvert')) })}</p>`;
}

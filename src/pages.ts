// Pages rendues par le Worker : la météo est lisible dès la première réponse, même sans JavaScript.
import { bars, lines, moonDisc, span } from './chart.ts';
import { Html, html, icon } from './html.ts';
import { moonAt, moonEvents, nextFull } from './moon.ts';
import { zoneOf } from './places.ts';
import type { Place } from './places.ts';
import { NEAR, isGood } from './roads.ts';
import type { RoadEvent, Roads, Segment, Work } from './roads.ts';
import type { Copy } from './source.ts';
import { airAt, airRisk, alertsAt, currentAt, isRecent, outlook } from './weather.ts';
import type { Air, Alert, City, Hour, Part } from './weather.ts';
import { NEAR_WATER, PORTS } from './water.ts';
import type { Station, Turn, Zone } from './water.ts';

export const SITE = 'Météo simple';
const LICENCE = 'https://eccc-msc.github.io/open-data/fr/licence/';
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const number = (v: number, decimals = 0) => v.toLocaleString('fr-CA', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).replace(/^-(0(,0)?)$/, '$1').replace('-', '−');
export const degrees = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${number(v)}°`);

function clock(zone: string, now: number) {
  const format = (options: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('fr-CA', { timeZone: zone, ...options }); return (t: number) => f.format(t * 1000); };
  const [day, long, time, hour] = [format({ dateStyle: 'short' }), format({ weekday: 'long' }), format({ hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }), format({ hour: 'numeric', hourCycle: 'h23' })];
  const tomorrow = new Date(`${day(now)}T12:00:00Z`).getTime() / 1000 + 86400;
  const next = new Date(tomorrow * 1000).toISOString().slice(0, 10);
  return { time, soon: (t: number) => (day(t) === day(now) ? time(t) : `${day(t) === next ? 'demain' : long(t)} à ${time(t)}`), weekday: long, hour: (t: number) => `${Number.parseInt(hour(t), 10)} h`, when: (t: number) => `${day(t) === day(now) ? '' : `${long(t)} `}à ${time(t)}` };
}
type Clock = ReturnType<typeof clock>;

function layout({ title, description, path, origin, body, index = true }: { title: string; description: string; path: string; origin: string; body: Html; index?: boolean }): string {
  return html`<!DOCTYPE html>
<html lang="fr-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
${index ? html`<link rel="canonical" href="${origin}${path}">` : html`<meta name="robots" content="noindex">`}
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f161c" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-180.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/barlow-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/barlow-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<script type="module" src="/app.js"></script>
</head>
<body>
<header class="top"><a class="brand" href="/">${SITE}</a></header>
${body}
<footer>
<p>Données : <a href="${LICENCE}" rel="noopener">Environnement et Changement climatique Canada</a>. Noms de lieux : Ressources naturelles Canada, <a href="https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada" rel="noopener">licence du gouvernement ouvert</a>. Routes : ministère des Transports et de la Mobilité durable du Québec, données simplifiées, <a href="https://creativecommons.org/licenses/by/4.0/deed.fr" rel="noopener">licence CC-BY 4.0</a>. Cours d’eau : <a href="https://www.donneesquebec.ca/recherche/dataset/station-et-bassin-debit-niveau-grand-public" rel="noopener">Vigilance</a>, ministère de la Sécurité publique du Québec, données simplifiées, licence CC-BY 4.0. Fond de carte : Natural Earth.</p>
<p>Aucun compte, aucun témoin. L’accueil estime ta ville selon ta connexion Internet. Ta position exacte ne quitte pas ton appareil. Tes lieux et ta dernière ville y sont gardés : le serveur reçoit seulement leur nom, pour lire leur météo. La vidéo d’une caméra vient directement de Québec 511.</p>
</footer>
</body>
</html>`.text;
}

const search = (value = '') => html`<form class="search" action="/recherche" role="search">
<label class="sr" for="q">Ville ou village</label>
<div class="field">${icon('search')}<input id="q" name="q" type="search" value="${value}" placeholder="Ville ou village" autocomplete="off" autocapitalize="words" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="results" aria-autocomplete="list" required>
<button id="locate" type="button" hidden>${icon('locate')}<span>Ma position</span></button></div>
<ul id="results" role="listbox" aria-label="Lieux trouvés" hidden></ul>
<p id="search-state" class="soft" role="status"></p>
</form>`;

export interface Brief { slug: string; name: string; temp: number | null; sky: string | null; condition: string | null; alert: string | null }

/** Une ligne de la liste. public/app.js reçoit ce même fragment pour les favoris. */
export const briefRow = ({ slug, name, temp, sky, condition, alert }: Brief) => html`<li><a href="/${slug}">${icon(sky)}<span class="name">${name}${alert && html`<span class="flag">${capital(alert)}</span>`}</span><span class="soft">${condition}</span><b>${degrees(temp)}</b></a></li>`;

/** Météo du lieu du visiteur, à l'accueil. public/app.js reçoit ce même fragment pour la position de l'appareil. */
export function hereBlock(place: Place, city: Copy<City> | null, alerts: Copy<Alert[]> | null, now: number): Html {
  const time = clock(zoneOf(place.at), now);
  const current = city && currentAt(city.data, place.at, now);
  return html`<h2><a href="/${place.slug}">${place.name}</a></h2>
<p class="soft"><span id="here-how">Endroit estimé selon ta connexion Internet.</span> <button id="here-exact" type="button" hidden>Utiliser ma position</button></p>
${alertBlock(place, alerts, now, time)}
${city && current ? nowBlock(place, city.data, current, now, time, null) : html`<p class="blind">Température indisponible pour le moment.</p>`}
${city?.failing && html`<p class="warn">Environnement Canada ne répond pas. Dernière lecture ${time.when(city.at)}.</p>`}
<p><a class="more" href="/${place.slug}">Prévisions, routes et cours d’eau</a></p>
${mapBlock(place)}`;
}

/** La carte se remplit dans le navigateur, quand elle approche de l'écran : public/map.js. */
const mapBlock = (place: Place) => html`<section id="carte" data-slug="${place.slug}" data-name="${place.name}" data-lon="${place.at[0]}" data-lat="${place.at[1]}" data-zone="${zoneOf(place.at)}"><noscript>La carte a besoin de JavaScript.</noscript></section>`;

const unchecked = (hidden: boolean) => html`<p class="warn unchecked"${hidden && ' hidden'}>Impossible de vérifier les avis officiels pour ces lieux.</p>`;
export const homePage = (origin: string, cities: Brief[], sure: boolean, here: { slug: string; block: Html } | null) => layout({
  origin, path: '/', title: `${SITE} : la météo du Québec, sans détour`,
  description: 'Prévisions, avis officiels et radar pour toutes les municipalités du Québec. Sans compte.',
  body: html`<main>
<h1 class="lead">La météo du Québec, sans détour</h1>
<section id="favourites" hidden><div class="head"><h2>Tes lieux</h2><button id="arrange" class="link" type="button" aria-pressed="false">Modifier</button></div>${unchecked(true)}<ul class="cities"></ul></section>
${search()}
<p id="hint" class="soft" hidden>Ouvre un lieu et touche « Garder » : il t’attendra ici à ta prochaine visite.</p>
<section id="here" data-slug="${here?.slug ?? ''}"${here ? '' : html` hidden`}>${here?.block}</section>
<section><h2>Ailleurs au Québec</h2>${!sure && unchecked(false)}<ul class="cities">${cities.map(briefRow)}</ul></section>
</main>`,
});

export const searchPage = (origin: string, query: string, found: Place[]) => layout({
  origin, path: '/recherche', index: false, title: `Recherche – ${SITE}`, description: 'Recherche d’un lieu au Québec.',
  body: html`<main><h1 class="lead">Recherche</h1>${search(query)}
${found.length ? html`<ul class="cities plain">${found.map(({ slug, name, region }) => html`<li><a href="/${slug}"><span class="name">${name}</span><span class="soft">${region}</span></a></li>`)}</ul>`
    : html`<p>Aucun lieu trouvé pour « ${query} ».</p>`}</main>`,
});

export const messagePage = (origin: string, title: string, text: string) => layout({
  origin, path: '/', index: false, title: `${title} – ${SITE}`, description: text,
  body: html`<main><h1 class="lead">${title}</h1><p>${text}</p>${search()}</main>`,
});

const ALERT_CHECK = 15 * 60; // s : au-delà, l'absence d'avis n'est plus sûre
export const isChecked = (alerts: Copy<Alert[]> | null, now: number): boolean => Boolean(alerts && !alerts.failing && now - alerts.at < ALERT_CHECK);
export const official = ({ at: [lon, lat] }: Place) => `https://meteo.gc.ca/fr/location/index.html?coords=${lat},${lon}`;

export function cityPage(origin: string, place: Place, city: Copy<City> | null, alerts: Copy<Alert[]> | null, now: number, air: Air[] | null = null, roads: Roads | null = null, water: Water | null = null): string {
  const time = clock(zoneOf(place.at), now);
  const data = city?.data ?? null;
  const recent = data && isRecent(data, now) ? data : null;
  const current = data && currentAt(data, place.at, now);
  return layout({
    origin, path: `/${place.slug}`, title: `Météo ${place.name} : prévisions, avis et radar – ${SITE}`,
    description: `La météo à ${place.name} : température, prochaines heures, 7 jours, avis officiels et radar.`,
    body: html`<main data-slug="${place.slug}" data-name="${place.name}">
${search()}
<div class="title"><h1>${place.name}</h1><button id="star" type="button" aria-pressed="false" hidden>${icon('star')}<span>Garder</span></button></div>
${place.region && html`<p class="soft">${place.region}</p>`}
${alertBlock(place, alerts, now, time)}
${data && current ? nowBlock(place, data, current, now, time, air) : html`<p class="blind">Température indisponible pour le moment.</p>`}
${city?.failing && html`<p class="warn">Environnement Canada ne répond pas. Dernière lecture ${time.when(city.at)}.</p>`}
${recent ? forecastBlock(place, recent, now, time) : html`<h2>Prévisions</h2><p>Aucune prévision récente. <a href="${official(place)}" rel="noopener">Voir meteo.gc.ca</a></p>`}
<h2>Carte</h2>
${mapBlock(place)}
${roads && roadsBlock(roads, now, time)}
${water && waterBlock(water, time)}
</main>`,
  });
}

function alertBlock(place: Place, alerts: Copy<Alert[]> | null, now: number, time: Clock): Html {
  const active = alerts ? alertsAt(alerts.data, place.at, now) : [];
  const sure = isChecked(alerts, now);
  return html`<div class="alerts">${active.map((alert) => html`<details class="band ${alert.color}"><summary><strong>${capital(alert.name)}</strong>
<span class="tier">${[alert.colorName && `Niveau ${alert.colorName}`, alert.issued && `émis ${time.when(alert.issued)}`].filter(Boolean).join(', ')} <u>Lire l’avis</u></span></summary>
<p class="text">${alert.text ?? 'Le texte de cet avis manque. Lis-le sur meteo.gc.ca.'}</p><p class="tier">Avis d’Environnement Canada${alert.area && `, ${alert.area}`}</p></details>`)}</div>
${sure ? !active.length && html`<p class="soft">Aucun avis officiel en vigueur, vérifié ${time.when((alerts as Copy<Alert[]>).at)}.</p>`
    : html`<p class="warn">Impossible de vérifier les avis officiels. <a href="${official(place)}" rel="noopener">Voir meteo.gc.ca</a></p>`}`;
}

function nowBlock(place: Place, city: City, current: NonNullable<ReturnType<typeof currentAt>>, now: number, time: Clock, air: Air[] | null): Html {
  const { temp, sky, condition, wind, direction } = current.measured ? current.now : current.hour;
  const measured = current.measured ? current.now : null;
  const tile = (name: string | Html, label: string, value: Html | string, more: Html | string | null = null) => html`<div>${name instanceof Html ? name : icon(name)}<dt>${label}</dt><dd><b>${value}</b>${more && html` <span>${more}</span>`}</dd></div>`;
  // L'icône manque souvent la nuit ou sans observateur : la prévision de l'heure la remplace.
  const near = city.hours[0] ?? null;
  const ahead = isRecent(city, now) ? outlook(city.hours.filter(({ t }) => t > now)) : null;
  const quality = air && airAt(air, now);
  const uv = isRecent(city, now) ? city.days[0]?.day?.uv : null;
  const moon = moonAt(now);
  const rises = moonEvents(now, place.at);
  const date = new Intl.DateTimeFormat('fr-CA', { timeZone: zoneOf(place.at), day: 'numeric', month: 'long' });
  return html`<div class="now"><p class="temp">${degrees(temp)}</p>${icon(sky ?? near?.sky ?? null)}</div>
<p class="say">${condition ?? near?.condition}${measured?.feels != null && html`<span>Ressenti ${degrees(measured.feels)}</span>`}</p>
${ahead && html`<p class="ahead">${aheadText(ahead, now, time)}</p>`}
<p class="soft">${current.measured
    ? `Mesuré ${time.when(current.now.t)}, station ${current.now.station}${current.away >= 2 ? `, à ${number(current.away)} km` : ''}`
    : 'Prévision pour cette heure : aucune mesure récente à moins de 25 km'}</p>
<dl class="tiles">
${wind !== null && tile('wind', 'Vent', wind ? `${number(wind)} km/h${direction ? ` ${direction}` : ''}` : 'Calme', measured?.gust ? `rafales ${number(measured.gust)}` : null)}
${measured?.humidity != null && tile('humidity', 'Humidité', `${number(measured.humidity)} %`)}
${measured?.pressure != null && tile('pressure', 'Pression', `${number(measured.pressure, 1)} kPa`, measured.tendency)}
${city.sunrise && city.sunset && tile('sun', 'Soleil', html`<span class="times">${time.time(city.sunrise)}</span> <span class="times">à ${time.time(city.sunset)}</span>`)}
${uv && tile('uv', 'Indice UV', uv.split(', ')[0] ?? uv, uv.split(', ')[1] ?? null)}
${quality && tile('air', place.name === quality.station ? 'Qualité de l’air' : `Air, prévu à ${quality.station}`, quality.value > 10 ? '10+' : number(quality.value), `risque ${airRisk(quality.value)}`)}
${tile(moonDisc(moon.age), 'Lune', moon.name, html`${number(moon.lit * 100)} %${moon.name !== 'Pleine lune' && html` <span class="times">pleine le ${date.format(nextFull(now) * 1000)}</span>`}`)}
${rises.length > 0 && tile('moonrise', 'Lune : lever et coucher', html`${rises.map(({ t, rises: up }, i) => html`${i > 0 && ' '}<span class="times">${i ? (up ? 'lever' : 'coucher') : (up ? 'Lever' : 'Coucher')} ${time.soon(t)}</span>`)}`)}
</dl>`;
}

function aheadText(ahead: NonNullable<ReturnType<typeof outlook>>, now: number, time: Clock): string {
  // Au-delà de 12 h, l'heure seule serait ambiguë : à 22 h 45, « vers 22 h » veut dire demain.
  const near = (t: number) => `${t - now > 12 * 3600 ? `${time.weekday(t)} ` : ''}vers ${time.hour(t).replace(/^0 h$/, 'minuit').replace(/^12 h$/, 'midi')}`;
  if (!ahead.wet) return `Pas de précipitations probables d’ici ${near(ahead.until).replace('vers ', '')}.`;
  const { kind, from, then, change } = ahead;
  const start = from === null ? capital(kind) : `${capital(kind)} probable${/s$/.test(kind) ? 's' : ''} ${near(from)}`;
  if (change === null) return from === null ? `${start} pour les 24 prochaines heures.` : `${start}.`;
  return then ? `${start}, puis ${then} ${near(change)}.` : `${start}, ${/^vers/.test(near(change)) ? 'jusque' : 'jusqu’à'} ${near(change)}.`;
}

const VIEWS = [['temp', 'Température'], ['rain', 'Précipitations'], ['wind', 'Vent']] as const;
/** Une seule mesure à la fois. Le choix se fait en CSS : il marche sans JavaScript. */
function hoursBlock(hours: Hour[], time: Clock): Html {
  const plain = (v: number) => number(v);
  const feels = hours.some(({ feels: v }) => v !== null);
  const gusts = hours.some(({ gust }) => gust !== null);
  const words = ({ condition, temp, feels: felt, chance, wind, gust, direction }: Hour) => [
    condition, `${number(temp)} degré${Math.abs(temp) >= 2 ? "s" : ""}`, felt !== null && `ressenti ${number(felt)}`, chance !== null && `${number(chance)} % de probabilité de précipitations`,
    wind !== null && `vent ${number(wind)} km/h ${direction ?? ''}`.trim(), gust !== null && `rafales ${number(gust)}`,
  ].filter(Boolean).join(', ');
  return html`<section class="hourly"><h2>Prochaines heures</h2>
<fieldset class="views"><legend class="sr">Mesure affichée</legend>${VIEWS.map(([id, name], i) => html`<label><input class="sr" type="radio" name="mesure" value="${id}"${i === 0 && ' checked'}><span>${name}</span></label>`)}</fieldset>
<div class="hours" tabindex="0" role="region" aria-label="Prochaines heures"><ul>${hours.map((hour) => html`<li><span class="soft">${time.hour(hour.t)}</span>${icon(hour.sky)}<span class="sr">${words(hour)}</span><span class="from" aria-hidden="true">${hour.direction}</span></li>`)}</ul>
${lines('temp', hours.map(({ temp }) => temp), hours.map((hour) => hour.feels), degrees)}
${bars('rain', hours.map(({ chance }) => chance), (v) => `${number(v)} %`)}
${lines('wind', hours.map(({ wind }) => wind), hours.map(({ gust }) => gust), plain, 0)}</div>
<p class="key soft small of-temp">${feels ? 'En pointillé : température ressentie.' : 'Température de l’air.'}</p>
<p class="key soft small of-rain">Probabilité de précipitations.</p>
<p class="key soft small of-wind">Vent en km/h${gusts && '. En pointillé : rafales'}.</p></section>`;
}

function forecastBlock(place: Place, city: City, now: number, time: Clock): Html {
  const hours = city.hours.filter(({ t }) => t > now);
  const temps = city.days.flatMap(({ day, night }) => [day?.temp ?? null, night?.temp ?? null]).filter((v) => v !== null);
  const [low, high] = [Math.min(...temps), Math.max(...temps)];
  const row = ({ day, night }: { day?: Part; night?: Part }) => {
    const main = (day ?? night) as Part;
    const [a, b] = [day?.temp ?? null, night?.temp ?? null];
    const amounts = main.amounts.length ? main.amounts : (night?.amounts ?? []).map((amount) => `${amount} la nuit`);
    return html`<details><summary><span class="name">${capital(main.name)}</span>${icon(main.sky)}<span class="mid"><span class="soft">${main.short}</span>${amounts.length > 0 && html`<span class="amount">${capital(amounts.join(', '))}</span>`}${a !== null && b !== null && span(Math.min(a, b), Math.max(a, b), low, high)}</span><b>${degrees(main.temp)}</b><span class="soft low">${day && night && html`<span class="sr">nuit </span>${degrees(night.temp)}`}</span></summary>
<p>${main.text}</p>${day && night && html`<p><strong>${capital(night.name)} : </strong>${night.text}</p>`}</details>`;
  };
  return html`${hours.length > 0 && hoursBlock(hours, time)}
<h2>Prochains jours</h2>
<div class="days">${city.days.map(row)}</div>
<p class="soft">${city.normals && html`Normales de saison : ${degrees(city.normals.high)} le jour, ${degrees(city.normals.low)} la nuit. `}Bulletin officiel${place.stationDistance >= 5 || place.stationName !== place.name ? ` de ${place.stationName}, à ${number(place.stationDistance)} km` : ''}, émis ${time.when(city.issued)}.</p>`;
}

const MOST_ROADS = 5; // lignes visibles d'abord
const CAMERAS = 6;
/** Au Québec, les routes vont de 100 à 399. Le reste est une autoroute. */
const roadName = (route: string) => (/^[1-3]\d\d$/.test(route) ? `route ${route}` : /^\d+$/.test(route) ? `autoroute ${route}` : route);
const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);

function roadsText({ segments, events, season }: Roads): string {
  const closed = events?.filter((event) => event.closed).length ?? 0;
  const bad = segments?.filter((segment) => !isGood(segment)).length ?? 0;
  const care = `Prudence sur ${bad} ${plural(bad, 'tronçon', 'tronçons')} sur ${segments?.length ?? 0}.`;
  if (closed) return `${closed} ${plural(closed, 'fermeture', 'fermetures')} à moins de ${NEAR} km.${bad ? ` ${care}` : ''}`;
  if (!segments) return 'État des routes inconnu pour le moment.';
  if (!segments.length) return season ? `Québec 511 ne suit aucune route à moins de ${NEAR} km.` : 'Québec 511 publie l’état des routes en hiver seulement.';
  if (!bad) return 'Chaussée dégagée et bonne visibilité.';
  return bad === segments.length ? 'Prudence sur toutes les routes suivies.' : care;
}

export type Text = [head: string, text: string, more: string];
/** Textes d'une route, d'un avertissement ou de travaux : les mêmes dans la liste et sur la carte. */
export function roadTexts(now: number, time: Clock = clock('America/Toronto', now)) {
  // Loin dans le temps, le jour de la semaine ne suffit plus.
  const date = new Intl.DateTimeFormat('fr-CA', { timeZone: 'America/Toronto', dateStyle: 'long' });
  const when = (t: number) => (Math.abs(t - now) < 6 * 86400 ? time.when(t) : `le ${date.format(t * 1000)}`);
  return {
    segment: ({ route, from, to, surface, sightCode, sight, drifts, since }: Segment): Text => [
      [surface || 'État inconnu', sightCode !== 'B' && `visibilité ${sight.toLowerCase() || 'inconnue'}`, drifts && 'lames de neige'].filter(Boolean).join(', '),
      `${capital(roadName(route))}, ${from} – ${to}`, since ? `Mis à jour ${when(since)}` : ''],
    event: ({ route, what, where, cause, detour, since }: RoadEvent): Text => [
      [what || 'Avertissement', roadName(route)].filter(Boolean).join(', '), where,
      [cause, detour && `Détour : ${detour}`, since && `Depuis ${when(since).replace(/^à /, '')}`].filter(Boolean).join('. ')],
    work: ({ route, text, from, to }: Work): Text => [
      [from && from > now ? 'Travaux à venir' : 'Travaux', roadName(route)].filter(Boolean).join(', '), text,
      [from && from > now && `À partir de : ${when(from)}`, to && `Fin prévue ${when(to)}`].filter(Boolean).join('. ')],
  };
}

function roadsBlock(roads: Roads, now: number, time: Clock): Html {
  const { segments, events, works, cameras } = roads;
  const row = ([head, text, more]: Text) => html`<li><strong>${head}</strong><p>${text}</p>${more && html`<p class="soft">${more}</p>`}</li>`;
  const texts = roadTexts(now, time);
  const [segment, event, work] = [(one: Segment) => row(texts.segment(one)), (one: RoadEvent) => row(texts.event(one)), (one: Work) => row(texts.work(one))];
  const first = [...(events ?? []).filter(({ closed }) => closed).map(event), ...(segments ?? []).filter((one) => !isGood(one)).map(segment)];
  const notes = [...(events ?? []).filter(({ closed }) => !closed).map(event), ...(works ?? []).map(work)];
  const good = (segments ?? []).filter(isGood).map(segment);
  const fold = (title: string, rows: Html[]) => rows.length > 0 && html`<details><summary>${title} <span class="soft">${rows.length}</span></summary><ul>${rows}</ul></details>`;
  return html`<h2>Routes</h2>
<section class="roads"><p class="ahead">${roadsText(roads)}</p>
${!roads.sure && html`<p class="warn">Certaines fermetures ou certains travaux manquent peut-être pour le moment.</p>`}
${first.length > 0 && html`<ul>${first.slice(0, MOST_ROADS)}</ul>`}
${fold('Autres tronçons à surveiller', first.slice(MOST_ROADS))}
${fold('Tronçons dégagés', good)}
${fold('Travaux et avertissements', notes)}
${fold('Caméras de circulation', cameras.slice(0, CAMERAS).map(({ id, name }) => html`<li><a data-camera="${id}" href="https://www.quebec511.info/Carte/Fenetres/FenetreVideo.html?id=${id}" rel="noopener">${name}</a></li>`))}
<p class="soft">À moins de ${NEAR} km${roads.at !== null && `, lu ${time.when(roads.at)}`}. Avant de partir, vérifie sur <a href="https://www.quebec511.info/fr/" rel="noopener">Québec 511</a>.</p></section>`;
}

export interface Water { stations: (Station & { away: number })[] | null; zone: Zone | null; port: string | null;
  marine: boolean; // faux : le bulletin maritime n'a pas pu être lu
  stationsAt: number | null; marineAt: number | null } // heure de la dernière copie, si la source ne répond plus

const measured = ({ level, flow }: Station) => [flow !== null && `débit ${number(flow, flow < 10 ? 1 : 0)} m³/s`, level !== null && `niveau ${number(level, 2)} m`].filter(Boolean).join(', ');
export const stationText = (station: Station, now: number): Text => {
  const time = clock('America/Toronto', now);
  return [station.name || 'Cours d’eau', station.where, `${capital(measured(station))}, mesuré ${time.when(station.t)}${station.by ? `. Mesure : ${station.by}` : ''}`];
};

function waterBlock({ stations, zone, port, marine, stationsAt, marineAt }: Water, time: Clock): Html | false {
  if (stations && !stations.length && !zone && !port && marine) return false;
  const flooding = stations?.filter(({ state }) => ['minor', 'medium', 'major'].includes(state)) ?? [];
  const watched = stations?.filter(({ state }) => state === 'watch') ?? [];
  const normal = stations?.filter(({ state }) => state === 'normal') ?? [];
  const names = (list: Station[]) => list.map(({ name, label }) => `${name} : ${label.toLowerCase()}`).join('. ');
  // Un état inconnu ne devient jamais « normal ».
  const lead = !stations ? 'Niveau des cours d’eau inconnu pour le moment.' : flooding.length ? `${names(flooding)}.` : watched.length ? `${names(watched)}.`
    : normal.length ? 'Niveaux normaux là où l’état est connu.' : null;
  return html`<h2>${zone || port ? 'Fleuve et cours d’eau' : 'Cours d’eau'}</h2>
<section class="water">${lead && html`<p class="ahead">${lead}</p>`}
${stationsAt !== null && html`<p class="warn">Vigilance ne répond pas. Dernière lecture ${time.when(stationsAt)}.</p>`}
${stations && stations.length > 0 && html`<ul>${stations.map((station) => html`<li><strong><i class="water-${station.state}"></i>${station.name}</strong> <span class="soft">${station.label}</span><p>${capital(measured(station))}</p>
<p class="soft">${station.where}, à ${station.away < 1 ? 'moins de 1' : number(station.away)} km. Mesuré ${time.when(station.t)}.${station.url && html` <a href="${station.url}" rel="noopener">Voir sur Vigilance</a>`}</p></li>`)}</ul>
<p class="soft">Une station par cours d’eau, la plus préoccupante d’abord, à moins de ${NEAR_WATER} km.</p>`}
${port && html`<h3>Marée</h3><div id="tide" data-port="${port}"><p class="soft">Calcul de la marée…</p></div>`}
${!marine && html`<p class="warn">Impossible de vérifier la météo maritime et ses avertissements.</p>`}
${zone && marineBlock(zone, marineAt, time)}</section>`;
}

const marineBlock = (zone: Zone, old: number | null, time: Clock) => html`<h3>Météo maritime</h3>
${old !== null && html`<p class="warn">Environnement Canada ne répond pas. Un avertissement récent manque peut-être. Dernière lecture ${time.when(old)}.</p>`}
${zone.warnings === null ? html`<p class="warn">Impossible de vérifier les avertissements maritimes.</p>` : zone.warnings.map((name) => html`<p class="warn">⚠︎ ${name}</p>`)}
<p>${zone.wind || 'Le bulletin ne donne pas le vent.'}</p>
<details><summary>Temps, température et jours suivants</summary>
${zone.weather && html`<p>${zone.weather}</p>`}${zone.air && html`<p>${zone.air}</p>`}
${zone.next.map(({ name, text }) => html`<p><strong>${name} : </strong>${text}</p>`)}</details>
<p class="soft">Bulletin officiel de la zone ${zone.name}${zone.issued && `, émis ${time.when(zone.issued)}`}${zone.period && `. Période : ${zone.period.replace(/\.$/, '').toLowerCase()}`}. Un nœud vaut 1,85 km/h.</p>`;

/** Fragment lu par public/app.js après la page : le calcul d'une marée prend quelques secondes. */
export function tideBlock(port: string, turns: Turn[] | null, sea: { t: number; water: number | null; waves: number | null; ice: number | null } | null, now: number): Html {
  const [name, lon, lat] = PORTS[port] as [string, number, number];
  const time = clock(zoneOf([lon, lat]), now);
  const coming = turns?.findIndex(({ t }) => t > now) ?? -1;
  const next = turns && coming >= 0 ? turns.slice(coming, coming + 3) : [];
  const round = (t: number) => Math.round(t / 600) * 600; // aux 10 min : l'heure est une estimation
  const rows = next.map((turn, i) => {
    const before = turns?.[coming + i - 1];
    return html`<li><strong>${turn.high ? 'Pleine mer' : 'Basse mer'}</strong> vers ${time.when(round(turn.t)).replace(/^à /, '').replace(' à ', ', ')}${before && html` <span class="soft">${turn.high ? 'monte' : 'baisse'} de ${number(Math.abs(turn.height - before.height), 1)} m</span>`}</li>`;
  });
  // Un état de la mer de plus de 2 h n'est plus « maintenant ».
  const state = sea && Math.abs(now - sea.t) < 2 * 3600 && [sea.water !== null && `eau à ${number(sea.water)} °C`, sea.waves !== null && `vagues de ${number(sea.waves, 1)} m`, sea.ice !== null && (sea.ice < 0.05 ? 'pas de glace' : `glace sur ${number(sea.ice * 100)} % de la surface`)].filter(Boolean).join(', ');
  return html`${next[0] ? html`<p class="ahead">La mer ${next[0].high ? 'monte' : 'baisse'}.</p><ul>${rows}</ul>` : html`<p>Marée indisponible pour le moment.</p>`}
${state && html`<p>Au large, prévu maintenant : ${state}.</p>`}
<p class="soft">${name}. Heures estimées à environ 30 min près, d’après un modèle d’Environnement Canada. Ne sert pas à la navigation.</p>`;
}

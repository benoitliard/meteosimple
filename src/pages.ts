// Pages rendues par le Worker : la météo est lisible dès la première réponse, même sans JavaScript.
import { bars, lines, moonDisc, span } from './chart.ts';
import { Html, html, icon } from './html.ts';
import { moonAt } from './moon.ts';
import { zoneOf } from './places.ts';
import type { Place } from './places.ts';
import type { Copy } from './source.ts';
import { airAt, airRisk, alertsAt, currentAt, isRecent, outlook } from './weather.ts';
import type { Air, Alert, City, Hour, Part } from './weather.ts';

export const SITE = 'Météo simple';
const LICENCE = 'https://eccc-msc.github.io/open-data/fr/licence/';
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const number = (v: number, decimals = 0) => v.toLocaleString('fr-CA', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).replace(/^-(0(,0)?)$/, '$1').replace('-', '−');
export const degrees = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${number(v)}°`);

function clock(zone: string, now: number) {
  const format = (options: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('fr-CA', { timeZone: zone, ...options }); return (t: number) => f.format(t * 1000); };
  const [day, long, time, hour] = [format({ dateStyle: 'short' }), format({ weekday: 'long' }), format({ hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }), format({ hour: 'numeric', hourCycle: 'h23' })];
  return { time, weekday: long, hour: (t: number) => `${Number.parseInt(hour(t), 10)} h`, when: (t: number) => `${day(t) === day(now) ? '' : `${long(t)} `}à ${time(t)}` };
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
<p>Données : <a href="${LICENCE}" rel="noopener">Environnement et Changement climatique Canada</a>. Noms de lieux : Ressources naturelles Canada, <a href="https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada" rel="noopener">licence du gouvernement ouvert</a>. Fond de carte : Natural Earth.</p>
<p>Aucun compte, aucun témoin. Ta position ne quitte pas ton appareil. Tes lieux y sont gardés aussi : le serveur reçoit seulement leur nom, pour lire leur météo.</p>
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

export const homePage = (origin: string, cities: Brief[]) => layout({
  origin, path: '/', title: `${SITE} : la météo du Québec, sans détour`,
  description: 'Prévisions, avis officiels et radar pour toutes les municipalités du Québec. Sans compte.',
  body: html`<main>
<h1 class="lead">La météo du Québec, sans détour</h1>
${search()}
<section id="favourites" hidden><h2>Tes lieux</h2><ul class="cities"></ul></section>
<section><h2>Ailleurs au Québec</h2><ul class="cities">${cities.map(briefRow)}</ul></section>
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
export const official = ({ at: [lon, lat] }: Place) => `https://meteo.gc.ca/fr/location/index.html?coords=${lat},${lon}`;

export function cityPage(origin: string, place: Place, city: Copy<City> | null, alerts: Copy<Alert[]> | null, now: number, air: Air[] | null = null): string {
  const time = clock(zoneOf(place.at), now);
  const data = city?.data ?? null;
  const recent = data && isRecent(data, now) ? data : null;
  const current = data && currentAt(data, place.at, now);
  return layout({
    origin, path: `/${place.slug}`, title: `Météo ${place.name} : prévisions, avis et radar – ${SITE}`,
    description: `La météo à ${place.name} : température, prochaines heures, 7 jours, avis officiels et radar.`,
    body: html`<main data-slug="${place.slug}" data-name="${place.name}">
${search()}
<div class="title"><h1>${place.name}</h1><button id="star" type="button" aria-pressed="false" hidden>${icon('star')}<span class="sr">Garder ce lieu</span></button></div>
${place.region && html`<p class="soft">${place.region}</p>`}
${alertBlock(place, alerts, now, time)}
${data && current ? nowBlock(place, data, current, now, time, air) : html`<p class="blind">Température indisponible pour le moment.</p>`}
${city?.failing && html`<p class="warn">Environnement Canada ne répond pas. Dernière lecture ${time.when(city.at)}.</p>`}
${recent ? forecastBlock(place, recent, now, time) : html`<h2>Prévisions</h2><p>Aucune prévision récente. <a href="${official(place)}" rel="noopener">Voir meteo.gc.ca</a></p>`}
<h2>Radar</h2>
<section id="radar" data-lon="${place.at[0]}" data-lat="${place.at[1]}"><noscript>Le radar a besoin de JavaScript.</noscript></section>
</main>`,
  });
}

function alertBlock(place: Place, alerts: Copy<Alert[]> | null, now: number, time: Clock): Html {
  const active = alerts ? alertsAt(alerts.data, place.at, now) : [];
  const sure = alerts && !alerts.failing && now - alerts.at < ALERT_CHECK;
  return html`<div class="alerts">${active.map((alert) => html`<details class="band ${alert.color}"><summary><strong>${capital(alert.name)}</strong>
<span class="tier">${[alert.colorName && `Niveau ${alert.colorName}`, alert.issued && `émis ${time.when(alert.issued)}`].filter(Boolean).join(', ')} <u>Lire l’avis</u></span></summary>
<p class="text">${alert.text ?? 'Le texte de cet avis manque. Lis-le sur meteo.gc.ca.'}</p><p class="tier">Avis d’Environnement Canada${alert.area && `, ${alert.area}`}</p></details>`)}</div>
${sure ? !active.length && html`<p class="soft">Aucun avis officiel en vigueur, vérifié ${time.when(alerts.at)}.</p>`
    : html`<p class="warn">Impossible de vérifier les avis officiels. <a href="${official(place)}" rel="noopener">Voir meteo.gc.ca</a></p>`}`;
}

function nowBlock(place: Place, city: City, current: NonNullable<ReturnType<typeof currentAt>>, now: number, time: Clock, air: Air[] | null): Html {
  const { temp, sky, condition, wind, direction } = current.measured ? current.now : current.hour;
  const measured = current.measured ? current.now : null;
  const tile = (name: string | Html, label: string, value: Html | string, more: string | null = null) => html`<div>${name instanceof Html ? name : icon(name)}<dt>${label}</dt><dd><b>${value}</b>${more && html` <span>${more}</span>`}</dd></div>`;
  // L'icône manque souvent la nuit ou sans observateur : la prévision de l'heure la remplace.
  const near = city.hours[0] ?? null;
  const ahead = isRecent(city, now) ? outlook(city.hours.filter(({ t }) => t > now)) : null;
  const quality = air && airAt(air, now);
  const uv = isRecent(city, now) ? city.days[0]?.day?.uv : null;
  const moon = moonAt(now);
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
${tile(moonDisc(moon.age), 'Lune', moon.name, `${number(moon.lit * 100)} %`)}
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

// Vraies réponses d'Environnement Canada, lues le 24 décembre 2026. Aucun appel réseau.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { find } from '../public/search.js';
import { html } from '../src/html.ts';
import { cityPage, hereBlock } from '../src/pages.ts';
import { moonAt } from '../src/moon.ts';
import { placeOf, slugs, zoneOf } from '../src/places.ts';
import { isOffered, nextTimes, parseRun, parseTimes, tileUrl } from '../src/radar.ts';
import { feltAt, airAt, airStation, alertsAt, amountsOf, currentAt, hazardOf, kindOf, outlook, parseAir, iqaAt, iqaLevel, parseIqa, parseAlerts, parseCity } from '../src/weather.ts';

const read = (name) => readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8');
const city = parseCity(read('city.json'));
const now = city.now.t + 600;

test('bulletin : heures, jours et mesure', () => {
  assert.equal(city.hours.length, 24);
  assert.ok(city.days.length >= 6);
  assert.ok(city.days.every(({ day, night }) => (day ?? night).text));
  assert.equal(city.now.station, 'Aéroport int. Lesage de Québec');
  assert.ok(city.now.at[0] < -71 && city.now.at[1] > 46);
});

test('bulletin vide ou cassé : une erreur, jamais une page fausse', () => {
  assert.throws(() => parseCity('{}'));
  assert.throws(() => parseAlerts('{}'));
});

test('maintenant : la mesure proche, sinon la prévision, sinon rien', () => {
  assert.equal(currentAt(city, placeOf('quebec').at, now).measured, true);
  assert.equal(currentAt(city, placeOf('gaspe').at, now).measured, false);
  assert.equal(currentAt(city, placeOf('quebec').at, now + 5 * 86400), null);
});

test('avis : seulement ceux qui touchent le lieu, et jamais un avis terminé', () => {
  const raw = JSON.parse(read('alerts.json'));
  const alerts = parseAlerts(JSON.stringify(raw));
  assert.equal(alerts.length, raw.features.filter(({ properties }) => properties.status_en !== 'ended').length);
  const square = (color, x) => ({ name: color, color, expires: now + 60, shape: [[[[x, 0], [x + 2, 0], [x + 2, 2], [x, 2], [x, 0]]]] });
  const list = [square('yellow', 0), square('red', 0), square('orange', 10)];
  assert.deepEqual(alertsAt(list, [1, 1], now).map(({ color }) => color), ['red', 'yellow']);
  assert.deepEqual(alertsAt(list, [1, 1], now + 120), []);
});

test('lieux : chaque adresse mène à un bulletin proche', () => {
  assert.ok(slugs().length > 1000);
  for (const slug of slugs()) assert.ok(placeOf(slug), slug);
  assert.equal(placeOf('montreal-nord').stationName, 'Montréal');
  assert.equal(placeOf('constructor'), null);
  assert.equal(zoneOf(placeOf('les-iles-de-la-madeleine').at), 'America/Halifax');
  assert.equal(zoneOf(placeOf('blanc-sablon').at), 'America/Blanc-Sablon');
});

test('recherche : accents, tirets et abréviations', () => {
  const places = slugs().map(placeOf);
  assert.equal(find(places, 'quebec', 5)[0].slug, 'quebec');
  assert.equal(find(places, 'st irenee', 5)[0].slug, 'saint-irenee');
  assert.equal(find(places, 'éboulements', 5)[0].slug, 'les-eboulements');
  assert.deepEqual(find(places, '  ', 5), []);
});

test('radar : heures et tuiles', () => {
  const times = parseTimes('<Dimension name="time" units="ISO8601">2026-12-24T18:00:00Z/2026-12-24T21:00:00Z/PT6M</Dimension>');
  assert.equal(times.length, 16);
  assert.equal(times.at(-1), Date.parse('2026-12-24T21:00:00Z') / 1000);
  assert.match(tileUrl(times[0], [0, 0]), /bbox=-9000000,6400000,-8300000,7100000&width=700&height=700/);
  assert.match(tileUrl(times[0], null), /bbox=-9000000,5000000,-6200000,7100000&width=1120&height=840/);
  assert.throws(() => parseTimes('<x/>'));
});

test('page : textes échappés, et une panne des avis est dite', () => {
  assert.equal(html`<b>${'<script>'}</b>`.text, '<b>&lt;script&gt;</b>');
  const copy = { data: city, at: now, failing: false };
  assert.match(cityPage(SAY.fr, 'https://x', placeOf('quebec'), copy, null, now), /Impossible de vérifier les avis/);
  assert.match(cityPage(SAY.fr, 'https://x', placeOf('quebec'), copy, { data: [], at: now, failing: false }, now), /Aucun avis officiel en vigueur/);
  assert.match(cityPage(SAY.fr, 'https://x', placeOf('quebec'), null, null, now), /Température indisponible/);
  assert.match(hereBlock(SAY.fr, placeOf('quebec'), copy, null, now).text, /id="heures".*id="jours"/s); // à l'accueil, sans clic
});

test('quantités : la fourchette officielle, et rien quand la phrase est nuancée', () => {
  const amounts = (...given) => amountsOf(...given).map(SAY.fr.amount);
  const field = (kind, value, unit) => ({ name: { fr: kind }, amount: { value: { fr: value }, units: { fr: unit } } });
  assert.deepEqual(amounts('Pluie. Hauteur prévue de 10 à 20 mm. Maximum 4.', field('pluie', 15, 'mm')), ['10 à 20 mm de pluie']);
  assert.deepEqual(amounts('Neige. Accumulation de 2 cm par endroits.', field('neige', 2, 'cm')), ['2 cm de neige par endroits']);
  assert.deepEqual(amounts('Pluie. Accumulation de neige de 2 à 4 cm.', field('pluie', 5, 'mm')), ['environ 5 mm de pluie', '2 à 4 cm de neige']);
  assert.deepEqual(amounts('Pluie se changeant en neige. Accumulation de neige et de grésil de 5 à 10 cm.', field('pluie', 2, 'mm')), ['environ 2 mm de pluie', '5 à 10 cm de neige et de grésil']);
  assert.deepEqual(amounts('Accumulation de neige et de grésil de 5 cm.', field('neige', 5, 'cm')), ['5 cm de neige et de grésil']);
  assert.deepEqual(amounts('Hauteur prévue de 15 mm sauf 40 mm sur le secteur sud.', field('pluie', 15, 'mm')), []);
  assert.deepEqual(amounts('Ensoleillé.', undefined), []);
});

test('prochains jours : la quantité sous chaque jour, le jour et la nuit ensemble', () => {
  const part = (name, ...amounts) => ({ name, amounts, uv: null, temp: 0, sky: 'snow', short: null, text: '' });
  const snow = (size, kind = 'neige') => ({ kind, size, unit: 'cm', about: false, spread: false });
  const said = { ...city, issued: now, days: [{ day: part('Aujourd’hui', snow('2 à 4')), night: part('Ce soir et cette nuit', snow('5 à 10', 'neige et de grésil')) }, { day: part('Mardi'), night: part('Mardi soir et nuit') }] };
  const text = hereBlock(SAY.fr, placeOf('quebec'), { data: said, at: now, failing: false }, null, now).text;
  assert.equal(text.match(/class="fall/g)?.length, 1); // rien n'est inventé pour mardi
  assert.match(text, /class="fall snow" dir="ltr">7–14 <small>cm/);
  assert.match(text, /2 à 4 cm de neige, 5 à 10 cm de neige et de grésil la nuit/);
});

test('prochaines heures : début, fin et changement de type', () => {
  const hours = (...list) => list.map(([condition, chance], i) => ({ t: i * 3600, condition, kind: kindOf(condition), chance }));
  assert.deepEqual(outlook(hours(['Nuageux', 0], ['Faible neige', 80], ['Nuageux', 10])), { wet: true, kind: 'neige', from: 3600, then: null, change: 7200 });
  assert.deepEqual(outlook(hours(['Pluie', 100], ['Neige', 100])), { wet: true, kind: 'pluie', from: null, then: 'neige', change: 3600 });
  assert.deepEqual(outlook(hours(['Nuageux', 0], ['Possibilité d’averses', 40])), { wet: false, until: 3600 });
  assert.equal(outlook(hours(['Averses de neige', 70]))?.kind, 'neige');
  assert.equal(outlook(hours(['Nuageux', null])), null);
  assert.equal(outlook([]), null);
});

test('air : la publication la plus récente, et seulement près d’une ville couverte', () => {
  const row = (publication_datetime, forecast_datetime, aqhi) => ({ properties: { location_name_fr: 'Montréal', publication_datetime, forecast_datetime, aqhi } });
  const air = parseAir(JSON.stringify({ features: [row('2026-12-24T11:00:00Z', '2026-12-25T00:00:00Z', 5), row('2026-12-24T22:00:00Z', '2026-12-25T00:00:00Z', 2), { properties: { location_name_fr: 'Montréal' } }] }));
  assert.equal(airAt(air, Date.parse('2026-12-25T00:10:00Z') / 1000)?.value, 2);
  assert.equal(airAt(air, Date.parse('2026-12-26T00:10:00Z') / 1000), null);
  assert.equal(airStation(placeOf('laval').at), 'EHHUN');
  assert.equal(airStation(placeOf('gaspe').at), null);
});

test('air : indice du Québec, mesuré, récent et proche', () => {
  const t = Date.parse('2026-12-26T16:00:00Z');
  const row = (NOM_STATION, LONGITUDE, LATITUDE, IQA, DATE_HEURE = t) => ({ attributes: { NOM_STATION, LONGITUDE, LATITUDE, IQA, DATE_HEURE } });
  const rows = parseIqa(JSON.stringify({ features: [row('Sherbrooke', -71.8827, 45.4144, 17), row('Saint-Faustin', -74.4808, 46.035, -99), row('Saguenay', -71.18, 48.43, 60, t - 9 * 3600e3)] }));
  assert.equal(rows.length, 2);
  const at = (slug) => iqaAt(rows, placeOf(slug).at, t / 1000 + 1800);
  assert.equal(at('sherbrooke').value, 17);
  assert.equal(at('saguenay').kind, 'late');
  assert.equal(at('gaspe').kind, 'none');
  assert.deepEqual([25, 26, 50, 51].map(iqaLevel), ['Bonne', 'Acceptable', 'Acceptable', 'Mauvaise']);
  assert.throws(() => parseIqa('{"features":[]}'));
});

test('lune : phases connues', () => {
  const at = (iso) => moonAt(Date.parse(iso) / 1000);
  assert.equal(at('2024-04-08T18:21:00Z').name, 'Nouvelle lune'); // éclipse totale de soleil
  assert.equal(at('2025-03-14T06:55:00Z').name, 'Pleine lune'); // éclipse totale de lune
  assert.ok(Math.abs(at('2025-03-14T06:55:00Z').age - 180) < 1);
  assert.equal(at('2025-03-10T12:00:00Z').name, 'Gibbeuse croissante');
});

test('radar prévu : seuls les calculs récents sont offerts', () => {
  const run = Date.parse('2026-12-25T03:36:00Z') / 1000;
  assert.equal(parseRun('<Dimension name="reference_time" units="ISO8601" default="2026-12-25T03:36:00Z" x="0">'), run);
  assert.equal(nextTimes(run).at(-1), run + 4320);
  assert.ok(isOffered(run, run - 360, nextTimes(run - 360)[0]));
  assert.ok(!isOffered(run, run - 3600, nextTimes(run - 3600)[0]) && !isOffered(run, run, run + 60) && !isOffered(run, run + 360, run + 1080));
  assert.match(tileUrl(run + 720, [0, 0], run), /Extrapolation.*dim_reference_time=2026-12-25T03:36:00Z/);
});

test('prochains jours : chaque date tombe sur le jour nommé par le bulletin', () => {
  const page = cityPage(SAY.fr, 'https://x', placeOf('quebec'), { data: city, at: now, failing: false }, null, now);
  const shown = [...page.matchAll(/<summary><span class="name">(\S+)[^<]*<small class="soft">([^<]+)<\/small>/g)];
  assert.equal(shown.length, city.days.length);
  const dates = shown.map((_, i) => new Date((Math.floor((city.issued - 9 * 3600) / 86400) + i) * 86400_000));
  const as = (options, date) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'UTC', ...options }).format(date);
  let named = 0;
  shown.forEach(([, name, date], i) => {
    assert.equal(date, as({ day: 'numeric', month: 'short' }, dates[i]));
    if (/di$|^dimanche/i.test(name)) { named += 1; assert.equal(name.toLowerCase(), as({ weekday: 'long' }, dates[i])); }
  });
  assert.ok(named >= 4);
});

test('température ressentie calculée quand la source se tait', () => {
  assert.equal(feltAt(1, 23, 80), -4);
  assert.equal(feltAt(-20, 30, null), -33); // table d'Environnement Canada
  assert.equal(feltAt(30, 10, 70), 41); // humidex
  for (const [temp, wind, humidity] of [[15, 40, 90], [1, 2, 80], [1, null, null], [25, 10, null], [22, 10, 20]]) assert.equal(feltAt(temp, wind, humidity), null);
});

test('vent variable ou calme : jamais le code « VR », et zéro plutôt que rien', () => {
  assert.deepEqual([SAY.fr.direction('VR'), SAY.ar.direction('VR'), SAY.fr.direction('NE')], ['', '', 'NE']);
  const raw = JSON.parse(read('city.json'));
  const [first] = (raw.properties ?? raw.features[0].properties).hourlyForecastGroup.hourlyForecasts;
  first.wind = { speed: { value: { en: 'Calm', fr: 'Calme' } } };
  const [hour] = parseCity(JSON.stringify(raw)).hours;
  assert.deepEqual([hour.wind, hour.gust], [0, null]);
});

test('grésil et verglas : l’icône et le mot viennent du texte, et un risque reste un risque', () => {
  for (const [condition, icon, word] of [
    ['Neige mêlée de grésil', 'snowPellets', '+ grésil'], ['Grésil', 'pellets', 'Grésil'], ['Grésil mêlé de neige', 'pellets', 'Grésil'],
    ['Grésil mêlé de pluie verglaçante', 'freezing', 'Verglas'], ['Pluie verglaçante', 'freezing', 'Verglas'],
    ['Neige mêlée de grésil. Risque de pluie verglaçante ', 'snowPellets', 'Verglas ?'],
    ['Possibilité d\'averses de neige. Risque de bruine verglaçante', null, 'Verglas ?'],
    ['Possibilité de pluie verglaçante', 'freezing', 'Verglas ?'], ['Neige. Risque de grésil', null, 'Grésil ?'],
    ['Neige parfois forte et poudrerie', 'blowing', 'Poudrerie'], ['Poudrerie basse', 'blowing', 'Poudrerie'], ['Neige mêlée de grésil et poudrerie', 'snowPellets', 'Poudrerie'],
    ['Neige et poudrerie. Risque de bruine verglaçante', 'blowing', 'Verglas ?'],
    ['Neige ou grésil', 'snowPellets', 'Grésil ?'], ['Pluie verglaçante intermittente ou pluie', 'freezing', 'Verglas'], ['Pluie parfois forte. Risque d\'orages', null, 'Orage ?'],
    ['Orage avec grêle', 'storm', 'Grêle'], ['Orage avec pluie', 'storm', 'Orage'], ['Tornade', 'tornado', 'Tornade'], ['Nuage en entonnoir', 'tornado', 'Trombe'],
    ['Blizzard', 'blowing', 'Blizzard'], ['Quasi blizzard', 'blowing', 'Poudrerie'], ['Bancs de brouillard', null, 'Brouillard'], ['Brume', null, 'Brume'], ['Brume sèche', null, null],
    ['Fumée', null, 'Fumée'], ['Tempête de poussière', null, 'Poussière'], ['Cristaux de glace', null, 'Cristaux'], ['Bruine intermittente mêlée de pluie', null, 'Bruine'],
    ['Possibilité d\'averses ou bruine', null, null], ['Possibilité d\'averses de pluie ou de neige fondante', null, 'Fondante'], ['Pluie', null, null],
    ['Brouillard verglaçant', null, 'Brouillard'], ['Neige', null, null], [null, null, null],
  ]) assert.deepEqual(hazardOf(condition), { icon, word }, String(condition));
});

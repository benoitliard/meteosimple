// Quatre langues : aucun texte oublié, aucun trou perdu, aucun mot français resté sur une page traduite.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CLOUD_LEVELS } from '../public/sky.js';
import { DARK_LEVELS } from '../public/dark.js';
import { SIGNS } from '../public/spring.js';
import { SMOKE_LEVELS } from '../public/smoke.js';
import { BIRDS } from '../public/birds.js';
import { outagesBlock } from '../src/outages.ts';
import { TEXTS as BROWSER } from '../public/texts.js';
import { SAY, clock, languageOf } from '../src/lang.ts';
import { moonAt } from '../src/moon.ts';
import { curiousBlock } from '../src/curious.ts';
import { weekBlock } from '../src/history.ts';
import { TOWARDS, easeOf, heightOf, nightBlock } from '../src/night.ts';
import { MOUNTAINS, skiBlock } from '../src/ski.ts';
import { buoysBlock, cityPage, helpersPage, hereBlock, homePage, installPage, riverPage, roadTexts, searchPage, skiPage, supportBlock, tideBlock } from '../src/pages.ts';
import { placeOf } from '../src/places.ts';
import { TEXTS as SERVER } from '../src/texts.ts';
import { airRisk, kindOf, parseAlerts, parseCity } from '../src/weather.ts';

const file = (...path) => readFileSync(join(import.meta.dirname, '..', ...path), 'utf8');
const OTHERS = ['en', 'es', 'ar'];

/** Textes donnés à `name(…)` dans un fichier. La condition d'un choix « a ? b : c » n'en est pas un. */
function textsOf(code, name) {
  const found = [];
  for (const { index, 0: start } of code.matchAll(new RegExp(`(?<![\\w$])${name}\\(`, 'g'))) {
    let [depth, quote, first] = [0, '', ''];
    for (const c of code.slice(index + start.length)) {
      if (quote) { if (c === quote) quote = ''; } else if (c === "'" || c === '`') quote = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (!depth--) break; } else if (c === ',' && !depth) break;
      first += c;
    }
    const literals = [...first.matchAll(/'([^']*)'/g)].map(([, text]) => text);
    const compared = [...first.matchAll(/===\s*'([^']*)'/g)].map(([, text]) => text);
    found.push(...literals.filter((text) => !compared.includes(text)));
  }
  return found;
}
const holes = (text) => [...text.matchAll(/\{\w+\}/g)].map(([hole]) => hole).sort().join();

test('dictionnaires : trois traductions par texte, avec les mêmes trous', () => {
  for (const table of [SERVER, BROWSER]) for (const [text, words] of Object.entries(table)) {
    assert.equal(words.length, 3, text);
    for (const word of words) { assert.ok(word, text); assert.equal(holes(word), holes(text), `${text} → ${word}`); }
  }
});

test('dictionnaires : aucun texte du code n’y manque', () => {
  const server = ['pages.ts', 'index.ts', 'map.ts', 'lang.ts', 'curious.ts', 'night.ts', 'ski.ts', 'fortnight.ts', 'avalanche.ts', 'rink.ts'].flatMap((name) => ['say', 'say\\.rich', 'fold'].flatMap((call) => textsOf(file('src', name), call)));
  const browser = ['app.js', 'map.js', 'basemap.js', 'camera.js'].flatMap((name) => textsOf(file('public', name), 'tr'));
  assert.ok(server.length > 150 && browser.length > 70, `${server.length} et ${browser.length}`);
  assert.deepEqual(server.filter((text) => text && !Object.hasOwn(SERVER, text)), []);
  assert.deepEqual(browser.filter((text) => text && !Object.hasOwn(BROWSER, text)), []);
  // Textes choisis dans une liste, puis traduits plus loin.
  const lists = [...file('public', 'map.js').matchAll(/^const (?:LAYERS|RIVER_LAYERS|ICE_LEVELS|DIRECTIONS|TOWARDS)[^\n]*|^  (?:radar|roads|smoke|water|satellite): \[\[.*$|(?<=note: )'[^']+'/gm)].flatMap(([line]) => [...line.matchAll(/'([^']*)'/g)].map(([, text]) => text)).filter((text) => !/^[a-z]+(-[a-z]+)?$/.test(text) || ['du nord'].includes(text));
  lists.push(...[...BIRDS, ...SIGNS].map(([, text]) => text));
  lists.push(...[...SMOKE_LEVELS, ...CLOUD_LEVELS, ...DARK_LEVELS].map(([, text]) => text));
  assert.ok(lists.length > 20, String(lists.length));
  assert.deepEqual(lists.filter((text) => !Object.hasOwn(BROWSER, text)), []);
  const dynamic = [...Array.from({ length: 60 }, (_, i) => moonAt(1.79e9 + i * 43200).name), ...[1, 5, 8, 11].map((v) => `risque ${airRisk(v)}`),
    ...['Pluie', 'Neige', 'Pluie verglaçante', 'Orages', 'Grésil', 'Pluie et neige', 'Précipitations'].map(kindOf).filter(Boolean),
    ...[...file('src', 'water.ts').matchAll(/'((?:État|En|Inondation) [^']+)'/g)].map(([, text]) => text)];
  dynamic.push(...TOWARDS, ...[5, 20, 60].map(heightOf), ...['Mercure', 'Vénus', 'Mars', 'Jupiter', 'Saturne'], ...[-3, 0].map((magnitude) => easeOf({ name: 'Mars', height: 30, magnitude })), ...[...CLOUD_LEVELS, ...DARK_LEVELS].map(([, text]) => text));
  assert.deepEqual(dynamic.filter((text) => !Object.hasOwn(SERVER, text)), []);
});

/** Une donnée de chaque sorte, pour que chaque phrase de la section soit lue. */
const CURIOUS = (now) => ({
  records: [{ at: [-71.22, 46.82], name: 'Québec', since: 1875, high: { value: 8, year: 1964 }, low: { value: -33, year: 1980 } }], snowRecords: [{ at: [-71.22, 46.82], most: { value: 40, year: 1969 } }], high: 9,
  ground: [{ at: [-71.22, 46.82], cm: 30, change: 12 }],
  days: [0, 1, 2, 3, 4].map((i) => now + i * 86400), models: [{ rival: 'gdps', run: now, temps: [1, 2, 3, 4, 5], rains: [0, 3, 12, null, null] }, { rival: 'geml', run: now, temps: [2, 2, 2, 2, null], rains: null }, { rival: 'rdps', run: now, temps: [2, 2, null, null, null], rains: [1, 5, null, null, null] }],
});
const NIGHT = (now) => ({ kp: Array.from({ length: 24 }, (_, i) => ({ t: Math.floor(now / 10800) * 10800 + i * 10800, kp: 5 })), clouds: [20, 90], auroraClouds: [20, 90, null] });
const OUTAGES = (now) => ({ t: now, list: [['équipe au travail', 'bris d’équipement'], ['travaux assignés', 'mauvais temps'], ['équipe en route', 'végétation'], [null, null]].map(([state, cause], i) => ({ at: placeOf('quebec').at, clients: i + 1, since: now - 3600 * (1 + i * 60), until: i ? now + 86400 * 3 * i : null, state, cause })) });
const each = (value) => MOUNTAINS.map(() => value);
const SKI = (now) => ({ t: now + 3600, temps: each(-8), winds: each(22), soon: now, later: now, snowSoon: each(0.7), snowLater: each(14), ground: [{ at: [-71.39, 47.03], cm: 60, change: 0 }] });
test('pages : traduites, sans mot français hors des textes marqués', () => {
  const raw = file('test', 'fixtures', 'city.json');
  const quebec = placeOf('quebec');
  for (const lang of OTHERS) {
    const say = SAY[lang];
    const city = parseCity(raw, 'en');
    const now = city.now.t + 600;
    const roads = { segments: [], events: [], works: [], cameras: [], sure: false, season: true, at: now };
    const water = { stations: null, zone: null, port: 'rimouski', marine: false, stationsAt: null, marineAt: null };
    const pages = [cityPage(say, 'https://x', quebec, { data: city, at: now, failing: true }, null, now, null, roads, water, { humidity: null, pressure: null, sight: { km: 16.09, most: true, away: 9 }, ceiling: { value: 'none', away: 0.4 }, yesterday: { high: 6, low: -0.9, away: 9 } }), homePage(say, 'https://x', [], false, null), searchPage(say, 'https://x', 'zzz', []), tideBlock(say, 'rimouski', null, null, now).text, supportBlock(say, 'https://x').text,
      helpersPage(say, 'https://x'), installPage(say, 'https://x'), curiousBlock(say, quebec, CURIOUS(now), now).text, nightBlock(say, quebec, NIGHT(now), now).text, weekBlock(say, quebec, [{ id: '1', name: 'X', at: quebec.at, days: [{ day: '2026-12-24', high: 2, low: -3, gust: 40, rain: 4.5, snow: 12, hours: 24 }] }], now).text, weekBlock(say, quebec, [], now).text, outagesBlock(say, placeOf('sherbrooke'), OUTAGES(now), now).text, outagesBlock(say, quebec, OUTAGES(now), now).text, outagesBlock(say, quebec, null, now).text, skiBlock(say, quebec.at, SKI(now), now).text, skiPage(say, 'https://x', SKI(now), now), hereBlock(say, quebec, { data: city, at: now, failing: false }, null, now, null, roads, water).text, riverPage(say, 'https://x', null, null, now), buoysBlock(say, [{ id: 'IML-7', t: now - 60, at: [-66.2, 49.24], wind: 20, gust: 30, from: 270, air: 5, water: 4, waves: 1, highest: 2 }], now).text];
    for (const page of pages) {
      const visible = page.replace(/<head>.*<\/head>/s, '').replace(/<footer.*<\/footer>/s, '').replace(/<ul class="langs".*?<\/ul>/gs, '').replace(/<option.*?<\/option>/gs, '').replace(/<bdi lang="fr">.*?<\/bdi>/gs, '').replace(/<[^>]+>/g, ' ').replace(/Météo simple|Québec|Montréal/g, '');
      assert.doesNotMatch(visible, /[àçèêùœ]|\b(?:avis|aucun|vent|neige|pluie|nuit|jour|météo|routes?|prévisions?)\b/i, `${lang} : ${visible.match(/.{0,40}(?:[àçèêùœ]|\b(?:avis|aucun|vent|neige|pluie|nuit|jour|météo|routes?|prévisions?)\b).{0,40}/i)?.[0]}`);
      assert.doesNotMatch(visible, /\{\w+\}|undefined|NaN/);
    }
    assert.match(pages[0], new RegExp(`<html lang="${lang}`));
    assert.match(pages[0], new RegExp(`href="/${lang}"`));
    assert.match(pages[0], /hreflang="x-default" href="https:\/\/x\/quebec"/);
  }
});

test('menu : le même sur toutes les pages', () => {
  const menuOf = (page) => page.match(/<nav id="menu".*?<\/nav>/s)[0];
  for (const [say, home] of [[SAY.fr, '/'], [SAY.en, '/en']]) {
    for (const page of [skiPage(say, 'https://x', null, 1.8e9), helpersPage(say, 'https://x'), installPage(say, 'https://x')]) {
      const menu = menuOf(page);
      for (const id of ['heures', 'jours', 'quatorze', 'carte', 'soir']) assert.match(menu, new RegExp(`<li><a data-part="${id}" href="${home}#${id}">`));
      assert.match(menu, /<li hidden><a data-part="maree"/); // connue seulement avec le lieu
    }
    assert.match(menuOf(skiPage(say, 'https://x', null, 1.8e9)), /ski"? aria-current="page">/);
  }
});

test('avis : jamais traduit, seulement marqué', () => {
  const raw = file('test', 'fixtures', 'alerts.json');
  const [alert] = parseAlerts(raw, 'en');
  const all = [{ ...alert, shape: [[[[-80, 40], [-60, 40], [-60, 60], [-80, 60], [-80, 40]]]], expires: 2e9, text: 'Heavy snow <now>.' }];
  const page = cityPage(SAY.ar, '', placeOf('quebec'), null, { data: all, at: 1.8e9, failing: false }, 1.8e9);
  assert.match(page, /<p class="text" lang="en" dir="ltr">Heavy snow &lt;now&gt;\.<\/p>/);
});

test('routes : un texte publié en français reste français, et le dit', () => {
  const event = { route: '138', what: 'Fermeture', where: 'Tunnel', cause: 'Inondation', detour: null, since: null, closed: true };
  const en = roadTexts(SAY.en, 1.8e9).event(event);
  assert.deepEqual([en.head, en.of, en.headOf], ['Closed, Route 138', 'fr', undefined]);
  assert.equal(roadTexts(SAY.en, 1.8e9).event({ ...event, what: 'Entrave nouvelle' }).headOf, 'fr');
});

test('adresses et heures : une forme par langue', () => {
  assert.deepEqual(['/laval', '/en/laval', '/ar', '/entrelacs'].map((path) => { const { say, path: rest } = languageOf(path); return `${say.lang} ${rest}`; }), ['fr /laval', 'en /laval', 'ar /', 'fr /entrelacs']);
  const now = Date.parse('2026-12-26T12:00:00Z') / 1000;
  const at = (lang, hours) => clock(SAY[lang], 'America/Toronto', now).around(now + hours * 3600);
  assert.equal(at('en', 5), 'around noon');
  assert.equal(at('es', 6), 'hacia las 13 h');
  assert.equal(clock(SAY.en, 'America/Toronto', now).when(now), 'at 7:00\u00a0am');
});

test('navigateur : chaque fichier se lit sans erreur de syntaxe', () => {
  const files = readdirSync(join(import.meta.dirname, '..', 'public')).filter((name) => name.endsWith('.js'));
  assert.ok(files.length > 10);
  for (const name of files) execFileSync(process.execPath, ['--check', join(import.meta.dirname, '..', 'public', name)], { stdio: 'pipe' });
});

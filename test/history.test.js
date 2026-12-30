// Historique : les vraies requêtes, sur une base SQLite en mémoire. Aucun appel réseau.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';
import { collect, dayOf, fallenAround, missing, parseReadings, pastOf, pressureBlock, pressuresOf, recentBlock, recentOf, weekBlock, weekOf } from '../src/history.ts';
import { steady } from '../src/weather.ts';

const HOUR = 3600;
const NOW = Date.parse('2026-12-26T15:25:00Z') / 1000;
const HERE = [-70.5, 47.44];
/** Le strict nécessaire de D1. */
function memory() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_historique.sql', import.meta.url), 'utf8'));
  const prepare = (sql, values = []) => ({ bind: (...next) => prepare(sql, next), all: async () => ({ results: db.prepare(sql).all(...values) }) });
  return { prepare, batch: (list) => Promise.all(list.map((one) => one.all())), count: (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n };
}
const feature = (id, at, properties) => ({ geometry: { coordinates: at }, properties: { 'msc_id-value': id, 'stn_nam-value': `S${id}`, ...properties } });
const hourOf = (url) => Date.parse(new URL(url).searchParams.get('datetime')) / 1000;
/** 120 stations ; la première est ici et a une température qui dépend de l'heure. */
const source = async (url) => JSON.stringify({ features: Array.from({ length: 120 }, (_, i) => feature(String(i), i ? [-60, 50 + i / 100] : HERE, { air_temp: (hourOf(url) / HOUR) % 24, max_air_temp_pst1hr: (hourOf(url) / HOUR) % 24 + 0.5, pcpn_amt_pst1hr: 0.5, max_wnd_spd_10m_pst1hr: 40 })) });

test('relevé : les doublons se complètent, une panne d’appareil est écartée', () => {
  const [one, ...rest] = parseReadings(JSON.stringify({ features: [feature('1', HERE, { air_temp: 2, rel_hum: 140 }), feature('1', HERE, { air_temp: 9, mslp: 1002 }), feature('2', HERE, { air_temp: 2, 'air_temp-qa': 0 })] }));
  assert.deepEqual([one.values.temp, one.values.humidity, one.values.pressure, rest.length], [2, null, 1002, 0]);
  assert.throws(() => parseReadings('{}'));
});

test('jour climatique : 6 h UTC ferme la veille', () => {
  assert.deepEqual(['06:00', '07:00'].map((hour) => dayOf(Date.parse(`2026-12-26T${hour}:00Z`) / 1000)), ['2026-12-25', '2026-12-26']);
  assert.deepEqual(missing(new Set([NOW - 1500]), NOW).map((t) => (NOW - 1500 - t) / HOUR), [1, 2, 3, 4]);
});

test('historique : heures manquées reprises, bilan du jour complet, deux relevés identiques sans effet', async () => {
  const db = memory();
  for (let i = 0; i < 9; i++) await collect(db, NOW, source);
  assert.deepEqual([db.count('reads'), db.count('hours'), db.count('days')], [36, 36 * 120, 120]);
  const days = await pastOf(db, HERE, '2026-12-20', '2026-12-26', false);
  assert.deepEqual(days.days.map((one) => ({ ...one })), [{ day: '2026-12-25', high: 23.5, low: 0, gust: 40, rain: 12, snow: null, hours: 24 }]);
  assert.equal(days.station.name, 'S0');
  assert.equal((await pastOf(db, HERE, '2026-12-26', '2026-12-26', true)).hours.length, 9);
  assert.equal((await pastOf(db, [-79, 48], '2026-12-20', '2026-12-26', false)).station, null);
});

test('historique : une panne n’est pas notée comme lue ; une vieille heure presque vide, oui', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = memory();
  await collect(db, NOW, async () => { throw new Error('panne'); });
  await collect(db, NOW, async () => '{"features":[]}');
  assert.equal(db.count('reads'), 0);
  for (let i = 0; i < 9; i++) await collect(db, NOW, source);
  await collect(db, NOW, async () => '{"features":[]}');
  assert.deepEqual([db.count('reads'), db.count('hours')], [40, 36 * 120]);
});

test('historique : après un an, seuls les bilans restent', async () => {
  const db = memory();
  for (let i = 0; i < 9; i++) await collect(db, NOW, source);
  await collect(db, NOW + 400 * 24 * HOUR, source);
  assert.deepEqual([db.count('hours'), db.count('days')], [4 * 120, 120]);
});

test('derniers jours : bilans complets seulement, station la plus proche, trou dit comme tel', async () => {
  const db = memory();
  for (let i = 0; i < 9; i++) await collect(db, NOW, source);
  const list = await weekOf(db, NOW);
  assert.deepEqual([list.length, list[0].days.map(({ day }) => day)], [120, ['2026-12-25']]);
  const half = memory(); // 32 heures lues : il en manque une au 25 décembre
  for (let i = 0; i < 8; i++) await collect(half, NOW, source);
  assert.deepEqual([half.count('days'), (await weekOf(half, NOW)).length], [120, 0]);
  const day = (name, more) => ({ day: name, high: 2.4, low: -7.6, gust: null, rain: 9.5, snow: null, hours: 24, ...more });
  const place = placeOf('baie-saint-paul');
  const week = [{ id: 'b', name: 'LOIN', at: [-70.3, 47.5], days: [day('2026-12-25')] }, { id: 'a', name: 'BAIE-ST-PAUL', at: place.at, days: [day('2026-12-25'), day('2026-12-24', { rain: null })] }];
  const text = weekBlock(SAY.fr, place, week, NOW).text;
  assert.match(text, /Hier<\/th><td>2<\/td><td>[-−]8<\/td><td>9,5<\/td><\/tr>/);
  assert.match(text, /24<\/th>.*<td>–<\/td><\/tr>/);
  assert.ok(!/Rafale|Neige au sol|Loin/.test(text));
  assert.match(weekBlock(SAY.fr, place, [], NOW).text, /Aucune station/);
  // Juste après minuit, le dernier bilan n'est pas encore celui d'hier.
  assert.ok(!weekBlock(SAY.fr, place, week, Date.parse('2026-12-27T05:30:00Z') / 1000).text.includes('Hier'));
});

test('pression : la courbe dit si elle monte, et se tait sans mesure récente', async () => {
  const db = memory();
  const rising = async (url) => source(url).then((body) => { const all = JSON.parse(body); all.features[0].properties.mslp = 1000 + (hourOf(url) - NOW) / HOUR; return JSON.stringify(all); });
  for (let i = 0; i < 12; i++) await collect(db, NOW, rising);
  const list = await pressuresOf(db, NOW);
  assert.ok(list.length === 1 && list[0].points.length === 48 && list[0].points.at(-1)[1] < 100.01);
  const place = { ...placeOf('baie-saint-paul'), at: HERE };
  assert.match(pressureBlock(SAY.fr, place, list, NOW).text, /100,0 kPa à 10 h\. Elle monte : 0,3 kPa de plus en 3 h\./);
  assert.equal(pressureBlock(SAY.fr, place, list, NOW + 6 * HOUR).text, '');
  assert.equal(pressureBlock(SAY.fr, place, null, NOW).text, '');
});

test('relevé : un sol nu vaut 0 cm, et un pluviomètre simple ne dit rien par temps froid', () => {
  const values = (properties) => parseReadings(JSON.stringify({ features: [feature('1', HERE, properties)] }))[0].values;
  const snow = (cm, quality) => values({ air_temp: -3, avg_snw_dpth_pst5mts: cm, 'avg_snw_dpth_pst5mts-qa': quality }).snow;
  assert.deepEqual([snow(-1, 0), snow(0, 0), snow(12, 100), snow(12, 0), snow(-40, 0)], [0, 0, 12, null, null]);
  const rain = (properties) => values(properties).rain;
  assert.deepEqual([rain({ air_temp: -3, rnfl_amt_pst1hr: 0 }), rain({ air_temp: 6, rnfl_amt_pst1hr: 4 }), rain({ air_temp: -3, pcpn_amt_pst1hr: 2, rnfl_amt_pst1hr: 0 })], [null, 4, 2]);
});

const END = NOW - 1500; // 15 h UTC, 10 h au Québec
/** 51 heures : `make(i)` donne température, rafale, eau et neige, i heures avant la fin. */
const past = (name, away, make) => ({ name, at: [HERE[0], HERE[1] + away / 111], hours: Array.from({ length: 51 }, (_, i) => [END - (50 - i) * HOUR, ...make(50 - i)]) });
const here = { ...placeOf('baie-saint-paul'), at: HERE };
const cells = (text, name) => { const [, row] = new RegExp(`${name}(.*?)</tr>`).exec(text) ?? []; return row && [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, value]) => value); };

test('24 et 48 heures : neige, eau, rafale et température, chacune à la station la plus proche qui la mesure', async () => {
  const list = [
    past('PRES', 2, (i) => [-i / 10, null, null, null]),
    past('LOIN (AUT)', 20, (i) => [-4, i === 30 ? 80 : 40, i < 10 ? 2 : 0, i < 10 ? 14 - i : i > 24 ? 0 : 2]),
  ];
  const { text } = recentBlock(SAY.fr, here, list, NOW);
  assert.deepEqual(cells(text, 'Neige au sol'), ['+12 cm', '+14 cm']);
  assert.deepEqual(cells(text, 'Eau tombée'), ['20 mm', '20 mm']);
  assert.deepEqual(cells(text, 'Plus forte rafale'), ['40 km/h', '80 km/h']);
  assert.deepEqual(cells(text, 'Température'), ['−2° à 0°', '−5° à 0°']);
  assert.match(text, /surtout de la neige/);
  assert.match(text, /station Loin, à 20 km/);
  assert.match(text, /Mesuré jusqu’à 10 h\./);
  assert.equal(text.match(/<rect/g).length, 10);
  assert.ok(!/a atteint|NaN|undefined/.test(text));
  for (const say of [SAY.en, SAY.es, SAY.ar]) assert.ok(!/Neige|Eau tombée|rafale|Température|Mesur|[{}]/.test(recentBlock(say, here, list, NOW).text), say.lang);
});

test('24 et 48 heures : la neige partie au vent est dite, un trou reste un tiret, et rien d’ancien', () => {
  const blown = past('ICI', 0, (i) => [-4, 60, i > 30 ? null : 1, i === 6 ? 24 : 2]);
  const { text } = recentBlock(SAY.fr, here, [blown], NOW);
  assert.match(text, /a atteint 24 cm, samedi vers 4 h\./);
  assert.deepEqual(cells(text, 'Neige au sol'), ['+22 cm', '+22 cm']); // la hausse, même si le vent a tout repris
  assert.deepEqual(cells(text, 'Eau tombée'), ['24 mm', null].map((v) => v ?? '–'));
  assert.match(text, /Station Ici, à 0 km\./);
  assert.equal(recentBlock(SAY.fr, here, [blown], NOW + 4 * HOUR).text, '');
  assert.equal(recentBlock(SAY.fr, here, null, NOW).text, '');
  const dry = recentBlock(SAY.fr, here, [past('ICI', 0, () => [20, 10, 0, 0])], NOW).text;
  assert.deepEqual([cells(dry, 'Eau tombée'), /Neige|<svg/.test(dry)], [['0 mm', '0 mm'], false]);
});

test('24 et 48 heures : la vraie requête donne les heures dans l’ordre', async () => {
  const db = memory();
  for (let i = 0; i < 12; i++) await collect(db, NOW, source);
  const list = await recentOf(db, NOW);
  assert.equal(list.length, 120);
  assert.deepEqual(cells(recentBlock(SAY.fr, here, list, NOW).text, 'Eau tombée'), ['12 mm', '24 mm']);
});

test('derniers jours : une station trouée laisse sa place à la suivante', () => {
  const days = (count) => Array.from({ length: count }, (_, i) => ({ day: `2026-12-${25 - i}`, high: 1, low: 0, gust: null, rain: 0, snow: null, hours: 24 }));
  const week = [{ id: 'a', name: 'TROUEE', at: HERE, days: days(3) }, { id: 'b', name: 'PLEINE', at: [HERE[0], HERE[1] + 0.1], days: days(7) }];
  assert.match(weekBlock(SAY.fr, here, week, NOW).text, /Pleine/);
});

test('historique : le MCP saute aussi une station trouée', async () => {
  const db = memory();
  const holes = async (url) => { const all = JSON.parse(await source(url)); const [one] = all.features; all.features.push(feature('voisine', [HERE[0], HERE[1] + 0.1], { ...one.properties, 'msc_id-value': 'voisine', 'stn_nam-value': 'Svoisine' })); if ((hourOf(url) / HOUR) % 2) all.features.shift(); return JSON.stringify(all); };
  for (let i = 0; i < 12; i++) await collect(db, NOW, holes);
  assert.equal((await pastOf(db, HERE, '2026-12-25', '2026-12-25', true)).station.name, 'Svoisine');
});

test('autour : chaque station parle pour elle-même, jusqu’à 50 km, et sans neige ni eau elle ne dit rien', () => {
  const wet = () => [-4, 30, 1, 5];
  const found = fallenAround(HERE, [past('LOIN', 45, wet), past('TROP LOIN', 55, wet), past('PRES', 5, () => [-4, 30, null, null]), past('ICI', 10, wet)], NOW);
  assert.deepEqual(found.map(({ name }) => name), ['Ici', 'Loin']);
  assert.deepEqual([found[0].snow.values, found[0].water.values, found[0].water.mostly], [[0, 0], [24, 48], 'snow']);
});

test('pression : moins de 0,1 kPa en 3 h, c’est stable, en haut comme dans la courbe', () => {
  const points = (change) => Array.from({ length: 48 }, (_, i) => [NOW - (47 - i) * HOUR, i > 44 ? 101 + change * (i - 44) / 3 : 101]);
  const text = (change) => pressureBlock(SAY.fr, placeOf('laval'), [{ name: 'ICI', at: placeOf('laval').at, points: points(change) }], NOW).text;
  assert.match(text(0.06), /Stable depuis 3 h/);
  assert.match(text(-0.2), /Elle descend : 0,2 kPa/);
  assert.ok(steady(0.09) && !steady(0.1) && !steady(-0.3) && !steady(null));
});

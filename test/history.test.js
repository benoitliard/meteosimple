// Historique : les vraies requêtes, sur une base SQLite en mémoire. Aucun appel réseau.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';
import { collect, dayOf, missing, parseReadings, pastOf, pressureBlock, pressuresOf, weekBlock, weekOf } from '../src/history.ts';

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

// Historique : les vraies requêtes, sur une base SQLite en mémoire. Aucun appel réseau.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { collect, dayOf, missing, parseReadings, pastOf } from '../src/history.ts';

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

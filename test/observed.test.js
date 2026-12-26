// Codes et valeurs lus dans les relevés du 26 décembre 2026, comparés aux bulletins d'aviation de la même heure.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ceilingOf, dailyUrl, hourlyUrl, observedAt, parseDaily, parseHourly } from '../src/observed.ts';

const sky = (...layers) => Object.fromEntries(layers.flatMap(([code, height], i) => [[`cld_amt_code_${i + 1}`, code], [`cld_bas_hgt_${i + 1}`, height]]));
const T = Date.parse('2026-12-26T13:00:00Z') / 1000;
const body = (properties, t = '2026-12-26T13:00:00.000Z') => JSON.stringify({ features: [{ geometry: { coordinates: [-71.39, 46.79, 70] }, properties: { 'date_tm-value': t, ...properties } }] });
const at = [-71.2, 46.8];

test('plafond : première couche qui couvre plus de la moitié du ciel', () => {
  assert.equal(ceilingOf(sky([38, 1010], [32, 1220])), 1010); // BKN033 OVC040
  assert.equal(ceilingOf(sky([34, 310], [34, 430], [33, 700])), 430); // SCT010 BKN014 OVC023
  assert.equal(ceilingOf(sky([1, 1010], [4, 1980])), 1980); // FEW033 OVC066
  assert.equal(ceilingOf(sky([32, 1520])), 'none'); // FEW050
  assert.equal(ceilingOf(sky([0, 7620])), 'none'); // CLR
  assert.equal(ceilingOf({ vert_vis: 60 }), 60);
  for (const unknown of [{}, sky([null, 300]), sky([15, 300]), sky([1, 300], [null, 900])]) assert.equal(ceilingOf(unknown), null);
});

test('mesures : unités, limite de l’appareil, valeur jugée mauvaise', () => {
  const [one] = parseHourly(body({ avg_vis_pst10mts: 16.09, mslp: 1013.5, rel_hum: 66, 'rel_hum-qa': -1 }));
  assert.deepEqual([one.sight, one.pressure, one.humidity, one.ceiling], [{ km: 16.09, most: true }, 101.35, null, null]);
  assert.equal(observedAt([one], null, at, 'America/Toronto', T + 600).sight.most, true);
  assert.equal(observedAt([one], null, at, 'America/Toronto', T + 4 * 3600).sight, null);
  assert.equal(observedAt([one], null, [-73.5, 45.5], 'America/Toronto', T).sight, null);
});

test('veille : seulement si le jour climatique est vraiment hier', () => {
  const daily = parseDaily(body({ max_air_temp_pst24hrs: 6, min_air_temp_pst24hrs: -0.9 }, '2026-12-26T06:00:00.000Z'));
  const seen = (time) => observedAt(null, daily, at, 'America/Toronto', Date.parse(time) / 1000).yesterday;
  assert.equal(seen('2026-12-26T14:00:00Z').high, 6);
  assert.equal(seen('2026-12-27T05:30:00Z'), null);
  assert.match(dailyUrl(T), /2026-12-26T06%3A00%3A00Z/);
  assert.match(dailyUrl(Date.parse('2026-12-26T06:10:00Z') / 1000), /2026-12-25T06/);
  assert.match(hourlyUrl(T + 600), /T12%3A00/);
});

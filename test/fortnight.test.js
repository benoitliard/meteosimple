// Tendance sur 14 jours : le bulletin d'abord, le modèle ensuite, chaque valeur dans le bon jour. Aucun appel réseau.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NAMES, fortnightBlock, joined, parseMidnight } from '../src/fortnight.ts';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';

const at = (text) => Date.parse(text) / 1000;
const RUN = at('2026-12-27T00:00:00Z');
const NOW = at('2026-12-27T15:00:00Z');
const ZONE = 'America/Toronto';
/** La valeur du jour n est n, décalée par couche. */
const OFFSET = { high: 0, highLeast: -5, highMost: 5, low: -20, lowLeast: -25, lowMost: -15, wet: 50, snow: 20 };
const trend = { run: RUN, values: Object.fromEntries(NAMES.map((layer) => [layer, [null, ...Array.from({ length: 16 }, (_, i) => i + 1 + OFFSET[layer])]])) };
const part = (temp) => ({ name: 'Lundi', temp, amounts: [], text: '', short: '', sky: null, uv: null });
const city = { issued: at('2026-12-27T10:00:00Z'), days: [{ day: part(6), night: part(1) }, { day: part(3), night: part(0) }], hours: [], now: null, sunrise: null, sunset: null, normals: null };
const dates = (days) => days.map(({ t }) => new Date(t * 1000).toISOString().slice(0, 10));

test('calcul de minuit : celui de midi est ramené au matin', () => {
  const xml = (run) => `<Dimension name="reference_time" units="ISO8601" default="${run}">`;
  assert.equal(parseMidnight(xml('2026-12-27T12:00:00Z')), RUN);
  assert.equal(parseMidnight(xml('2026-12-27T00:00:00Z')), RUN);
  assert.throws(() => parseMidnight('<x/>'));
});
test('le bulletin passe d’abord, puis la tendance au bon jour', () => {
  const days = joined(city, trend, NOW, ZONE);
  assert.equal(days.length, 14);
  assert.deepEqual([dates(days)[0], dates(days)[13]], ['2026-12-27', '2027-01-09']);
  assert.deepEqual(days.slice(0, 2).map(({ official, high, low, highs }) => [official, high, low, highs]), [[true, 6, 1, null], [true, 3, 0, null]]);
  // 29 décembre : troisième jour du calcul, et sa nuit est le quatrième.
  assert.deepEqual([days[2].official, days[2].high, days[2].low, days[2].highs, days[2].lows, days[2].wet], [false, 3, -16, [-2, 8], [-21, -11], 53]);
  assert.ok(days.every(({ high, low }) => high !== null && low !== null));
});
test('après minuit à l’heure du Québec, avec le calcul de la veille : 14 jours complets', () => {
  const days = joined(null, trend, at('2026-12-28T05:30:00Z'), ZONE);
  assert.equal(dates(days)[0], '2026-12-28');
  assert.deepEqual([days[0].high, days[13].high, days[13].low], [2, 15, -4]);
  assert.equal(dates(joined(null, trend, at('2026-12-28T04:30:00Z'), ZONE))[0], '2026-12-27');
});
test('bulletin émis la nuit : son premier jour reste la veille', () => {
  const days = joined({ ...city, issued: at('2026-12-28T04:00:00Z'), days: [{ night: part(-3) }, { day: part(2), night: part(0) }] }, trend, at('2026-12-28T06:00:00Z'), ZONE);
  assert.deepEqual([dates(days)[0], days[0].official, days[0].high], ['2026-12-28', true, 2]);
});
test('dernier jour du bulletin sans sa nuit : la tendance la donne', () => {
  const [day] = joined({ ...city, days: [{ day: part(6) }] }, trend, NOW, ZONE);
  assert.deepEqual([day.official, day.high, day.highs, day.low, day.lows], [true, 6, null, -18, [-23, -13]]);
});
test('dessin : quatre langues, et rien si la tendance manque', () => {
  for (const say of Object.values(SAY)) {
    const { text } = fortnightBlock(say, placeOf('kuujjuaq'), city, trend, NOW);
    assert.equal(text.match(/<li>/g).length, 14);
    assert.ok(!/NaN|undefined|null/.test(text), say.lang);
  }
  assert.equal(fortnightBlock(SAY.fr, placeOf('montreal'), city, null, NOW), null);
  const hole = { run: RUN, values: { ...trend.values, high: trend.values.high.map((v, i) => (i === 9 ? null : v)), wet: [] } };
  assert.ok(!/NaN|undefined/.test(fortnightBlock(SAY.fr, placeOf('montreal'), city, hole, NOW).text));
});

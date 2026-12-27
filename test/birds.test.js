// Oiseaux : le fichier publié, la lecture en un point, et les mois où chaque espèce passe.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { BIRDS, CELLS, PERIODS, bestMonths, birdColors, daysOf, oneIn, parseBirds, periodOf, seasonOf, shareAt, written } from '../public/birds.js';

const { birds } = parseBirds(JSON.parse(readFileSync(new URL('../public/oiseaux.json', import.meta.url), 'utf8')));
const HERE = [-70.505, 47.441]; // Baie-Saint-Paul
const flat = (...shares) => ({ peak: 0.1, grids: PERIODS.map((period) => written(shares[period % shares.length], 0.1).repeat(CELLS.cols * CELLS.rows)) });

test('oiseaux : une part écrite se relit', () => {
  for (const share of [0, 0.001, 0.02, 0.1]) assert.ok(Math.abs(shareAt(flat(share), 0, ...HERE) - share) < 0.002, String(share));
  assert.equal(shareAt(flat(null), 0, ...HERE), null);
  assert.equal(shareAt(flat(0.05), 0, 2.35, 48.85), null); // hors de la carte
  assert.deepEqual([oneIn(0.1), oneIn(1 / 42), oneIn(1 / 260), oneIn(0)], [10, 40, 250, null]);
});

test('oiseaux : chaque jour a sa période', () => {
  assert.deepEqual([[0, 1], [0, 15], [0, 16], [1, 29], [11, 31]].map(([month, day]) => periodOf(new Date(2028, month, day))), [0, 0, 1, 3, 23]);
  for (const period of PERIODS) for (const day of daysOf(period)) assert.equal(periodOf(new Date(2025, day.getUTCMonth(), day.getUTCDate())), period);
});

test('oiseaux : les saisons connues ressortent des données', () => {
  const best = (key) => bestMonths(birds[key], ...HERE);
  const months = (key) => best(key).spans.flatMap(([from, to]) => Array.from({ length: (to - from + 12) % 12 + 1 }, (_, i) => (from + i) % 12));
  assert.ok([3, 9].every((month) => months('oie').includes(month)) && !months('oie').includes(6)); // avril et octobre, pas juillet
  assert.ok(months('colibri').includes(6) && !months('colibri').includes(0));
  assert.ok(months('harfang').includes(0) && !months('harfang').includes(6));
  for (const key of ['buse', 'sizerin', 'durbec']) assert.ok(!months(key).includes(6), key); // oiseaux d'hiver
  for (const key of ['sarcelle', 'pilet']) assert.ok(months(key).includes(3) && !months(key).includes(0), key); // canards : au printemps, pas en janvier
  assert.equal(oneIn(shareAt(birds.colibri, 0, ...HERE)), null); // aucun colibri en janvier
  assert.equal(shareAt(birds.oie, 6, -77, 52.8), null); // Baie-James : trop peu de gens
  assert.deepEqual(bestMonths(flat(0.05), ...HERE), { all: true, spans: [] });
  assert.deepEqual(bestMonths(flat(null), ...HERE), { all: false, spans: [] });
});

test('oiseaux : ceux du moment passent en premier', () => {
  const on = (month, day) => seasonOf(birds, periodOf(new Date(2026, month, day)), ...HERE);
  const [winter, spring, summer] = [on(0, 10), on(4, 20), on(6, 10)];
  assert.ok(['harfang', 'jaseur'].every((key) => winter.now.includes(key)) && ['colibri', 'rayee', 'grue'].every((key) => winter.none.includes(key)));
  assert.ok(['rayee', 'croupion', 'merlebleu'].every((key) => spring.now.includes(key)) && spring.none.includes('harfang'));
  assert.ok(summer.now.includes('colibri') && summer.none.includes('plectrophane'));
  for (const { now, later, none } of [winter, spring, summer]) assert.deepEqual([...now, ...later, ...none].sort(), BIRDS.map(([key]) => key).sort());
  const july = summer;
  for (const key of ['harfang', 'durbec', 'buse']) assert.ok(july.none.includes(key), key); // improbables en juillet : retirés de la liste
  assert.ok(!july.none.includes('bernache')); // rare ou en baisse, mais encore notée : elle reste
  assert.equal(seasonOf(birds, 6, 2.35, 48.85).none.length, BIRDS.length);
  assert.deepEqual(seasonOf(birds, 6, 2.35, 48.85).now, []); // hors de la carte : aucun ordre
});

test('oiseaux : sans observation, la carte reste nue', () => {
  assert.equal(birdColors(flat(0).grids[0], 2, 2)[3], 0);
  assert.equal(birdColors(flat(null).grids[0], 2, 2)[3], 0);
  assert.ok(birdColors(flat(0.1).grids[0], 2, 2)[3] > 200);
});

test('oiseaux : un fichier abîmé est refusé', () => {
  assert.throws(() => parseBirds({}));
  assert.throws(() => parseBirds({ birds: { ...birds, oie: { peak: 0.1, grids: ['#'] } } }));
  assert.equal(Object.keys(birds).length, BIRDS.length);
});

test('aucun fichier de la page ne bloque un Safari d’avant iOS 16.4', () => {
  const folder = new URL('../public/', import.meta.url);
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL(name, folder), 'utf8'), /\(\?<[=!]\S/, name);
});

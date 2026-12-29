// Ciel ce soir et ski : calculs vérifiés à des dates connues, une source muette se dit.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { cloudHours, easeOf, nightAt, kpScale, nightBlock, planetsOf } from '../src/night.ts';
import { placeOf } from '../src/places.ts';
import { MOUNTAINS, isSkiSeason, mountainsNear, skiBlock, skiHour, skiList, skiMarks, skiSteps } from '../src/ski.ts';

const at = (text) => Date.parse(text) / 1000;
const QUEBEC = placeOf('quebec');
const near = (t, text, minutes) => assert.ok(Math.abs(t - at(text)) < minutes * 60, new Date(t * 1000).toISOString());

test('nuit : la prochaine en plein jour, la présente après le coucher', () => {
  const next = nightAt(at('2026-12-26T17:00:00Z'), QUEBEC.at);
  near(next.from, '2026-12-26T21:02:00Z', 5);
  near(next.to, '2026-12-27T12:29:00Z', 5);
  const now = at('2026-12-27T04:00:00Z');
  assert.equal(nightAt(now, QUEBEC.at).from, now);
  assert.equal(cloudHours({ from: 0, to: 3600 }).length, 1);
  assert.equal(cloudHours(next).length, 2);
});

test('planètes : Jupiter et Saturne près de leur grande conjonction, bas au sud-ouest', () => {
  const { seen, hidden } = planetsOf(nightAt(at('2020-12-21T17:00:00Z'), QUEBEC.at), QUEBEC.at);
  const [jupiter, saturn] = ['Jupiter', 'Saturne'].map((name) => seen.find((one) => one.name === name));
  assert.ok(jupiter && Math.abs(jupiter.towards - 225) < 15 && jupiter.height < 20, JSON.stringify(jupiter));
  assert.ok(!saturn || Math.abs(saturn.height - jupiter.height) < 3);
  assert.ok(hidden.includes('Mercure')); // conjonction supérieure la veille
  assert.equal(seen.length + hidden.length, 5);
});

test('planètes : Mars à l’opposition se voit presque toute la nuit', () => {
  const mars = planetsOf(nightAt(at('2025-01-16T17:00:00Z'), QUEBEC.at), QUEBEC.at).seen.find(({ name }) => name === 'Mars');
  assert.ok(mars.to - mars.from > 11 * 3600 && mars.height > 60 && Math.abs(mars.towards - 180) < 25);
  assert.equal(easeOf({ name: 'Mercure', height: 30, magnitude: -1 }), 'difficile à voir');
});

test('planètes à l’aube : on passe à la nuit suivante, et une planète déjà couchée n’est pas « pas visible »', () => {
  const { at: here } = placeOf('ahuntsic-cartierville');
  const names = (list) => list.map(({ name }) => name).sort();
  const dawn = nightAt(at('2026-12-27T12:30:00Z'), here); // 7 h 30, quatre minutes avant le soleil
  near(dawn.from, '2026-12-27T21:17:00Z', 5);
  assert.deepEqual(names(planetsOf(dawn, here).seen), ['Jupiter', 'Mars', 'Saturne', 'Vénus']);
  const late = planetsOf(nightAt(at('2026-12-27T11:30:00Z'), here), here); // 6 h 30
  assert.deepEqual([names(late.seen), late.gone, late.hidden], [['Jupiter', 'Mars', 'Vénus'], ['Saturne'], ['Mercure']]);
  const dusk = nightAt(at('2026-12-27T21:20:00Z'), here); // juste après le coucher : la nuit commence
  assert.equal(dusk.from, at('2026-12-27T21:20:00Z'));
  // Toute la journée et toute la nuit, jamais « aucune planète » quand quatre sont visibles.
  for (let t = at('2026-12-27T05:00:00Z'); t < at('2026-12-28T05:00:00Z'); t += 600) assert.ok(planetsOf(nightAt(t, here), here).seen.length > 0, new Date(t * 1000).toISOString());
});

test('ciel : aurores et nuages muets se disent, les planètes restent', () => {
  const { text } = nightBlock(SAY.fr, QUEBEC, { kp: null, clouds: [null, null], auroraClouds: [] }, at('2026-12-26T17:00:00Z'));
  for (const words of ['La prévision des nuages est indisponible pour le moment', 'La prévision des aurores est indisponible pour le moment', 'Planètes']) assert.ok(text.includes(words), words);
  assert.doesNotMatch(text, /undefined|NaN/);
});

test('ski : saison, heure montrée et heures de neige', () => {
  assert.deepEqual(['2026-11-14', '2026-11-15', '2026-12-26', '2027-04-30', '2027-05-01'].map((day) => isSkiSeason(at(`${day}T17:00:00Z`))), [false, true, true, true, false]);
  assert.equal(skiHour(at('2026-12-26T12:00:00Z')), at('2026-12-26T18:00:00Z'));
  assert.equal(skiHour(at('2026-12-26T21:30:00Z')), at('2026-12-27T18:00:00Z'));
  const now = at('2026-12-26T12:00:00Z');
  const steps = Array.from({ length: 20 }, (_, i) => now + (i + 1) * 43200);
  assert.deepEqual(skiSteps(steps, now), { soon: now + 3 * 86400, later: now + 7 * 86400 });
  assert.deepEqual(skiSteps(steps.slice(0, 4), now), { soon: null, later: null });
  assert.deepEqual(skiSteps([], now), { soon: null, later: null });
});

test('ski : chaque montagne est au Québec, dans la grille ; une source muette se dit', () => {
  for (const { name, at: [lon, lat], url } of MOUNTAINS) assert.ok(lon > -80 && lon < -64 && lat > 45 && lat < 50.5 && (url === null || URL.canParse(url)), name);
  assert.equal(new Set(MOUNTAINS.map(({ name }) => name)).size, MOUNTAINS.length);
  assert.equal(MOUNTAINS[mountainsNear(QUEBEC.at)[0].i].name, 'Le Relais');
  assert.deepEqual(mountainsNear(placeOf('salluit').at), []);
  const silent = { t: 1.8e9, temps: null, winds: null, soon: null, later: null, snowSoon: null, snowLater: null, ground: null };
  const { text } = skiBlock(SAY.fr, QUEBEC.at, silent, 1.8e9);
  assert.ok(text.includes('Météo inconnue') && text.includes('Neige à venir inconnue') && !text.includes('0 cm'));
  assert.ok(skiList(SAY.fr, null, 1.8e9).text.includes('est indisponible pour le moment'));
});

test('ski : un repère par montagne, et une neige inconnue ne devient pas zéro', () => {
  const all = (value) => MOUNTAINS.map(() => value);
  const known = { t: 1.8e9, temps: all(-8), winds: all(22), soon: 1.8e9, later: 1.8e9, snowSoon: all(3), snowLater: all(14), ground: null };
  const { days, marks } = skiMarks(SAY.fr, known, 1.8e9);
  assert.equal(days, 7);
  assert.equal(marks.features.length, MOUNTAINS.length);
  assert.deepEqual(marks.features[0].properties.rows.map(([, value]) => value), ['–', '3 cm', '14 cm']);
  assert.equal(skiMarks(SAY.fr, { ...known, snowLater: null }, 1.8e9).days, 3);
  const silent = skiMarks(SAY.fr, { ...known, snowLater: null, snowSoon: null }, 1.8e9);
  assert.equal(silent.days, null);
  assert.deepEqual(silent.marks.features[0].properties.rows.map(([, value]) => value), ['–', '–', '–']);
  const fallen = (t) => skiMarks(SAY.fr, { ...known, runs: { [MOUNTAINS[0].name]: { open: 1, total: 9, t, snow: 0 } } }, 1.8e9).marks.features[0].properties.rows[0][1];
  assert.deepEqual([fallen(1.8e9), fallen(1.8e9 - 13 * 3600)], ['0 cm', '–']);
});
test('aurores : l’échelle Kp est verte seulement si une aurore est possible, avec moins de 70 % de nuages', () => {
  const good = (...given) => /class="kp good"/.test(kpScale(...given).text);
  assert.deepEqual([good(5, 4, 'possibles, bas vers le nord', 20), good(5, 4, 'possibles, bas vers le nord', null), good(5, 4, 'possibles, bas vers le nord', 95), good(2, 4, 'peu probables', 0)], [true, true, false, false]);
  const { text } = kpScale(2.5, 4, 'peu probables', 0);
  assert.equal(text.match(/class="on"/g).length, 3);
  assert.match(text, /class="mark" x="39.5"/);
  assert.doesNotMatch(kpScale(2, 10, 'peu probables', 0).text, /mark/);
});

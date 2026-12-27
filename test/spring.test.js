// Signes du printemps : le fichier publié, la saison, et l'ordre des signes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CELLS, written } from '../public/birds.js';
import { SIGNS, WEEKS, bestDays, isSpring, oneIn, parseSpring, signAt, signsAt } from '../public/spring.js';

const signs = parseSpring(JSON.parse(readFileSync(new URL('../public/printemps.json', import.meta.url), 'utf8')));
const MONTREAL = [-73.6, 45.5];

test('printemps : du 15 mars au 30 juin', () => {
  assert.deepEqual([[2, 14], [2, 15], [5, 30], [6, 1], [11, 27]].map(([month, day]) => isSpring(new Date(2027, month, day))), [false, true, true, false, false]);
});

test('printemps : les signes connus ressortent des données', () => {
  // Compté chez GBIF le 27 décembre 2026, du 16 au 30 avril autour de Montréal : 598 sanguinaires et 69 rainettes sur 33 464 observations.
  const near = (key, share) => { const seen = signAt(signs[key], 7, ...MONTREAL); assert.ok(seen > share / 3 && seen < share * 3, `${key} : ${seen}`); };
  near('sanguinaire', 598 / 33464);
  near('rainette', 69 / 33464);
  const { now } = signsAt(signs, 7, ...MONTREAL);
  for (const key of ['sanguinaire', 'hepatique', 'tussilage']) assert.ok(now.includes(key), key);
  const [from] = bestDays(signs.trilleblanc, ...MONTREAL);
  assert.ok(from.getUTCMonth() >= 3 && from >= bestDays(signs.tussilage, ...MONTREAL)[0]); // le trille vient après le tussilage
});

test('printemps : chaque signe est dans un seul groupe, et hors de la carte dans aucun', () => {
  for (const period of WEEKS) assert.deepEqual(Object.values(signsAt(signs, period, ...MONTREAL)).flat().sort(), SIGNS.map(([key]) => key).sort());
  assert.equal(signsAt(signs, 7, 2.35, 48.85).none.length, SIGNS.length);
  assert.equal(bestDays(signs.tussilage, 2.35, 48.85), null);
  assert.equal(oneIn(1 / 6000), null);
});

test('printemps : un fichier abîmé est refusé', () => {
  assert.throws(() => parseSpring({}));
  assert.throws(() => parseSpring({ birds: { ...signs, morio: { peak: 0.1, grids: [written(0, 0.1).repeat(CELLS.cols)] } } }));
});

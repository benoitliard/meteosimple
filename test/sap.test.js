// Coulée des érables : les seuils, la saison, et la bonne nuit pour chaque jour. Aucun appel réseau.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAP_WORDS, hasMaples, isSapSeason, sapOf } from '../public/sap.js';
import { NAMES, sapBlock, sapDays } from '../src/fortnight.ts';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';
import { TEXTS } from '../src/texts.ts';

const at = (text) => Date.parse(text) / 1000;
const NOW = at('2027-03-10T15:00:00Z');
const trendOf = (lows, highs) => ({ run: at('2027-03-10T00:00:00Z'), values: Object.fromEntries(NAMES.map((layer) => [layer, [null, ...Array.from({ length: 16 }, (_, i) => (layer.startsWith('low') ? lows[i % lows.length] : layer.startsWith('high') ? highs[i % highs.length] : 0))]])) });

test('seuils', () => {
  assert.deepEqual([[-1, 2], [-8, 9], [0, 5], [-5, 1], [-10, 0], [4, 12], [1, 1]].map(([low, high]) => sapOf(low, high)), ['likely', 'likely', 'maybe', 'maybe', 'cold', 'warm', 'maybe']);
  for (const [low, high] of [[null, 5], [-5, null], [undefined, 3]]) assert.equal(sapOf(low, high), null);
});
test('saison et région', () => {
  assert.deepEqual([[1, 14], [1, 15], [3, 30], [4, 1]].map(([month, day]) => isSapSeason(new Date(2027, month, day))), [false, true, true, false]);
  assert.deepEqual(['montreal', 'gaspe', 'les-iles-de-la-madeleine', 'sept-iles'].map((slug) => hasMaples(placeOf(slug).at)), [true, true, false, false]);
});
test('chaque jour va avec la nuit qui le précède', () => {
  const days = sapDays(null, trendOf([-6, 3], [5, 8]), NOW, 'America/Toronto');
  assert.deepEqual(days.slice(0, 3).map(({ low, high, sap }) => [low, high, sap]), [[-6, 5, 'likely'], [3, 8, 'warm'], [-6, 5, 'likely']]);
  const part = (temp) => ({ temp, amounts: [] });
  const city = { issued: at('2027-03-10T10:00:00Z'), days: [{ day: part(4), night: part(-9) }, { day: part(6), night: part(2) }, { day: part(7), night: part(-3) }, { day: part(-2), night: part(-9) }] };
  assert.deepEqual(sapDays(city, null, NOW, 'America/Toronto').slice(0, 5).map(({ sap }) => sap), [null, 'likely', 'warm', 'cold', null]);
  assert.ok(sapBlock(SAY.fr, placeOf('montreal'), city, null, NOW)); // sans tendance, le bulletin suffit
});
test('texte : prochaine coulée, ou aucune, dans chaque langue', () => {
  const text = (lang, trend) => sapBlock(SAY[lang], placeOf('montreal'), null, trend, NOW)?.text;
  assert.match(text('fr', trendOf([-6], [5])), /Prochaine coulée probable : aujourd’hui/);
  assert.match(text('fr', trendOf([-6], [5])), /7 jours favorables/);
  assert.match(text('fr', trendOf([-16], [-5])), /Aucune coulée probable d’ici 7 jours/);
  assert.equal(text('fr', null), undefined);
  for (const lang of ['en', 'es', 'ar']) assert.doesNotMatch(text(lang, trendOf([-6, -9, 4], [5, -3, 9])), /coulée|jour |nuit/);
  for (const word of Object.values(SAP_WORDS)) assert.ok(TEXTS[word], word);
});

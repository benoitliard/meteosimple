// Arrosage de patinoire : seuils, meilleures heures, tendance et langues. Aucun appel réseau.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NAMES } from '../src/fortnight.ts';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';
import { cityPage } from '../src/pages.ts';
import { FLOOD_WORDS, bestHours, floodOf, isRinkSeason, rinkBlock } from '../src/rink.ts';
import { TEXTS } from '../src/texts.ts';

const at = (text) => Date.parse(text) / 1000;
const NOW = at('2027-01-10T15:00:00Z');
const night = (low, more = {}) => ({ low, wet: 0, snow: false, ice: false, fallen: [], ...more });
/** `lows[0]` : la nuit du 9 au 10. */
const trendOf = (lows, highs, wet = 0) => ({ run: at('2027-01-10T00:00:00Z'), values: Object.fromEntries(NAMES.map((layer) => [layer, [null, ...Array.from({ length: 16 }, (_, i) => (layer.startsWith('low') ? lows[i % lows.length] : layer.startsWith('high') ? highs[i % highs.length] : layer === 'wet' ? wet : layer === 'snow' ? wet : 0))]])) });
const text = (lang, trend, city = null) => rinkBlock(SAY[lang], placeOf('montreal'), city, trend, NOW)?.text;

test('seuils', () => {
  assert.deepEqual([-24, -10, -9, -7, -6, 3, -25].map((low) => floodOf(night(low))), ['good', 'good', 'fair', 'fair', 'mild', 'mild', 'brutal']);
  assert.equal(floodOf(night(null)), null);
  assert.equal(floodOf(night(-15, { wet: 80, snow: true })), 'snow');
  assert.equal(floodOf(night(-15, { fallen: [{ low: 5, high: 5, unit: 'cm', snow: true, thin: false }] })), 'snow');
  assert.equal(floodOf(night(-12, { wet: 70 })), 'rain');
  assert.equal(floodOf(night(-12, { wet: 40 })), 'good');
});
test('meilleures heures : froides, sèches et de suite', () => {
  const hours = (temps, chance = 0) => temps.map((temp, i) => ({ t: NOW + i * 3600, temp, chance }));
  assert.deepEqual(bestHours(hours([-5, -10, -12, -14, -6]), NOW), { from: NOW + 3600, to: NOW + 4 * 3600, low: -14, high: -10 });
  assert.deepEqual(bestHours(hours([-7, -8, -8, -11]), NOW), { from: NOW, to: NOW + 4 * 3600, low: -11, high: -7 });
  for (const chance of [null, 70]) assert.equal(bestHours(hours([-12, -12, -12, -12], chance), NOW), null);
  assert.equal(bestHours(hours([-12, -12, -3, -12, -12]), NOW), null);
  assert.equal(bestHours(hours([-28, -28, -28, -28]), NOW), null);
});
test('saison', () => {
  assert.deepEqual(['2026-11-14', '2026-11-15', '2027-01-10', '2027-03-31', '2027-04-01', '2027-07-01'].map((day) => isRinkSeason(at(`${day}T17:00:00Z`))), [false, true, true, true, false, false]);
});
test('texte : soir, départ et semaine suivante', () => {
  const cold = text('fr', trendOf([-12], [-5]));
  assert.match(cold, /Prochain bon soir pour arroser : ce soir\./);
  assert.match(cold, /à partir de ce soir/);
  assert.match(cold, /Bons soirs\u00a0: 7 sur 7\. Jours au-dessus de zéro\u00a0: 0\./);
  assert.equal(cold.match(/<li>/g).length, 14);
  const mixed = text('fr', trendOf([-3, -3, -12], [2])); // un soir froid sur trois : jamais deux de suite
  assert.match(mixed, /Prochain bon soir pour arroser : lundi 11 janvier soir\./);
  assert.match(mixed, /aucune en vue/);
  assert.match(mixed, /Jours au-dessus de zéro\u00a0: 7\./);
  assert.match(text('fr', trendOf([1], [4])), /Aucun bon soir pour arroser en vue/);
  assert.match(text('fr', trendOf([-15], [-5], 80)), /neige probable/);
  assert.equal(text('fr', null), undefined);
});
test('bulletin seul : la section reste, sans semaine suivante', () => {
  const part = (temp) => ({ temp, amounts: [] });
  const city = { issued: at('2027-01-10T10:00:00Z'), hours: Array.from({ length: 24 }, (_, i) => ({ t: NOW + i * 3600, temp: i > 8 ? -13 : -4, chance: 0 })), days: Array.from({ length: 6 }, () => ({ day: part(-4), night: part(-13) })) };
  const block = text('fr', null, city);
  assert.match(block, /Meilleures heures d’ici 24 heures/);
  assert.doesNotMatch(block, /semaine suivante|undefined|NaN/);
});
test('langues et place dans la page', () => {
  for (const word of Object.values(FLOOD_WORDS)) assert.ok(TEXTS[word], word);
  for (const lang of ['en', 'es', 'ar']) for (const trend of [trendOf([-12, -8, 2, -26], [-3, 4]), trendOf([1], [4]), trendOf([-15], [-5], 80)]) assert.doesNotMatch(text(lang, trend).replaceAll('CAA-Québec, Ville de Mirabel', ''), /soir|nuit|jour |glace|neige|\{\w+\}|undefined/);
  const page = (now) => cityPage(SAY.fr, '', placeOf('montreal'), null, null, now);
  assert.ok(page(NOW).indexOf('id="patinoire"') > page(NOW).indexOf('id="curieux"'));
  assert.doesNotMatch(page(at('2027-07-01T15:00:00Z')), /id="patinoire"/);
});

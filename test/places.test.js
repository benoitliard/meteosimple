import assert from 'node:assert/strict';
import test from 'node:test';
import { facts } from '../src/html.ts';
import { fullName, guess, nearby, placeOf } from '../src/places.ts';

test('ville estimée : le nom d’abord, la distance ensuite, rien hors du Québec', () => {
  assert.equal(guess('-73.5878', '45.5088', 'Montreal')?.slug, 'montreal');
  assert.equal(guess('-70.50', '47.44', 'Ville inconnue')?.slug, 'baie-saint-paul');
  assert.equal(guess('-79.38', '43.65', 'Toronto'), null);
  assert.equal(guess(undefined, undefined, undefined), null);
  assert.equal(guess('', '', ''), null);
  assert.equal(guess('x', '45', 'Montreal'), null);
});

test('titres et voisins : la région départage, le lieu lui-même manque', () => {
  assert.equal(fullName(placeOf('clermont-charlevoix-est')), 'Clermont (Charlevoix-Est)');
  assert.equal(fullName(placeOf('quebec')), 'Québec');
  const near = nearby(placeOf('quebec'), 6);
  assert.ok(near.length === 6 && near.every(({ slug, away }, i) => slug !== 'quebec' && (!i || away >= near[i - 1].away)));
});

test('données structurées : un nom ne ferme pas la balise', () => {
  assert.ok(!facts({ name: '</script><b>' }).text.slice(0, -9).includes('</script'));
});

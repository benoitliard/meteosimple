import assert from 'node:assert/strict';
import test from 'node:test';
import { guess } from '../src/places.ts';

test('ville estimée : le nom d’abord, la distance ensuite, rien hors du Québec', () => {
  assert.equal(guess('-73.5878', '45.5088', 'Montreal')?.slug, 'montreal');
  assert.equal(guess('-70.50', '47.44', 'Ville inconnue')?.slug, 'baie-saint-paul');
  assert.equal(guess('-79.38', '43.65', 'Toronto'), null);
  assert.equal(guess(undefined, undefined, undefined), null);
  assert.equal(guess('', '', ''), null);
  assert.equal(guess('x', '45', 'Montreal'), null);
});

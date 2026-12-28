import { LAND, holdView } from '../public/geo.js';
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

test('carte : elle recule jusqu’à tout le Québec, sans aller plus loin', () => {
  const box = [LAND.west, LAND.south, LAND.east, LAND.north];
  const middle = (LAND.west + LAND.east) / 2;
  for (const size of [[375, 375], [1200, 700], [375, 700]]) {
    const far = holdView(box, size, [-71, 47], 0, 11);
    const degrees = size[0] * 360 / (512 * 2 ** far.zoom); // largeur vue
    assert.ok(degrees >= LAND.east - LAND.west - 1e-6, String(size));
    assert.ok(Math.abs(far.center[0] - middle) < 1e-6, String(size));
    assert.deepEqual(holdView(box, size, far.center, far.zoom, 11).zoom, far.zoom);
  }
  // De près, rien ne bouge au milieu ; au bord, la vue reste dans la région.
  const near = holdView(box, [375, 375], [-71, 47], 8, 11);
  assert.ok(Math.abs(near.center[0] + 71) < 1e-9 && Math.abs(near.center[1] - 47) < 1e-9 && near.zoom === 8);
  assert.ok(holdView(box, [375, 375], [-120, 47], 8, 11).center[0] > LAND.west);
  assert.equal(holdView(box, [375, 375], [-71, 47], 20, 11).zoom, 11);
});

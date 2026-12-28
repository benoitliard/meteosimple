// Ciel noir : le fichier publié, les lieux connus, et le coin sombre le plus proche de chaque ville.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DARK_GRID, darkAt, darkColors, levelOf, parseDark } from '../public/dark.js';
import { SAY } from '../src/lang.ts';
import { nightBlock } from '../src/night.ts';
import { placeOf, slugs } from '../src/places.ts';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const data = read('../public/ciel.json');
const towns = read('../src/ciel-villes.json');
const grid = parseDark(data);
const wordAt = (...at) => levelOf(darkAt(grid, ...at))[1];

test('ciel noir : les lieux connus', () => {
  assert.equal(wordAt(-73.57, 45.5), 'ciel de ville'); // Montréal
  assert.equal(wordAt(-71.21, 46.81), 'ciel de ville'); // Québec
  assert.equal(wordAt(-71.15, 45.45), 'ciel très sombre'); // réserve de ciel étoilé du Mont-Mégantic
  assert.equal(wordAt(-70.85, 47.68), 'ciel très sombre'); // Grands-Jardins
  assert.equal(wordAt(-73, 55), 'ciel presque naturel');
});

test('ciel noir : chaque ville a sa valeur, la même que sur la carte', () => {
  for (const { slug, at } of slugs().map(placeOf)) {
    const [glow, near, nearTo, far, farTo] = towns[slug] ?? [];
    assert.ok(glow > 0 && far >= near && [nearTo, farTo].every((to) => to >= 0 && to < 8), slug);
    assert.ok(Math.abs(glow - darkAt(grid, ...at)) < 0.1, `${slug} : ${glow} et ${darkAt(grid, ...at)}`);
    assert.equal(near === 0, glow < 300, slug);
    assert.equal(far === 0, glow < 87, slug);
  }
});

test('ciel noir : la section dit le centre et le plus proche', () => {
  const said = (slug) => nightBlock(SAY.fr, placeOf(slug), { kp: null, clouds: [], auroraClouds: [] }, Date.parse('2026-12-27T17:00:00Z') / 1000).text;
  assert.match(said('montreal'), /Ciel de ville[\s\S]*À environ \d+ km vers/u);
  assert.doesNotMatch(said('saint-urbain'), /<[^>]*>Ciel sombre<\/[^>]*>\s*<[^>]*>À environ/u); // le centre l'est déjà
});

test('ciel noir : couleurs, et un fichier abîmé est refusé', () => {
  assert.equal(darkColors(grid, 40, 50).length, 40 * 50 * 4);
  assert.throws(() => parseDark({}));
  assert.throws(() => parseDark({ rows: [...data.rows.slice(1), '~'.repeat(DARK_GRID.cols)] }));
});

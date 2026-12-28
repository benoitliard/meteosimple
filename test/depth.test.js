// Profondeur du Saint-Laurent : le fichier publié, les lieux connus et les couleurs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DEPTH_GRID, DEPTH_LEVELS, depthAt, depthColors, parseDepth, roundDepth } from '../public/depth.js';

const data = JSON.parse(readFileSync(new URL('../public/profondeur.json', import.meta.url), 'utf8'));
const grid = parseDepth(data);
const between = (low, high, ...at) => { const value = depthAt(grid, ...at); assert.ok(value >= low && value <= high, `${at} : ${value}`); };

test('profondeur : les lieux connus', () => {
  between(5, 15, -73.54, 45.53); // port de Montréal
  between(1, 5, -72.83, 46.2); // lac Saint-Pierre
  between(15, 60, -71.197, 46.81); // devant Québec
  between(290, 350, -68.6, 48.65); // chenal Laurentien, au large de Rimouski
  between(330, 390, -64.5, 49.25); // détroit d'Honguedo
  between(120, 180, -61.229, 49.871); // pointe fausse de 900 m, corrigée
});

test('profondeur : rien sur la terre, ni hors du Saint-Laurent', () => {
  for (const at of [[-71.5, 47.5], [-73.75, 45.41], [-65.5, 45.3], [-60.1, 45.6], [-80, 47], [-70, 52]]) assert.equal(depthAt(grid, ...at), null, String(at));
});

test('profondeur : arrondi selon la précision', () => {
  assert.deepEqual([0.2, 8.4, 37, 98, 313].map(roundDepth), [1, 8, 35, 100, 310]);
});

test('profondeur : couleurs de la légende, et un fichier abîmé est refusé', () => {
  const pixels = depthColors(grid, 73, 39);
  const known = new Set(DEPTH_LEVELS.map(([, color]) => String(color)));
  let water = 0;
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3]) { water += 1; assert.ok(known.has(String([...pixels.slice(i, i + 3)]))); }
  assert.ok(water > 400 && water < 73 * 39 / 2, String(water));
  assert.throws(() => parseDepth({ rows: data.rows.slice(1) }), /illisibles/);
  assert.throws(() => parseDepth({ rows: [data.rows[0].slice(3), ...data.rows.slice(1)] }), /illisibles/);
  assert.equal(grid.length, DEPTH_GRID.cols * DEPTH_GRID.rows);
});

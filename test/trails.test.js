// Sentiers de motoneige : l'écriture des tracés, le fichier publié, la saison et le sentier le plus proche.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodeLine, encodeLine, isSledSeason, nearestTrail, parseTrails, trailMarks } from '../public/trails.js';

const { date, trails } = parseTrails(JSON.parse(readFileSync(new URL('../public/motoneige.json', import.meta.url), 'utf8')));

test('tracé : écrit puis relu sans perte', () => {
  const line = [[-70.505, 47.441], [-70.5049, 47.4412], [-79.5, 44.9999], [0, 0]];
  assert.deepEqual(decodeLine(encodeLine(line)), line);
  for (const bad of ['', '?', '???', '!!!!', `${encodeLine(line)}_`]) assert.throws(() => decodeLine(bad), bad);
});
test('fichier publié : tout le réseau, au Québec, sans traversier', () => {
  assert.ok(trails.length > 500 && date >= '2026-06-01');
  assert.ok(trails.some(({ kind, number }) => kind === 'tq' && number === 3));
  for (const { kind, number, lines } of trails) {
    assert.equal(kind === 'local', number === null);
    for (const [lon, lat] of lines.flat()) assert.ok(lon > -80 && lon < -56 && lat > 44.9 && lat < 54, `${lon}, ${lat}`);
  }
});
test('fichier illisible : refusé', () => {
  for (const bad of [null, {}, { date, clubs: [], trails: [] }, { date, clubs: ['a'], trails: [[9, 0, 0, []]] }, { date, clubs: [], trails: [[0, 1, 0, []]] }]) assert.throws(() => parseTrails(bad));
});
test('sentier le plus proche : la distance au tracé, et non à ses points', () => {
  const trail = { kind: 'tq', number: 5, club: null, lines: [[[-71, 47], [-70, 47]]] };
  assert.ok(Math.abs(nearestTrail([trail], [-70.5, 47.1]).km - 11.1) < 0.1);
  assert.ok(nearestTrail(trails, [-70.505, 47.441]).km < 5); // Baie-Saint-Paul
});
test('repères : un élément par sentier, avec ses textes', () => {
  const { features } = trailMarks(trails.slice(0, 3), ({ kind }) => ({ head: kind }));
  assert.deepEqual(features.map(({ properties: { kind, key } }) => [kind, key]), [['trail', 'm0'], ['trail', 'm1'], ['trail', 'm2']]);
});
test('saison : du 1er décembre au 15 avril', () => {
  assert.deepEqual([[10, 30], [11, 1], [0, 15], [3, 15], [3, 16]].map(([month, day]) => isSledSeason(new Date(2027, month, day))), [false, true, true, true, false]);
});

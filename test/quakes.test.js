import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuakes, quakesNear } from '../public/quakes.js';
import { placeOf } from '../src/places.ts';

const NOW = Date.parse('2026-12-26T23:00:00-05:00') / 1000;
const HEAD = '#EventID|Time|Latitude|Longitude|Depth/km|MagType|Magnitude|EventLocationName';
// Lignes réelles de Séismes Canada.
const ROWS = [
  'ca2026zcza|2026-12-20T12:38:58.000Z|47.7365|-70.111|10.38|MwN|1.51|10 km NNE of La Malbaie, QC/10 km NNE de La Malbaie, QC',
  'ca2026yxtc|2026-12-17T16:43:28.000Z|47.2771|-70.7472|0|MwN|1.38|Quarry blast, 19 km NNE of Saint-Ferréol-les-Neiges, QC/Dynamitage de carrière, 19 km NNE de Saint-Ferréol-les-Neiges, QC',
  'ca2026nbel|2026-07-03T15:12:20.000Z|47.8091|-69.9619|16.18|MwN|2.66|6 km WSW of Saint-Siméon, QC, felt/6 km OSO de Saint-Siméon, QC, ressenti',
  'ca2026lqkn|2026-06-15T12:23:10.000Z|48.5321|-71.157|0.5|MwN|2.8|Mining event, Niobec Mine, QC, felt/Événement minier, Mine Niobec, QC, ressenti',
  'ca2026vbzi|2026-10-24T16:25:51.000Z|52.3847|-67.4612|0|MwN|2.95|Blast, 7 km WNW of Fire Lake Mine, QC/Dynamitage, 7 km ONO de la mine Fire Lake, QC',
];
const read = (rows) => parseQuakes([HEAD, ...rows].join('\n'));

test('séismes : un dynamitage ou une mine n’est pas un séisme', () => {
  assert.deepEqual(read(ROWS).map(({ town, km, felt, human }) => [town, km, felt, human]), [
    ['La Malbaie', 10, false, null], ['Saint-Ferréol-les-Neiges', 19, false, 'dynamitage'], ['mine Fire Lake', 7, false, 'dynamitage'],
    ['Saint-Siméon', 6, true, null], ['Mine Niobec', null, true, 'événement minier']]);
});
test('séismes : une réponse vide ou illisible est une panne', () => {
  for (const body of ['', HEAD, `${HEAD}\n<html>`, [HEAD, ROWS[0], 'x|y', 'x|z'].join('\n')]) assert.throws(() => parseQuakes(body));
});
test('séismes : autour d’un lieu, les dynamitages sont comptés à part', () => {
  const { recent, strongest, felt, blasts } = quakesNear(read(ROWS), placeOf('baie-saint-paul').at, NOW);
  assert.deepEqual([recent.length, strongest.town, felt.town, blasts.map(({ town }) => town)], [1, 'La Malbaie', 'Saint-Siméon', ['Saint-Ferréol-les-Neiges']]);
});

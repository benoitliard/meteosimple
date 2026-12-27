// Fleuve : les grilles du serveur, relues par la carte, et les bouées.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEA, bytesOf, seaAt } from '../public/sea.js';
import { SAY } from '../src/lang.ts';
import { buoysBlock, riverPage } from '../src/pages.ts';
import { packSea, parseBuoys } from '../src/sea.ts';

const NOW = Date.parse('2026-12-26T13:00:00Z') / 1000;
const [WEST, SOUTH, EAST] = SEA.box;
const AT = [(WEST + EAST) / 2 + 1, SOUTH + 2]; // dans la moitié est
/** Moitié ouest : la terre. Moitié est : l'eau. */
const half = (value, land = 0) => Float32Array.from({ length: SEA.cols * SEA.rows }, (_, i) => (i % SEA.cols < SEA.cols / 2 ? land : value));
const water = half(275);

test('grilles : le navigateur relit ce que le serveur écrit, et la terre reste vide', () => {
  const close = (value, wanted, by) => assert.ok(Math.abs(value - wanted) < by, `${value} au lieu de ${wanted}`);
  for (const [kind, grids, wanted, by] of [['vagues', [half(1.5)], 1.5, 0.03], ['glaces', [half(0.42), water], 42, 0.6], ['eau', [water], 1.85, 0.07]]) {
    const grid = packSea(kind, grids);
    assert.equal(grid.byteLength, bytesOf(kind));
    close(seaAt(kind, grid, ...AT), wanted, by);
    assert.equal(seaAt(kind, grid, WEST + 0.5, AT[1]), null);
  }
  const currents = packSea('courants', [half(1), half(-0.5), water]);
  assert.equal(currents.byteLength, bytesOf('courants'));
  const [east, north] = seaAt('courants', currents, ...AT);
  close(east, 3.6, 0.06);
  close(north, -1.8, 0.06);
  assert.equal(seaAt('courants', currents, WEST + 0.5, AT[1]), null);
});

test('grilles : une mer sans glace vaut 0, une grille vide est refusée', () => {
  assert.equal(seaAt('glaces', packSea('glaces', [half(0), water]), ...AT), 0);
  assert.notEqual(seaAt('courants', packSea('courants', [half(0), half(0), water]), ...AT), null);
  assert.throws(() => packSea('vagues', [half(0)]));
  assert.throws(() => packSea('glaces', [half(0), half(0)]));
});

const body = (time, wind = 10) => JSON.stringify({ table: { columnNames: ['station_id', 'time', 'longitude', 'latitude', 'WSPD_01', 'GSPD_01', 'WDIR_01', 'DRYT_01', 'TE90_01', 'VTDH_01', 'VMXL_01'],
  rows: [['IML-7', time, -66.2, 49.2417, wind, null, 270, 4, 4.44, 1.1, 2]] } });
test('bouées : hors saison, une vieille mesure ne passe pas pour actuelle', () => {
  const block = (time, wind) => buoysBlock(SAY.fr, parseBuoys(body(time, wind)), NOW).text;
  assert.match(block('2026-10-25T20:00:00Z'), /retirées de l’eau pour l’hiver[\s\S]*25 octobre 2026[\s\S]*<details>/);
  const live = block('2026-12-26T12:30:00Z');
  assert.match(live, /vent 36 km\/h O/);
  assert.doesNotMatch(live, /<details>|hiver/);
  assert.doesNotMatch(block('2026-12-26T12:30:00Z', 9999), /vent/);
  // La liste passe par le navigateur : un code inventé reste du texte.
  assert.doesNotMatch(buoysBlock(SAY.fr, parseBuoys(body('2026-12-26T12:30:00Z').replace('IML-7', '<img src=x>')), NOW).text, /<img/);
  assert.throws(() => parseBuoys('{"table":{"columnNames":["autre"],"rows":[]}}'));
});

test('page du fleuve : sans bulletin, elle ne dit jamais « aucun avertissement »', () => {
  const zone = (warnings, issued = NOW - 3600) => ({ id: 'm0000077', name: 'Zone', issued, period: '', wind: 'Vent.', weather: '', air: '', next: [], warnings, rings: [] });
  const page = (data) => riverPage(SAY.fr, '', data && { data, at: NOW, failing: false }, null, NOW);
  for (const data of [null, [], [zone(null)], [zone([], NOW - 40 * 3600)]]) {
    assert.doesNotMatch(page(data), /Aucun avertissement maritime/);
    assert.match(page(data), /Impossible de vérifier/);
  }
  assert.match(page([zone([])]), /Aucun avertissement maritime en vigueur/);
  assert.match(page([zone(['Avertissement de coups de vent'])]), /1 zone sur 1/);
});

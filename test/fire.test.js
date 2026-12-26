// Fumée, foyers et interdictions : relus par la carte, et jamais « rien » quand la source se tait.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SMOKE, SMOKE_BYTES, isInside, smokeAt, smokeColors, smokeShade } from '../public/smoke.js';
import { packSmoke, parseBans, parseFires } from '../src/fire.ts';
import { SAY } from '../src/lang.ts';
import { firesMap } from '../src/map.ts';
import { isBlowing } from '../src/wind.ts';

const NOW = Date.parse('2026-12-26T13:00:00Z') / 1000;
const flat = (value) => Float32Array.from({ length: SMOKE_BYTES }, () => value);
const list = (...rows) => JSON.stringify({ features: rows.map(([rep_date, ...coordinates]) => ({ properties: { rep_date }, geometry: { type: 'Point', coordinates } })) });

test('fumée : le navigateur relit ce que le serveur écrit', () => {
  for (const wanted of [0, 5, 35, 150, 600]) {
    const value = smokeAt(packSmoke(flat(wanted * 1e-9)), -71.2, 46.8);
    assert.ok(Math.abs(value - wanted) <= 0.1 + wanted * 0.02, `${value} au lieu de ${wanted}`);
  }
  // Une moitié ouest enfumée reste à l'ouest.
  const west = packSmoke(Float32Array.from({ length: SMOKE_BYTES }, (_, i) => (i % SMOKE.cols < SMOKE.cols / 2 ? 80e-9 : 0)));
  assert.ok(smokeAt(west, -80, 47) > 75 && smokeAt(west, -63, 47) < 1);
  assert.equal(smokeShade(1)[3], 0);
  assert.equal(smokeColors(west, 4, 4).length, 64);
  for (const wrong of [NaN, 1e20, -5]) assert.throws(() => packSmoke(flat(wrong)));
});

test('fumée : le calcul précédent date de 12 heures', () => {
  const winds = { run: NOW - 3600 * 13, times: [NOW + 3600 * 40] };
  const run = NOW - 3600 * 13;
  assert.ok(isBlowing(winds, run - 12 * 3600, NOW - 3600, 12 * 3600));
  assert.ok(!isBlowing(winds, run - 6 * 3600, NOW - 3600, 12 * 3600));
});

test('foyers : un feu, un repère ; une liste arrêtée est refusée', () => {
  const oldest = list(['2026-12-24 06:30:00', -90, 31]);
  const fires = parseFires(list(['2026-12-25 06:00:00', -75, 50], ['2026-12-26 07:00:00', -75.01, 50.01], ['2026-12-26 07:00:00', -70, 48], ['2026-12-20 07:00:00', -72, 48]), oldest, NOW);
  assert.deepEqual(fires.map(({ count }) => count), [2, 1]);
  assert.equal(fires[0].t, Date.parse('2026-12-26T07:00:00Z') / 1000);
  assert.deepEqual(parseFires('', oldest, NOW), []);
  assert.throws(() => parseFires('', '', NOW));
  assert.throws(() => parseFires('', list(['2026-12-10 06:30:00', -90, 31]), NOW));
});

const area = [[[-76, 48], [-70, 48], [-70, 51], [-76, 51], [-76, 48]]];
const bans = (mes_prev, geometry = { type: 'Polygon', coordinates: area }) => JSON.stringify({ features: [{ properties: { mes_prev }, geometry }] });
test('interdictions : « AUCUNE » n’en est pas une, une réponse vide ne prouve rien', () => {
  assert.deepEqual(parseBans(bans('AUCUNE - Interdiction de faire des feux à ciel ouvert'), 'open'), []);
  const [ban] = parseBans(bans('Interdiction de faire des feux à ciel ouvert'), 'open');
  assert.ok(isInside([-73, 49], { coordinates: ban.area }) && !isInside([-73, 46], { coordinates: ban.area }));
  assert.throws(() => parseBans('{"features":[]}', 'open'));
  assert.throws(() => parseBans(bans('Interdiction', { type: 'Point', coordinates: [0, 0] }), 'open'));
});

test('carte : une source absente ou trop vieille reste inconnue', () => {
  const copy = (data, at = NOW) => ({ data, at, failing: false });
  const known = firesMap(SAY.fr, { fires: copy([{ at: [-75, 50], t: NOW - 3600, count: 2 }]), bans: [copy([]), copy(parseBans(bans('Interdiction'), 'access'))] }, NOW);
  assert.deepEqual([known.fires, known.bans, known.data.features.map(({ properties }) => properties.kind)], [true, true, ['ban', 'fire']]);
  assert.match(known.data.features[1].properties.more, /^2 détections/);
  assert.deepEqual(firesMap(SAY.en, { fires: copy([], NOW - 7 * 3600), bans: [copy([]), null] }, NOW), { fires: false, bans: false, data: { type: 'FeatureCollection', features: [] } });
});
